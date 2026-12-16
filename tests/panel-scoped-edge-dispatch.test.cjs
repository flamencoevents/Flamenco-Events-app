const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');const {randomUUID}=require('node:crypto');
const {stripTypeScriptTypes}=require('node:module');
const src=fs.readFileSync('panel-issue.ts','utf8').replace(/^import .*?;\n/,'').replace(/^export /gm,'');
const id=randomUUID(),staff=randomUUID(),draft=randomUUID(),hash='a'.repeat(64),now=Date.now();
const choice={staff_id:staff,draft_id:draft,review_hash:hash,approved_total_cents:80000,test_mode:false,confirm_action:'issue',internal_delivery_allowed:true,snapshot:{client_name:'Fixture interno de código'}};
const permit={staff_id:staff,request_id:id,draft_id:draft,review_hash:hash,total_cents:80000,release_id:randomUUID(),
 expires_at:new Date(now+250000).toISOString(),folder_id:'test-private-folder-id-123',group_id:'12345@g.us',number_floor:{year:'26',correlativo:155}};
function build(f){
 const uuid=x=>typeof x==='string'&&/^[a-f0-9-]{36}$/.test(x);
 return new Function('uuid','Problem','settings','scriptUrl','mac','fetch',stripTypeScriptTypes(src)+'\nreturn {exact:exactScopedRealChoice,send:signedPanelIssueOnce};')(
  uuid,class Problem extends Error{constructor(status,m){super(m);this.status=status;}},()=>({secret:'disposable-test-signature'}),'https://script.google.com/test',async()=> 'mock-mac',f);
}
test('the exact one-use permit preserves the reviewed draft, cents and internal recipient',()=>{
 const api=build(async()=>{throw Error('not invoked');});
 const wire=api.exact(choice,permit,now);assert.equal(wire.real_release.release_id,permit.release_id);
 for(const bad of [{draft_id:randomUUID()},{total_cents:80001},{expires_at:new Date(now).toISOString()},{folder_id:'invalid'}, {number_floor:{year:'2026',correlativo:155}}])
   assert.throws(()=>api.exact(choice,{...permit,...bad},now),/permiso real|numeración comercial/);
 assert.throws(()=>api.exact({...choice,internal_delivery_allowed:false},permit,now),/permiso real/);
});
test('post-confirmation transport uses one signed POST and never retries a dropped response',async()=>{
 const requests=[];
 const api=build(async(url,opt)=>{requests.push([url,opt]);throw Error('connection lost');});
 const wire=api.exact(choice,permit);
 await assert.rejects(()=>api.send('commercial_issue_scoped_real_confirmed',wire,id),/connection lost/);
 assert.equal(requests.length,1);const opt=requests[0][1];assert.equal(opt.method,'POST');assert.equal(opt.redirect,'manual');
 const payload=JSON.parse(JSON.parse(opt.body).payload);
 assert.equal(payload.request_id,id);assert.deepEqual(payload.real_release,permit);
 await assert.rejects(()=>api.send('commercial_issue_scoped_real_confirmed',wire,randomUUID()),/Unsupported write/);
 await assert.rejects(()=>api.send('commercial_issue_confirmed',wire,id),/Unsupported write/);
 assert.equal(requests.length,1);
});