// Run from repository root. Set PG_BIN to the PostgreSQL bin directory, POSTGREST to its executable,
// and install the pg module in NODE_PATH. All data, permissions and servers are temporary.
const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs'),os=require('node:os'),path=require('node:path'),net=require('node:net');
const {spawn,execFileSync}=require('node:child_process');
const {Client}=require('pg');
async function freePort(){
 const server=net.createServer();await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
 const port=server.address().port;await new Promise(resolve=>server.close(resolve));return port;
}
test('PostgREST returns a to-one embedded decision and the persisted draft after RPC',async()=>{
 const tmp=fs.mkdtempSync(path.join(os.tmpdir(),'fe-pgrst-'));
 const pgBin=process.env.PG_BIN,pgData=path.join(tmp,'data'),pgPort=await freePort();
 const pg=(tool,args)=>execFileSync(path.join(pgBin,tool),args,{stdio:'pipe'});
 let running=false,rest,db;
 try{
  const password=require('node:crypto').randomBytes(24).toString('hex');
  const passwordFile=path.join(tmp,'password');fs.writeFileSync(passwordFile,password,{mode:0o600});
  pg('initdb',['-D',pgData,'-U','fixture','-A','scram-sha-256','--pwfile='+passwordFile,'--no-locale']);
  pg('pg_ctl',['-D',pgData,'-l',path.join(tmp,'pg.log'),'-o',"-p "+pgPort+" -c listen_addresses=127.0.0.1 -c unix_socket_directories=''","-w","start"]);running=true;
  db=new Client({host:'127.0.0.1',password,port:pgPort,user:'fixture',database:'postgres'});await db.connect();
  await db.query(fs.readFileSync('tests/commercial-decisions-fixture.sql','utf8'));
  await db.query(fs.readFileSync('supabase/migrations/20261215090000_commercial_quote_decisions.sql','utf8'));
  await db.query(fs.readFileSync('supabase/migrations/20261215090200_quote_draft_identity.sql','utf8'));
  await db.query("alter database postgres set test.profile='sales'; grant select on fe_quote_followups to authenticated; insert into accepted_quote_terms values (null,'TEST',1,460,0,'test',null)");
  const port=await freePort(),url='http://127.0.0.1:'+port;
  rest=spawn(process.env.POSTGREST,[],{env:{PATH:process.env.PATH,PGRST_DB_URI:'postgresql://fixture:'+password+'@127.0.0.1:'+pgPort+'/postgres',PGRST_DB_SCHEMAS:'public',PGRST_DB_ANON_ROLE:'authenticated',PGRST_SERVER_HOST:'127.0.0.1',PGRST_SERVER_PORT:String(port)},stdio:['ignore','ignore','pipe']});
  let logs='';rest.stderr.on('data',d=>{logs+=d});
  let ready=false;for(let i=0;i<100;i++){try{if((await fetch(url+'/')).ok){ready=true;break;}}catch{}await new Promise(r=>setTimeout(r,100));}
  assert.ok(ready,logs);
  async function json(endpoint,options){const r=await fetch(url+endpoint,options);const body=await r.text();assert.ok(r.ok,body);return JSON.parse(body);}
  const query='/fe_quote_followups?select=source_key,commercial_quote_decisions(decision,version,client_name,snapshot)';
  assert.equal((await json(query))[0].commercial_quote_decisions,null);
  const result=await json('/rpc/save_commercial_quote',{method:'POST',headers:{'Content-Type':'application/json',Accept:'application/vnd.pgrst.object+json'},body:JSON.stringify({p_key:'TEST-v1',p_version:0,p_decision:'Confirmado',p_client:'Cliente ficticio'})});
  assert.equal(result.version,1);
  const draft=(await json(query))[0].commercial_quote_decisions;
  assert.equal(draft.client_name,'Cliente ficticio');assert.equal(draft.snapshot.total_payable_eur,460);
 }catch(error){if(fs.existsSync(path.join(tmp,'pg.log')))console.error(fs.readFileSync(path.join(tmp,'pg.log'),'utf8'));throw error;
 }finally{
  if(rest&&rest.exitCode===null){const closed=new Promise(resolve=>rest.once('close',resolve));rest.kill();await closed;}
  if(db)await db.end();if(running)pg('pg_ctl',['-D',pgData,'-w','stop']);
  fs.rmSync(tmp,{force:true,recursive:true});
 }
});
