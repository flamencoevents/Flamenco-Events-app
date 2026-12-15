const {stripTypeScriptTypes}=require('node:module'); const {webcrypto}=require('node:crypto'); const assert=require('node:assert/strict'); globalThis.crypto=webcrypto;
const {readFileSync}=require('node:fs');const path=require('node:path');
const bridge=readFileSync(path.join(__dirname,'../supabase/functions/_shared/bridge.ts'),'utf8');
let extracted=bridge.slice(bridge.indexOf("const enc="),bridge.indexOf("export function selection")).replaceAll("export ","");

const {hash,mac,verify}=new Function(stripTypeScriptTypes(extracted)+"\nreturn {hash,mac,verify};")(); class Problem extends Error {constructor(status,message){super(message);this.status=status;}}
const uuid=x=>typeof x==='string'&&/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(x);
const reviewed=readFileSync(path.join(__dirname,'../supabase/functions/_shared/panel-confirmation-review.ts'),'utf8');const js=stripTypeScriptTypes(reviewed.replace(/^import .+$/m,'').replaceAll("export ",""));const api=new Function("Problem","hash","mac","uuid","verify",js+"\nreturn {makePanelReview,authorizePanelReview,readOwnedPanelDraft,sealPanelOrigin};")(Problem,hash,mac,uuid,verify);
(async()=>{let queries=[];let calls=0;const staffId='10000000-0000-4000-8000-000000000001';const id='20000000-0000-4000-8000-000000000002',now=1790000000;
const draft={id,created_by:staffId,kind:'presupuesto',status:'En revisión',client_name:'Prueba',venue:'Lugar',event_date:'2027-01-01',event_description:'Dummy',created_at:'2026-03-01T10:00:00Z',updated_at:'2026-03-01T10:00:00Z',request_notes:'FE_QUOTE_SPEC_V1 '+JSON.stringify({mode:'bundle',lines:[{code:'1.1'}],plan:{transport:'Coche'},totalCents:null})};
const db={from:x=>{queries.push(x);const q={select:()=>q,eq:(f,v)=>{queries.push([f,v]);return q;},maybeSingle:async()=>({data:draft})};return q;}};
assert.equal(await api.readOwnedPanelDraft(db,staffId,id),draft);assert.deepEqual(queries,['commercial_document_requests',['id',id],['created_by',staffId],['kind','presupuesto']]);
const proof={schema:'SERVER_ORIGIN_V1',origin:'COMMERCIAL_PANEL',draftId:id,staffId,testMode:false,sealedPayloadHash:await api.sealPanelOrigin(draft)};
const ctx={draft,staffId,now,testMode:false,readProvenance:async key=>key===id?proof:null,secret:'synthetic-local-only-secret-40-characters',calculate:async snap=>{calls++;assert.ok(Object.isFrozen(snap)); return {totalCents:158120,rendererDigest:'0'.repeat(64)}}};
for(const lookup of [async()=>null,async()=>({...proof,schema:'LEGACY'}), async()=>({...proof,staffId:'10000000-0000-4000-8000-000000000099'}), async()=>({...proof,sealedPayloadHash:'9'.repeat(64)}), async()=>({...proof,testMode:true})]){
  await assert.rejects(api.makePanelReview({...ctx,readProvenance:lookup}),/borrador creado/);
}
await assert.rejects(api.makePanelReview({...ctx,draft:{...draft,created_at:'2025-03-01T10:00:00Z'}}),/borrador creado/);
assert.equal(calls,0,'untrusted origins cannot reach pricing');
await assert.rejects(api.makePanelReview({...ctx,testMode:true}),/modo prueba/);assert.equal(calls,0);
await assert.rejects(api.makePanelReview({...ctx,staffId:'10000000-0000-4000-8000-000000000099'}),/borrador propio/);
const review=await api.makePanelReview(ctx);assert.equal(review.totalCents,158120);assert.ok(review.ticket.length<180);
const req={...ctx,ticket:review.ticket,reviewedCents:158120,authorize:true,authorizeInternalCopy:true};
const issued=await api.authorizePanelReview(req);assert.equal(issued.approvedTotalCents,158120);assert.equal(issued.staffId,staffId);assert.equal(issued.internalDeliveryAllowed,true);
const retry=await api.makePanelReview({...ctx,now:now+5});assert.notEqual(review.ticket,retry.ticket);assert.equal(review.ticket.split('.')[2],retry.ticket.split('.')[2]);
for(const [patch,re] of [[{authorizeInternalCopy:false},/Confirma/],[{reviewedCents:1},/cambiado/],[{now:now+300},/caducado/],[{ticket:review.ticket.slice(0,-1)+'x'},/caducado/],[{draft:{...draft,venue:'Changed'}},/borrador creado/],[{readProvenance:async()=>null},/borrador creado/],[{draft:{...draft,updated_at:'2026-03-01T10:00:01Z'}},/cambiado/],[{calculate:async()=>({totalCents:158120,rendererDigest:'1'.repeat(64)})},/cambiado/],[{calculate:async()=>({totalCents:158121,rendererDigest:'0'.repeat(64)})},/cambiado/]])await assert.rejects(api.authorizePanelReview({...req,...patch}),re);
const manual={...draft,request_notes:draft.request_notes.replace('null','99')};const manualProof={...proof,sealedPayloadHash:await api.sealPanelOrigin(manual)};
await assert.rejects(api.makePanelReview({...ctx,draft:manual,readProvenance:async()=>manualProof}),/importe manual/);
const alt={...draft,request_notes:draft.request_notes.replace('bundle','alternatives')};const altProof={...proof,sealedPayloadHash:await api.sealPanelOrigin(alt)};
await assert.rejects(api.makePanelReview({...ctx,draft:alt,readProvenance:async()=>altProof}),/no admite/);
const bookkeeping={...draft,status:'Pendiente de envío a WhatsApp',updated_at:'2026-03-01T10:00:01Z'};
assert.equal(await api.sealPanelOrigin(bookkeeping),proof.sealedPayloadHash);
assert.equal((await api.makePanelReview({...ctx,draft:bookkeeping})).totalCents,158120);
console.log('PASS: owned lookup, real mode, challenge round trip, stable retry binding, altered data, renderer, price, expiry, consent, and excluded modes and sealed origin');
})().catch(e=>{console.error(e);process.exitCode=1;});