const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const {stripTypeScriptTypes}=require('node:module');
const src=fs.readFileSync('supabase/functions/_shared/panel-issue.ts','utf8').replace(/^import .*?;\n/,'').replace(/^export /gm,'');
const id='1364560c-0fb9-4355-8d66-008ed8fbed68',staff='1364560c-0fb9-4355-8d66-008ed8fbed67',draft='1364560c-0fb9-4355-8d66-008ed8fbed66',file='test-pdf-private-id-12345';
const url='https://drive.google.com/file/d/'+file+'/view';
const receipt={request_id:id,state:'ready',delivery:'not_started',pdf_url:url};
const body={operation:'commercial_issue_status',request_id:id};
function setup(current, read){
 let operations=[];
 const handler=new Function('Problem','scriptRead','uuid','Deno',stripTypeScriptTypes(src)+'\nreturn handlePanelIssue;')(
  Error, async(op,selector)=>{operations.push(op);assert.equal(selector.staff_id,staff);assert.equal(selector.draft_id,draft);return read();},
  x=>/^[a-f0-9-]{36}$/.test(x),{env:{get:k=>k==='FE_PANEL_ISSUE_ENABLED'?'true':undefined}});
 const db={async rpc(tag,args){assert.equal(tag,'panel_quote_issue_command');assert.equal(args.p_staff,staff);
  assert.equal(args.p_request,id);assert.equal(args.p_cmd,'read');operations.push('read');return {data:current};}};
 return {call:()=>handler(db,staff,body,false),operations};
}
test('reads the copy after a formerly cached PDF-ready state, without any write',async()=>{
 const x=setup({state:'ready',receipt,draft_id:draft,review_hash:'b'.repeat(64)},()=>({state:'PDF_READY',fileId:file,delivery:'accepted'}));
 assert.deepEqual(await x.call(),{...receipt,delivery:'accepted'});assert.deepEqual(x.operations,['read','commercial_issue_status']);
});
test('retains the original PDF on mismatched or unavailable remote evidence; accepted is terminal',async()=>{
 for(const evidence of [()=>{throw Error('timeout');},()=>({state:'PDF_READY',fileId:'different-private-file-id',delivery:'accepted'})]){
  const x=setup({state:'ready',receipt,draft_id:draft,review_hash:'b'.repeat(64)},evidence);assert.deepEqual(await x.call(),receipt);
 }
 const done={...receipt,delivery:'accepted'};
 const x=setup({state:'ready',receipt:done,draft_id:draft,review_hash:'b'.repeat(64)},()=>{throw Error('no need to call remote');});
 assert.deepEqual(await x.call(),done);assert.deepEqual(x.operations,['read']);
});