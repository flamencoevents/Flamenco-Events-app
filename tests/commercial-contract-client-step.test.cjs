const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const vm=require('node:vm');
const source=fs.readFileSync('commercial-dashboard-v2.js','utf8');
const css=fs.readFileSync('commercial-dashboard-v2.css','utf8');
const ctx={window:{},document:{getElementById:()=>null},URL,FormData,URLSearchParams};
vm.runInNewContext(source.replace('})(window);','root.check={renderRequest,openContractStep,validateContractStep,handleContractStepClick,clearContractPrivate,formatRequest,requestNotes,collectRequestServices};})(window);'),ctx);
const api=ctx.window.check;
test('contract starts in quote-style client page, with only operative name serialized',()=>{
 const html=api.renderRequest('contrato');
 assert.match(html,/fe-quote-head/);assert.match(html,/data-contract-wizard data-step="0" autocomplete="off"/);
 const page1=html.slice(html.indexOf('data-contract-step="0"'),html.indexOf('data-contract-step="1"'));
 assert.match(page1,/Nombre completo/);assert.match(page1,/Dirección/);assert.match(page1,/Documento de identidad/);
 assert.equal((page1.match(/ name=/g)||[]).length,1);assert.match(page1,/name="client_name"/);
 const privateFields=[...page1.matchAll(/<input[^>]*data-contract-private[^>]*>/g)].map(m=>m[0]);
 assert.equal(privateFields.length,2);
 for(const field of privateFields){assert.doesNotMatch(field,/\bname=/);assert.match(field,/autocomplete="off"/);}
 assert.doesNotMatch(page1,/name="venue"|name="event_date"|Guardar y preparar WhatsApp/);
 assert.match(html,/data-contract-step="1"[^>]+ hidden/);
 for(const name of ['venue','event_date','event_description','service_count','pricing_style','client_type','commission','sound','stage','transport','price','quote_number','request_notes'])
  assert.match(html,new RegExp('name="'+name+'"'));
 assert.match(html,/data-contract-prev hidden>Anterior/);
 assert.match(html,/data-contract-next>Siguiente/);
 assert.match(html,/type="submit" hidden>Guardar y preparar WhatsApp/);
 assert.match(html,/fe-contract-saved" hidden/);
 assert.match(css,/@media\(max-width:540px\)[^\n]*\[data-contract-wizard\]/);
 const quote=api.renderRequest('presupuesto');assert.match(quote,/data-quote-wizard/);assert.doesNotMatch(quote,/data-contract-private/);
});
test('contract step validation and back navigation preserve fields in memory and reset on clear',()=>{
 const page=(i)=>({dataset:{contractStep:String(i)},hidden:i!==0,querySelector(){return this.invalid||null}});
 const progress=(i)=>({dataset:{contractProgress:String(i)},attrs:{},setAttribute(k,v){this.attrs[k]=v},removeAttribute(k){delete this.attrs[k]}});
 const steps=[page(0),page(1)],marks=[progress(0),progress(1)],buttons=[{},{},{}],saved={hidden:true};
 const headings=[{focus(){this.focused=true}},{focus(){this.focused=true}}];
 const privateFields=[{value:'Fixture-address'},{value:'Fixture-id'}];
 const container={querySelectorAll:()=>marks,querySelector:()=>saved};
 const form={dataset:{step:'0'},closest:()=>container,querySelectorAll:s=>s==='[data-contract-step]'?steps:privateFields,
  querySelector(sel){
    if(sel.includes('data-contract-prev'))return buttons[0];
    if(sel.includes('data-contract-next'))return buttons[1];
    if(sel.includes('type="submit"'))return buttons[2];
    const i=Number(sel.match(/data-contract-step="([01])"/)?.[1]);
    return sel.endsWith(' h3')?headings[i]:steps[i];
  }};
 const click=key=>api.handleContractStepClick({target:{closest:()=>({closest:()=>form,hasAttribute:k=>k===key})}});
 steps[0].invalid={reportValidity(){this.reported=true}};
 click('data-contract-next');assert.equal(form.dataset.step,'0');assert.equal(steps[0].invalid.reported,true);
 steps[0].invalid=null;
 click('data-contract-next');assert.equal(form.dataset.step,'1');assert.equal(steps[0].hidden,true);
 assert.equal(steps[1].hidden,false);assert.equal(saved.hidden,false);assert.equal(headings[1].focused,true);
 assert.equal(marks[1].attrs['aria-current'],'step');assert.equal(buttons[2].hidden,false);
 click('data-contract-prev');assert.equal(form.dataset.step,'0');assert.equal(saved.hidden,true);
 assert.equal(buttons[2].hidden,true);assert.equal(headings[0].focused,true);
 assert.equal(privateFields[0].value,'Fixture-address');assert.equal(privateFields[1].value,'Fixture-id');
 api.clearContractPrivate(form);assert.ok(privateFields.every(x=>x.value===''));
});
test('existing manual contract request excludes transient identifiers and does not change action',()=>{
 const data=new URLSearchParams({client_name:'Prueba Local',venue:'Lugar ficticio',event_date:'2027-01-03',event_description:'Servicio ficticio',request_notes:'Revisar disponibilidad'});
 const notes=api.requestNotes(data,api.collectRequestServices(data,'contrato'));
 const text=api.formatRequest({id:'fiction',kind:'contrato',status:'Pendiente de envío a WhatsApp',client_name:data.get('client_name'),venue:data.get('venue'),event_date:data.get('event_date'),event_description:data.get('event_description'),request_notes:notes});
 assert.match(text,/SOLICITUD DE CONTRATO/);assert.match(text,/Prueba Local/);assert.match(text,/Revisar disponibilidad/);
 assert.doesNotMatch(text,/Fixture-address|Fixture-id|Documento de identidad|Dirección completa/);
});
