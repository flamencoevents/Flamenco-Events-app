const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const s=fs.readFileSync('commercial-dashboard-v2.js','utf8');
const read=s.slice(s.indexOf('const COMMERCIAL_QUOTE_LABELS='),s.indexOf('function renderInternalPilotPdfs'));
const eventCode=s.slice(s.indexOf('async function saveSentQuoteStatus'),s.indexOf('const bodasReviewUrl='));
const fixture=next=>{
 const row={source_key:'10027-v1',quote_number:'10027',is_test:false,commercial_status:'PENDIENTE_ENVIO',generated_at:'2027-01-02T00:00:00Z',pdf_url:'https://drive.google.com/file/d/test-private-pdf-id-0001/view'};
 const actor={id:'staff-existing-id'},calls=[],rendered=[],note={textContent:''}, select={value:next,dataset:{feSentKey:row.source_key,feSentSource:'generated',feSentAt:'',feSentCurrent:row.commercial_status},disabled:false,isConnected:true};
 const e={target:{closest:()=>select}};
 const app={confirmAccept:true,confirmCount:0};
 const db={rpc:async(name,args)=>{calls.push({name,args});return name==='set_commercial_quote_status'?
  {data:[{commercial_status:args.p_next,sent_at:args.p_next==='ENVIADO'?'2027-01-02T00:30:00Z':null}]}:
  {data:[{panel_status:args.p_next,panel_status_changed_at:'2027-01-02T00:30:00Z'}]};}};
 const initial={root:{confirm:()=>{app.confirmCount++;return app.confirmAccept;}},database:db,
  actor,role:'sales',active:'enviados',quotes:[row],manualCanvaRows:[],render:()=>rendered.push(row.commercial_status),
  el:()=>note,docLink:(url,n)=>'<a>'+n+'</a>',safe:String};
 const result=new Function(...Object.keys(initial),read+eventCode+'\nreturn {save:saveSentQuoteStatus,markup:compactQuoteRow,valid:generatedQuoteState};')(...Object.values(initial));
 return {row,select,calls,rendered,note,e,app,...result};
};
test('real generated PDF allows only real workflow; internal copy cannot mark as sent',async()=>{
 const x=fixture('ENVIADO');assert.equal(x.valid(x.row),true);
 assert.doesNotMatch(x.row.pdf_url,/public/);
 x.app.confirmAccept=false;
 await x.save(x.e);assert.equal(x.calls.length,0);assert.equal(x.select.value,'PENDIENTE_ENVIO');
 x.app.confirmAccept=true;x.select.value='ENVIADO';
 await x.save(x.e);assert.deepEqual(x.calls,[{name:'set_commercial_quote_status',args:{p_source_key:'10027-v1',p_expected:'PENDIENTE_ENVIO',p_next:'ENVIADO'}}]);
 assert.equal(x.rendered[0],'ENVIADO');assert.match(x.note.textContent,/Enviado/);
});
test('cannot jump directly to Confirmado or use generated route on a test/history row',async()=>{
 const x=fixture('CONFIRMADO');await x.save(x.e);assert.equal(x.calls.length,0);
 x.select.value='CANCELADO';x.row.is_test=true;await x.save(x.e);assert.equal(x.calls.length,0);
 x.row.is_test=false;x.row.generated_at=null;x.select.value='CANCELADO';await x.save(x.e);assert.equal(x.calls.length,0);
});
test('a manually entered legacy row still uses its existing status overlay',async()=>{
 const x=fixture('CONFIRMADO');
 Object.assign(x.select.dataset,{feSentSource:'followup',feSentCurrent:'ENVIADO'});
 await x.save(x.e);assert.equal(x.calls[0].name,'set_sent_quote_panel_status');
 assert.equal(x.row.panel_status,'CONFIRMADO');assert.equal(x.app.confirmCount,0);
});