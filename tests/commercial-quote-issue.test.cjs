const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const vm=require('node:vm');
const room={window:{},TextEncoder};
vm.runInNewContext(fs.readFileSync('commercial-quote-issue.js','utf8'),room);
const api=room.window.FECommercialQuoteIssue;
const id='11111111-1111-4111-8111-111111111111',owner='22222222-2222-4222-8222-222222222222';
const ticket='review.v1.synthetic-binding';
const spec={mode:'bundle',lines:[{code:'1.1',service:'Guitarra flamenca solista',detail:'',priceCents:null}],totalCents:null,
 plan:{transport:'Coche',flight:null,carRateCentsPerKm:16,technicalCrew:null,lodgingArtists:null,cars:[{origin:'Salida',km:370,mileageCents:11840}]},
 billing:{mode:'individual_reservation'},details:{}};
const notesTail='\nNúmero de servicios: 1\nPresentación de precios: Un único total\nTipo de cliente: Particular\nModalidad fiscal: Particular · reserva con IVA\nComisión: No\nSonido: Sí\nTarima: No\nTransporte: Coche\nImporte referencia:';
const formNotes=s=>'FE_QUOTE_SPEC_V1 '+JSON.stringify(s)+notesTail;
const details='Servicio 1: Guitarra flamenca solista\nDetalles de formación, pases y duración: Dos pases de 30 min.';
const row={client_name:'Prueba de interfaz',venue:'Lugar ficticio',event_date:'2027-01-03',event_description:details,request_notes:formNotes(spec),created_by:'other-owner',private_value:'do not send'};
const url='https://drive.google.com/file/d/FictionalDriveFileId000001/view';
function storage(){const map=new Map();return {getItem:k=>map.get(k)||null,setItem:(k,v)=>map.set(k,v),values:()=>[...map.values()]};}
function wiring(handler,shared=storage()){
 const calls=[];
 const app=api.create(async body=>{calls.push(JSON.parse(JSON.stringify(body)));return handler(body);},(actor,uuid,phase)=>api.marker([shared],actor,uuid,phase));
 const start=(more={})=>app.start({owner,id,row,active:()=>true,...more});
 return {calls,app,start,shared};
}
const capabilities={data:{version:1,enabled:true}};
const reviewed={data:{request_id:id,currency:'EUR',reviewed_total_cents:158120,confirmation_ticket:ticket}};
test('no startup/recovered calls, explicit review saves only canonical source, explicit confirmation sends no form data',async()=>{
 const x=wiring(({operation})=>operation==='commercial_issue_capabilities'?capabilities:operation==='commercial_issue_review'?reviewed:
  {data:{request_id:id,state:'ready',pdf_url:url,delivery:'accepted'}});
 assert.equal(x.app.recover(owner,id),null);assert.equal(x.calls.length,0);
 const review=await x.start();assert.equal(review.phase,'review_ready');assert.equal(review.quote.total,158120);
 assert.equal(Object.isFrozen(review.source),true);
 assert.deepEqual(x.calls,[{operation:'commercial_issue_capabilities'},{operation:'commercial_issue_review',request_id:id,
  form:{client_name:row.client_name,venue:row.venue,event_date:row.event_date,event_description:row.event_description,request_notes:row.request_notes}}]);
 assert.deepEqual(x.shared.values(),['review']);
 const refused=await x.app.confirm(owner,id,()=>false);assert.equal(refused.phase,'review_ready');assert.equal(x.calls.length,2);
 const confirmed=await x.app.confirm(owner,id,()=>true);assert.equal(confirmed.phase,'result');assert.equal(confirmed.receipt.url,url);
 assert.deepEqual(x.calls[2],{operation:'commercial_issue_quote',request_id:id,authorize:true,authorize_internal_copy:true,reviewed_total_cents:158120,confirmation_ticket:ticket});
 assert.deepEqual(x.shared.values(),['issued']);
 assert.equal(confirmed.quote,undefined);
 await x.app.confirm(owner,id,()=>true);assert.equal(x.calls.length,3);
});
test('unsupported formats and disabled capability return safe legacy save-only outcome; network/auth unknown cannot issue',async()=>{
 const x=wiring(()=>({data:{version:1,enabled:false}}));
 for(const candidate of [{...spec,mode:'alternatives'},{...spec,lines:[...spec.lines,{code:'1.3'}]},{...spec,plan:{transport:'Avión'}}]){
  const result=await x.start({row:{...row,request_notes:formNotes(candidate)}});assert.equal(result.phase,'legacy');assert.equal(result.reason,'unsupported');
 }
 assert.equal(x.calls.length,0);assert.equal((await x.start()).reason,'unavailable');assert.equal(x.calls.length,1);assert.deepEqual(x.shared.values(),[]);
 const old=wiring(()=>({error:{context:{status:422}}}));
 assert.equal((await old.start()).phase,'legacy');assert.equal(old.calls.length,1);
 for(const error of [{error:{context:{status:401}}},{error:{context:{status:503}}},{data:{version:3,enabled:true}}]){
  const unknown=wiring(()=>error);assert.equal((await unknown.start()).phase,'unavailable');assert.equal(unknown.calls.length,1);
 }
});
test('failed review keeps frozen snapshot and never falls back to issuance',async()=>{
 const x=wiring(({operation})=>{if(operation==='commercial_issue_capabilities')return capabilities;throw new Error('test timeout');});
 const s=await x.start();assert.equal(s.phase,'review_failed');assert.equal(s.source.client_name,row.client_name);
 await x.start({row:{...row,client_name:'Changed'}});
 await x.app.confirm(owner,id,()=>true);
 assert.equal(x.calls.length,2);assert.deepEqual(x.shared.values(),['review']);
});
test('double click and ambiguous response allow only manual read-only status, never resend, including reload and another account',async()=>{
 let finish;
 const x=wiring(({operation})=>operation==='commercial_issue_capabilities'?capabilities:operation==='commercial_issue_review'?reviewed:
  new Promise((_,reject)=>{finish=reject;}));
 await x.start();
 const pending=x.app.confirm(owner,id,()=>true);
 assert.equal((await x.app.confirm(owner,id,()=>true)).phase,'issuing');
 assert.equal(x.calls.filter(c=>c.operation==='commercial_issue_quote').length,1);
 finish(new Error('timeout'));assert.equal((await pending).phase,'uncertain');
 const reload=wiring(()=>({data:{request_id:id,state:'review',delivery:'uncertain'}}),x.shared);
 assert.equal(reload.app.recover(owner,id).phase,'status_only');assert.equal(reload.calls.length,0);
 assert.equal(reload.app.recover(id,id),null);await reload.app.confirm(owner,id,()=>true);assert.equal(reload.calls.length,0);
 await reload.app.readStatus(owner,id,()=>true);
 assert.deepEqual(reload.calls,[{operation:'commercial_issue_status',request_id:id}]);
});
test('receipt and review reject wrong UUID, unavailable version, forged amount and unapproved document URLs',()=>{
 assert.equal(api.parseReview({...reviewed.data,reviewed_total_cents:'158120'},id),null);
 assert.equal(api.parseReview({...reviewed.data,request_id:owner},id),null);
 assert.equal(api.parseReview({...reviewed.data,currency:'USD'},id),null);
 for(const pdf_url of ['https://evil.example.pdf/','https://drive.google.com@elsewhere.example/x','javascript:alert(1)','https://drive.google.com/file/d/FictionalDriveFileId000001/view#bad'])
  assert.equal(api.receipt({request_id:id,state:'ready',pdf_url,delivery:'accepted'},id),null);
 assert.equal(api.receipt({request_id:id,state:'ready',delivery:'accepted'},id),null);
 assert.equal(api.receipt({request_id:id,state:'ready',pdf_url:url,delivery:'accepted'},id).url,url);
});
test('existing staff entry loads the helper first; final wizard handler gates legacy save after review branch, not on restore',()=>{
 const staff=fs.readFileSync('staff.html','utf8'),dashboard=fs.readFileSync('commercial-dashboard-v2.js','utf8');
 assert.match(staff,/commercial-quote-issue\.js\?v=[^"]+".*commercial-dashboard-v2\.js/);
 assert.match(dashboard,/host\.addEventListener\('click',handleQuoteIssueClick\)/);
 assert.match(dashboard,/await startQuoteIssue\(form,record\);if\(issue\.phase!=='legacy'\)return;[\s\S]*?persistQuoteRequest\(record,wizard\)/);
 assert.match(dashboard,/No se ha generado ni enviado ningún PDF/);
 const passive=dashboard.slice(dashboard.indexOf('function render(){'),dashboard.indexOf('let quoteIssueController'));
 assert.match(passive,/restoreQuoteDraft\(open\);drawQuoteIssue\(open\)/);
 assert.doesNotMatch(passive,/startQuoteIssue\(|\.confirm\(|\.readStatus\(/);
});

test('ordinary wizard notes ending with an unfilled price are canonically trimmed before Edge; excess text never locks or calls the gateway',async()=>{
 const x=wiring(({operation})=>operation==='commercial_issue_capabilities'?capabilities:reviewed);
 const invalid=await x.start({row:{...row,event_description:'á'.repeat(4500)}});
 assert.equal(invalid.phase,'invalid_form');assert.equal(x.calls.length,0);assert.deepEqual(x.shared.values(),[]);
 const padded={...row,request_notes:row.request_notes+' ',event_description:' '+row.event_description+' '};
 assert.equal((await x.start({row:padded})).phase,'review_ready');
 assert.equal(x.calls[1].form.event_description,row.event_description);
 assert.equal(x.calls[1].form.request_notes,row.request_notes);
 assert.equal(padded.request_notes.endsWith(' '),true);
});
test('a configured internal pilot is explicit and rejects ordinary customer forms before review',async()=>{
 const mark='PRUEBA INTERNA · SIN VALIDEZ COMERCIAL';
 const x=wiring(({operation})=>operation==='commercial_issue_capabilities'?{data:{version:1,enabled:true,pilot:true}}:
  operation==='commercial_issue_review'?{data:{...reviewed.data,pilot:true}}:
  {data:{request_id:id,state:'ready',pdf_url:url,delivery:'accepted',pilot:true}});
 const ordinary=await x.start();
 assert.equal(ordinary.reason,'pilot_only');assert.equal(x.calls.length,1);
 const r=await x.start({row:{...row,client_name:'Prueba interna SIN VALIDEZ  COMERCIAL'}});
 assert.equal(x.calls.at(-1).form.client_name,mark);
 assert.equal(r.phase,'review_ready');assert.equal(r.pilot,true);
 assert.equal((await x.app.confirm(owner,id,()=>true)).receipt.pilot,true);
});
