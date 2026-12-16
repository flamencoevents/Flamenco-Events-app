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
test('standard formations accept only sound and their included stage configuration',()=>{
 const codes={"1.1":"Guitarra flamenca solista","1.2":"Dúo instrumental flamenco","1.3":"Trío instrumental flamenco","1.4":"Cuarteto instrumental flamenco","2.1":"Dúo Son del Alma","2.2":"Trío Son del Alma","2.3":"Grupo Son del Alma","2.4":"Banda Son del Alma","3.1":"Cuadro de baile Suite Flamenca I","3.2":"Cuadro de baile Suite Flamenca II","3.3":"Cuadro de baile Suite Flamenca III","3.4":"Cuadro de baile Suite Flamenca IV"};
 for(const [code,service] of Object.entries(codes)){
  const stage=code.startsWith('3.')?'Sí':'No';
  const next={...spec,lines:[{code,service,detail:'',priceCents:null}]};
  const lines=row.request_notes.split('\n');lines[0]='FE_QUOTE_SPEC_V1 '+JSON.stringify(next);lines[7]='Tarima: '+stage;
  const f={...row,event_description:row.event_description.replace(spec.lines[0].service,service),request_notes:lines.join('\n')};
  assert.equal(api.pilotForm(f),true,code);
  assert.equal(api.pilotForm({...f,request_notes:f.request_notes.replace('Tarima: '+stage,'Tarima: '+(stage==='Sí'?'No':'Sí'))}),false,code);
  assert.equal(api.pilotForm({...f,request_notes:f.request_notes.replace('Sonido: Sí','Sonido: No')}),false,code);
 }
});

test('standalone DJ and sound quotes require their fixed business unit',()=>{
 for(const [code,service,detail,invalid] of [['4.1','DJ para barra libre','4 horas','5 horas'],['4.2','Sonorización','1 ubicación','2 ubicaciones']]){
  const next={...spec,lines:[{code,service,detail:'',priceCents:null}]};
  const lines=row.request_notes.split('\n');lines[0]='FE_QUOTE_SPEC_V1 '+JSON.stringify(next);
  const f={...row,event_description:'Servicio 1: '+service+'\nDetalles de formación, pases y duración: '+detail,request_notes:lines.join('\n')};
  assert.equal(api.pilotForm(f),true,code);
  assert.equal(api.pilotForm({...f,event_description:f.event_description.replace(detail,invalid)}),false,code);
  assert.equal(api.pilotForm({...f,request_notes:f.request_notes.replace('Tarima: No','Tarima: Sí')}),false,code);
  assert.equal(api.pilotForm({...f,request_notes:f.request_notes.replace('Sonido: Sí','Sonido: No')}),false,code);
 }
});
