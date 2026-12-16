const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');const crypto=require('node:crypto');
const {stripTypeScriptTypes}=require('node:module');
const src=fs.readFileSync('supabase/functions/_shared/panel-registry.ts','utf8').replace(/^import .*?;\n/,'').replace(/^export /gm,'');
const uuid=x=>typeof x==='string'&&/^[a-f0-9-]{36}$/.test(x);
class Problem extends Error{constructor(status,m){super(m);this.status=status;}}
const hash=x=>crypto.createHash('sha256').update(x).digest('hex');
const mac=(secret,text)=>crypto.createHmac('sha256',secret).update(text).digest('hex');
const verify=(secret,txt,sig)=>mac(secret,txt)===sig;
const run=new Function('Problem','hash','mac','verify','uuid',stripTypeScriptTypes(src)+'\nreturn signedRegistryCallback;')(Problem,hash,mac,verify,uuid);
const corporateGroup='123456789@g.us';
const n=Date.now(),ts=String(Math.floor(n/1000)),secret='fixture-signed-scoped-registry-secret';
const pin={enabled:true,folderId:'fake-corporate-folder-123',scopedReal:true,secret};
const b={cmd:'register',staff_id:crypto.randomUUID(),draft_id:crypto.randomUUID(),request_id:crypto.randomUUID(),review_hash:'b'.repeat(64),
 total_cents:90000,quote_number:'15626',file_id:'fake-corporate-file-123',sha256:'c'.repeat(64),created_at:new Date(n-100).toISOString(),
 folder_id:pin.folderId,group_id:corporateGroup,test_mode:false,real_release_id:crypto.randomUUID()};
const build=(body,domain='fe-panel-scoped-real-pdf-registry-v1.request:')=>{
 const raw=JSON.stringify(body);return new Request('https://example.test/registry',{method:'POST',body:raw,headers:{'content-type':'application/json','x-fe-timestamp':ts,'x-fe-signature':mac(secret,domain+ts+'.'+raw)}});
};
test('real registry uses its separate signature and exact consumed release domain while global mode stays test',async()=>{
 const seen=[];
 const open=()=>({db:{rpc:async(name,params)=>{
  seen.push([name,params]);
  if(params.p_group!==corporateGroup)return {error:{message:'unverified group'}};
  return {data:{listed:true,fileId:b.file_id,reviewHash:b.review_hash,sourceKey:'15626-v1',copyAllowed:true}};
 }},testMode:async()=>true});
 const ok=await run(build(b),pin,open,()=>n);assert.equal(seen.length,1);assert.equal(seen[0][0],'panel_real_release_registry');
 assert.equal(seen[0][1].p_release,b.real_release_id);assert.equal(seen[0][1].p_group,corporateGroup);
 assert.equal(JSON.parse(ok.payload).receipt.copyAllowed,true);
 assert.equal(ok.signature,mac(secret,'fe-panel-scoped-real-pdf-registry-v1.response:'+ok.timestamp+'.'+ok.payload));
 await assert.rejects(run(build({...b,group_id:'12345@g.us'}),pin,open,()=>n),/El registro no ha confirmado/);
 await assert.rejects(run(build(b,'fe-panel-pdf-registry-v1.request:'),pin,open,()=>n),/Firma de registro no válida/);
 assert.equal(seen.length,2);
});