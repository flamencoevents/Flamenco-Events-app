const assert=require('node:assert/strict');
const {test}=require('node:test');
const fs=require('node:fs');
const path=require('node:path');
const vm=require('node:vm');
const source=fs.readFileSync(path.resolve(__dirname,'../commercial-dashboard-v2.js'),'utf8');
const read=(start,end)=>{
  const a=source.indexOf(start),b=source.indexOf(end,a+start.length);
  assert(a>=0&&b>a);return source.slice(a,b);
};
test('Nuevo presupuesto does not ask staff to use WhatsApp to create the quote',()=>{
  const ctx=vm.createContext({requests:[]});
  vm.runInContext(read('function renderRequest(kind)','function quoteDraft('),ctx);
  const quote=ctx.renderRequest('presupuesto');
  assert.match(quote,/<b>Prepara el presupuesto desde el panel.<\/b>/);
  assert.doesNotMatch(quote,/Continúa la solicitud en WhatsApp|Selecciona el grupo/);
  assert.match(quote,/<button type="submit" value="direct" disabled>Guardar y pasar a revisión<\/button>/);
  assert.doesNotMatch(quote,/Guardar para continuar en WhatsApp|value="whatsapp"/);
  assert.match(quote,/No necesitas abrir WhatsApp para crear el presupuesto/);
  const contract=ctx.renderRequest('contrato');
  assert.match(contract,/Continúa la solicitud en WhatsApp/);
  assert.doesNotMatch(contract,/value="direct"/);
});
test('reviewing the drafted quote does not create it or request a PDF until confirmation',async()=>{
  const calls=[];
  const opts={role:'sales',actor:{id:'fixture'},lookupEpoch:1,
    database:{functions:{invoke:async(_,{body})=>{
      calls.push(body.operation);
      return {data:body.operation==='commercial_preview'
        ?{state:'preview',ticket:'ficticio',client:'Prueba',date:'2027-01-03',venue:'Local ficticio',service:'Flamenco',description:'Ensayo',terms:'No válido',total:500}
        :body.operation==='commercial_create'?{state:'registered',source_key:'X26-P900001-v1',quote_number:'X26-P900001',version:1}
        :{state:'pending',source_key:'X26-P900001-v1'}};
    }}}};
  const ctx=vm.createContext(opts);
  vm.runInContext(read('async function directQuoteAction(event)','function directQuoteCard('),ctx);
  const out={textContent:'',append(s){this.textContent+=s;}};
  const card={isConnected:true,querySelector:()=>out};
  const button={dataset:{directQuote:'ficticio'},closest:()=>card};
  const event={target:{closest:()=>button}};
  await ctx.directQuoteAction(event);
  assert.deepEqual(calls,['commercial_preview']);
  assert.equal(button.textContent,'Confirmar y generar PDF');
  await ctx.directQuoteAction(event);
  assert.deepEqual(calls,['commercial_preview','commercial_create','commercial_pdf']);
  assert.match(out.textContent,/Canva está preparando el PDF/);
});
test('staff.html saves on Enter, focuses the draft, confirms and opens its PDF without WhatsApp',async()=>{
 const {JSDOM}=require('jsdom');
 const dom=new JSDOM(fs.readFileSync('staff.html','utf8'),{url:'https://fixture.invalid',runScripts:'outside-only'});
 const w=dom.window,d=w.document;
 try{
  Object.defineProperty(w,'crypto',{value:require('node:crypto').webcrypto});w.TextEncoder=TextEncoder;
  const operations=[],saved=[],key='X26-P900001-v1';
  const row={source_key:key,quote_number:'X26-P900001',revision:1,is_test:true,reminder_status:'NO_PROGRAMADO',commercial_status:'ENVIADO',client_label:'PRUEBA ficticia'};
  const db={from(table){let record;const q={select:()=>q,in:()=>q,order:()=>q,limit:()=>q,eq:()=>q,
    insert(r){record=r;return q;},async single(){saved.push(record);return {data:record};},async maybeSingle(){return {data:row};},
    then(resolve){resolve({data:[]});}};return q;},
    functions:{invoke:async(_, {body})=>{
     operations.push(body.operation);
     if(body.operation==='commercial_services')return {data:{services:[{code:'1.1',label:'Servicio ficticio',formation:'Formación ficticia',base_eur:123.45}]}};
     if(body.operation==='commercial_preview')return {data:{state:'preview',ticket:'fixture',total:321}};
     if(body.operation==='commercial_create')return {data:{state:'registered',source_key:key,quote_number:'X26-P900001',version:1}};
     return {data:{state:'ready',source_key:key,file_id:'fixture_file'}};
    }}};
  w.eval(source);w.FECommercialDashboard.init(db);await w.FECommercialDashboard.load({id:'fixture-actor'},'sales');
  d.querySelector('[data-fe-section="presupuesto"]').click();
  const form=d.querySelector('[data-fe-request="presupuesto"]');
  await new Promise(setImmediate);const selector=form.elements.service_code_primary;
  assert.equal(selector.disabled,false);selector.value="1.1";selector.dispatchEvent(new w.Event("change"));
  assert.match(form.querySelector("[data-fe-price-reference]").textContent,/123,45/);
  for(const [field,value] of Object.entries({client_name:'PRUEBA ficticia',venue:'Lugar ficticio',event_description:'Servicio ficticio',event_date:'2031-05-03'}))form.elements[field].value=value;
  form.dispatchEvent(new w.Event('submit',{bubbles:true,cancelable:true}));
  for(let n=0;n<50&&!d.querySelector('[data-direct-quote]');n++)await new Promise(r=>setTimeout(r,10));
  const review=d.querySelector('[data-direct-quote]');assert.equal(saved.length,1);assert.equal(saved[0].direct_pdf,true);assert.deepEqual(Array.from(saved[0].service_codes),["1.1"]);
  assert.equal(d.activeElement,review);assert.deepEqual(operations,["commercial_services","commercial_services"]);
  review.click();await new Promise(setImmediate);review.click();await new Promise(setImmediate);
  assert.deepEqual(operations.filter(x=>x!=='commercial_services'),['commercial_preview','commercial_create','commercial_pdf']);
  assert.equal(review.closest('article').querySelector('a').href,'https://drive.google.com/uc?export=download&id=fixture_file');
  d.querySelector('[data-fe-section="enviados"]').click();
  assert.match(d.querySelector('#fe-commercial-dashboard').textContent,/Aviso no programado/);
 }finally{dom.window.close();}
});
