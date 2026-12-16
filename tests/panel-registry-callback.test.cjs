const test=require('node:test');
const a=require('node:assert/strict');
const {randomUUID,createHash,createHmac,timingSafeEqual}=require('node:crypto');
const {stripTypeScriptTypes}=require('node:module');
const raw=require('node:fs').readFileSync(require('node:path').join(__dirname,'../supabase/functions/_shared/panel-registry.ts'),'utf8');
class Problem extends Error {
 constructor(status,s){super(s);this.status=status;}
}
const hash=async s=>createHash('sha256').update(s).digest('hex');
const mac=async (k,s)=>createHmac('sha256',k).update(s).digest('hex');
const verify=async (k,s,h)=>timingSafeEqual(Buffer.from(await mac(k,s),'hex'),Buffer.from(h,'hex'));
const uuid=x=>/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(x);
const handler=new Function('Problem','hash','mac','verify','uuid',stripTypeScriptTypes(raw)
 .replace(/^import .*?;\n/m,'').replace(/export async function /,'async function ')+'\nreturn signedRegistryCallback;')(Problem,hash,mac,verify,uuid);
const pin={enabled:true,folderId:'official-folder-fixture-1234567',secret:'synthetic test key never used in production'};
const clock=()=>Date.parse('2026-12-16T08:03:00.000Z');
const proof={cmd:'register',staff_id:randomUUID(),draft_id:randomUUID(),request_id:randomUUID(),
 review_hash:'a'.repeat(64),total_cents:129999,quote_number:'15626',
 file_id:'valid-pdf-fixture-abcdefghi',sha256:'b'.repeat(64),created_at:'2026-12-16T08:02:55.123Z',folder_id:pin.folderId,test_mode:false};
async function asRequest(doc=proof,{now=clock,signDomain='fe-panel-pdf-registry-v1.request:',wireBody,method='POST',contentType='application/json'}={}){
 const b=typeof doc==='string'?doc:JSON.stringify(doc),time=''+Math.floor(now()/1000);
 return new Request('https://example.test/functions/v1/panel-pdf-registry',{method,
  headers:{'content-type':contentType,'x-fe-timestamp':time,'x-fe-signature':await mac(pin.secret,signDomain+time+'.'+b)},
  ...(method==='POST'?{body:wireBody??b}:{})});
}
const badAccess=()=>{throw Error('must not acquire database');};
test('authenticates exact bytes, scope and freshness before opening the database',async()=>{
 for(const [doc,opts,status] of [
  [proof,{method:'GET'},405],[proof,{now:()=>clock()-91000},401],
  [proof,{now:()=>clock()+91000},401],[proof,{signDomain:'request:'},401],
  [proof,{wireBody:JSON.stringify({...proof,total_cents:42})},401],
  [proof,{contentType:'text/plain'},415],['á'.repeat(3000),{},413],
  [{...proof,test_mode:true},{},422],[{...proof,copyAllowed:true},{},422],
  [{...proof,folder_id:'different-fixture-folder-id'},{},422],
  [{...proof,created_at:'2026-02-31T08:02:55.123Z'},{},422],
  [{...proof,created_at:'2026-12-16T08:04:00.000Z'},{},422],
  [{...proof,request_id:'not-a-uuid'},{},422],[{...proof,quote_number:'X26-P000123'},{},422],
 ]) await a.rejects(handler(await asRequest(doc,opts),pin,badAccess,clock),{status});
 await a.rejects(handler(await asRequest(),{...pin,enabled:false},badAccess,clock),{status:503});
});
test('makes one exact service-only RPC, returns signed, minimized exact receipt, and lets database disallow copy',async()=>{
 let registered=false,allow=true,calls=[];
 const open=()=>({testMode:async()=>false,db:{async rpc(name,p){
  a.equal(name,'panel_pdf_registry');calls.push(p);
  a.deepEqual(p,{p_cmd:p.p_cmd,p_staff:proof.staff_id,p_draft:proof.draft_id,p_request:proof.request_id,p_review:proof.review_hash,
   p_total:proof.total_cents,p_number:proof.quote_number,p_file:proof.file_id,p_sha:proof.sha256,p_created:proof.created_at});
  if(p.p_cmd==='register')registered=true;
  return {data:registered?{listed:true,fileId:proof.file_id,reviewHash:proof.review_hash,
   sourceKey:'15626-v1',copyAllowed:allow,privateName:'never serialized'}:null};
 }}});
 for(const [cmd,wanted] of [['read',null],['register',true],['register',true],['read',false]]){
  if(wanted===false)allow=false;
  const req={...proof,cmd},out=await handler(await asRequest(req),pin,open,clock);
  a.equal(out.signature,await mac(pin.secret,'fe-panel-pdf-registry-v1.response:'+out.timestamp+'.'+out.payload));
  const parsed=JSON.parse(out.payload);
  a.equal(parsed.request_digest,await hash(JSON.stringify(req)));
  if(wanted===null)a.equal(parsed.receipt,null);
  else a.deepEqual(parsed.receipt,{listed:true,fileId:proof.file_id,reviewHash:proof.review_hash,sourceKey:'15626-v1',copyAllowed:wanted});
 }
 a.deepEqual(calls.map(x=>x.p_cmd),['read','register','register','read']);
});
test('test mode, missing acknowledgement, or mismatched receipt cannot authorize a copy',async()=>{
 for(const testMode of [true,null])await a.rejects(handler(await asRequest(),pin,()=>({db:null,testMode:async()=>testMode}),clock),{status:409});
 for(const [result,status] of [[{data:null},502],[{error:{code:'23505'}},409],
  [{data:{listed:true,fileId:proof.file_id,reviewHash:'0'.repeat(64),sourceKey:'15626-v1',copyAllowed:true}},502]]) {
  await a.rejects(handler(await asRequest(),pin,()=>({db:{rpc:async()=>result},testMode:async()=>false}),clock),{status});
 }
});
test('pilot registry uses different HMAC domain, mode, pinned group, permit and test sequence',async()=>{
 const group='12345@g.us',permit=randomUUID(),native={...proof,quote_number:'X26-P000123',test_mode:true,permit_id:permit,group_id:group};
 const scoped={...pin,pilotGroup:group};
 const req=doc=>asRequest(doc,{signDomain:'fe-panel-pilot-pdf-registry-v1.request:'});
 await a.rejects(handler(await asRequest(native),scoped,badAccess,clock),{status:401});
 await a.rejects(handler(await req({...native,quote_number:'15526'}),scoped,badAccess,clock),{status:422});
 await a.rejects(handler(await req({...native,group_id:'7@g.us'}),scoped,badAccess,clock),{status:422});
 await a.rejects(handler(await req(native),scoped,()=>({db:null,testMode:async()=>false}),clock),{status:409});
 const out=await handler(await req(native),scoped,()=>({testMode:async()=>true,db:{async rpc(n,p){
  a.equal(n,'panel_quote_pilot_pdf_receipt');a.equal(p.p_permit,permit);a.equal(p.p_group,group);a.equal(p.p_test_number,'X26-P000123');
  return {data:{listed:true,fileId:proof.file_id,reviewHash:proof.review_hash,sourceKey:'X26-P000123-v1',copyAllowed:true}};
 }}}),clock);
 a.equal(out.signature,await mac(pin.secret,'fe-panel-pilot-pdf-registry-v1.response:'+out.timestamp+'.'+out.payload));
});
