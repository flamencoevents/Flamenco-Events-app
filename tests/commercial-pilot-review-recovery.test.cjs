const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const {randomUUID}=require('node:crypto');
const root={};new Function('window',fs.readFileSync('commercial-quote-issue.js','utf8'))(root);
const api=root.FECommercialQuoteIssue;
const spec={mode:'bundle',lines:[{code:'1.1',service:'Guitarra flamenca solista',detail:'',priceCents:null}],totalCents:null,
 billing:{mode:'individual_reservation'},details:{},plan:{transport:'Coche',flight:null,carRateCentsPerKm:16,technicalCrew:null,
 lodgingArtists:0,cars:[{origin:'Granada',km:0,mileageCents:0}]}};
const row={client_name:'PRUEBA INTERNA · SIN VALIDEZ COMERCIAL',venue:'Granada',event_date:'2027-04-15',
 event_description:'Servicio 1: Guitarra flamenca solista\nDetalles de formación, pases y duración: Un pase de 30 min.',
 request_notes:['FE_QUOTE_SPEC_V1 '+JSON.stringify(spec),'Número de servicios: 1','Presentación de precios: Un único total','Tipo de cliente: Particular',
 'Modalidad fiscal: Particular · reserva con IVA','Comisión: No','Sonido: Sí','Tarima: No','Transporte: Coche','Importe referencia:'].join('\n')};
test('cached review failure offers safe recovery of the same draft, separates final confirmation and prevents double action',async()=>{
 const owner=randomUUID(),id=randomUUID(),calls=[];
 let marker=false,reviews=0;
 const remember=(o,k,v)=>{assert.equal(o,owner);assert.equal(k,id);if(v)marker=v;return marker;};
 const remote=async x=>{
  calls.push(x.operation);
  if(x.operation==='commercial_issue_capabilities')return {data:{enabled:true,version:1,pilot:true}};
  assert.equal(x.request_id,id);
  if(x.operation==='commercial_issue_review')
   return ++reviews===1?{error:{context:{status:409}}}:{data:{request_id:id,pilot:true,currency:'EUR',reviewed_total_cents:90000,confirmation_ticket:'signed.ticket.123456789'}};
  if(x.operation==='commercial_issue_status')return {data:{request_id:id,pilot:true,state:'review',delivery:'not_started'}};
  return {error:{context:{status:504}}};
 };
 const active=()=>true;
 assert.equal(api.pilotForm(row),true);
 const original=api.create(remote,remember);
 assert.equal((await original.start({owner,id,row,active})).phase,'review_failed');
 const refreshed=api.create(remote,remember);
 await refreshed.readStatus(owner,id,active);
 assert.equal(refreshed.canRetryReview(owner,id),true);
 const recovered=await refreshed.retryReview({owner,id,row,active});
 assert.equal(recovered.phase,'review_ready');
 assert.equal(recovered.quote.total,90000);
 assert.deepEqual(calls,['commercial_issue_capabilities','commercial_issue_review','commercial_issue_status','commercial_issue_review']);
 await refreshed.confirm(owner,id,active);
 assert.equal(refreshed.canRetryReview(owner,id),false);
 await refreshed.retryReview({owner,id,row,active});
 assert.equal(calls.filter(x=>x==='commercial_issue_quote').length,1);
 assert.equal(reviews,2);
});
test('a concurrent final confirmation on another tab preempts review recovery',async()=>{
 const owner=randomUUID(),id=randomUUID(),active=()=>true;let marker='review',approve;
 const x=api.create(()=>new Promise(r=>approve=r),()=>marker);
 x.recover(owner,id);const review=x.retryReview({owner,id,row,active});
 const second=await x.retryReview({owner,id,row,active});assert.equal(second.phase,'reviewing');
 marker='issued';approve({data:{request_id:id,pilot:true,currency:'EUR',reviewed_total_cents:90000,confirmation_ticket:'signed.ticket.123456789'}});
 assert.equal((await review).phase,'review_failed');assert.equal(x.canRetryReview(owner,id),false);
});