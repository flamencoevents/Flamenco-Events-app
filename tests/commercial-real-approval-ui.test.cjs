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

test('real review without permit never enables issue, and retry binds the original draft once approved',async()=>{
 const owner=randomUUID(),id=randomUUID(),form={...row,client_name:'Nombre ficticio para prueba de código'};
 let marker=false,authorized=false;const actions=[];
 const ctrl=api.create(async x=>{
  actions.push(x.operation);
  if(x.operation==='commercial_issue_capabilities')return {data:{version:1,enabled:true,scoped_real:true}};
  assert.equal(x.request_id,id);
  if(x.operation==='commercial_issue_review')return {data:{request_id:id,scoped_real:true,currency:'EUR',reviewed_total_cents:90000,
   ...(authorized?{confirmation_ticket:'signed.ticket.123456789'}:{awaiting_release:true})}};
  return {data:{request_id:id,state:'pending',delivery:'not_started'}};
 },(o,k,value)=>{assert.equal(owner,o);assert.equal(id,k);if(value)marker=value;return marker;});
 const active=()=>true;
 const first=await ctrl.start({owner,id,row:form,active});
 assert.equal(first.phase,'awaiting_release');assert.equal(first.quote.total,90000);
 await ctrl.confirm(owner,id,active);assert.equal(actions.filter(a=>a==='commercial_issue_quote').length,0);
 authorized=true;
 assert.equal((await ctrl.retryReview({owner,id,row:form,active})).phase,'review_ready');
 await ctrl.confirm(owner,id,active);assert.equal(actions.filter(a=>a==='commercial_issue_quote').length,1);
});
