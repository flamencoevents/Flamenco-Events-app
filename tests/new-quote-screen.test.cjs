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
test('Nuevo presupuesto keeps the direct flow as primary and WhatsApp as optional',()=>{
  const ctx=vm.createContext({requests:[]});
  vm.runInContext(read('function renderRequest(kind)','function quoteDraft('),ctx);
  const quote=ctx.renderRequest('presupuesto');
  assert.match(quote,/<b>Prepara el presupuesto desde el panel.<\/b>/);
  assert.doesNotMatch(quote,/Continúa la solicitud en WhatsApp|Selecciona el grupo/);
  assert.match(quote,/<button type="submit" value="direct">Guardar y pasar a revisión<\/button><details[^>]*><summary>Otra opción: WhatsApp<\/summary>/);
  assert.match(quote,/<button type="submit" value="whatsapp">Guardar para continuar en WhatsApp<\/button>/);
  assert.match(quote,/No se envía ningún mensaje automáticamente/);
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
