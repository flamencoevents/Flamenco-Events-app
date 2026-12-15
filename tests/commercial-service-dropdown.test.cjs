const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const vm=require('node:vm');
const source=fs.readFileSync('commercial-dashboard-v2.js','utf8');
const staff=fs.readFileSync('staff.html','utf8');
const ctx={window:{}};
vm.runInNewContext(source.replace('})(window);','root.check={renderRequest,collectRequestServices,formatRequest};})(window);'),ctx);
const api=ctx.window.check;
const form=(data)=>new URLSearchParams(data);
test('the quote form shows 14 catalog names and a custom option with no internal amounts',()=>{
 const html=api.renderRequest('presupuesto');
 const first=html.match(/<select name="catalog_service" required>([\s\S]*?)<\/select>/)[1];
 assert.equal((first.match(/<option>/g)||[]).length,14);
 assert.match(first,/Cuadro de baile Suite Flamenca IV/);
 assert.match(html,/Segundo servicio \(opcional\)/);
 assert.match(first,/Otro \/ formación a medida/);
 assert.doesNotMatch(first,/€|https:\/\/|@/);
 assert.match(staff,/commercial-dashboard-v2\.js\?v=20261215-selector-servicios/);
});
test('two chosen services are saved in the legacy compatible format without dropping notes',()=>{
 const data=api.collectRequestServices(form({catalog_service:'Dúo Son del Alma',catalog_second:'DJ para barra libre',service_count:'1',event_description:'Dos pases de 30 minutos'}),'presupuesto');
 assert.equal(data.description,'Servicio 1: Dúo Son del Alma\nServicio 2: DJ para barra libre\nDetalles de formación, pases y duración: Dos pases de 30 minutos');
 assert.equal(data.count,'2');
 const legacy=api.formatRequest({kind:'presupuesto',client_name:'Ficticio',venue:'Ensayo',id:'ficticio',event_description:data.description,request_notes:'Número de servicios: '+data.count});
 assert.match(legacy,/^\/presupuesto\nNúmero de servicios: 2/);
 assert.equal(legacy.match(/Servicio 1:/g).length,1);
});
test('a standard selection needs no free text; custom or additional services require detail',()=>{
 assert.equal(api.collectRequestServices(form({catalog_service:'Sonorización'}),'presupuesto').description,'Servicio 1: Sonorización');
 assert.throws(()=>api.collectRequestServices(form({catalog_service:'custom'}),'presupuesto'),/forma/);
 assert.throws(()=>api.collectRequestServices(form({catalog_service:'Sonorización',service_count:'3'}),'presupuesto'),/adicionales/);
 assert.throws(()=>api.collectRequestServices(form({catalog_service:'unknown'}),'presupuesto'),/catálogo/);
 const m=api.collectRequestServices(form({catalog_service:'custom',event_description:'Guitarra y violín'}),'presupuesto');
 assert.equal(m.description,'Servicio 1: Guitarra y violín');
});
test('contract keeps its original form and notes',()=>{
 assert.doesNotMatch(api.renderRequest('contrato'),/catalog_service|catalog_second/);
 assert.equal(api.collectRequestServices(form({event_description:'  texto previo ',service_count:'3'}),'contrato').description,'texto previo');
});