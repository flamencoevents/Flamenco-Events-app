'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const m=require('../event-closeout-data.js');
const catalog={year:2027,source_row:29,event_date:'2027-05-29',venue:'Finca ficticia',quote_number:'X1',contract_url:'https://example.test/a',account_values:{paid:400}};
const real={id:'e',is_test:false,title:'Boda ficticia',event_date:'2027-05-29',quote_terms_id:'q'};
test('sources are distinct; test records and raw account values are excluded',()=>{
 const rows=m.project([real,{...real,id:'test',is_test:true}],[catalog]);
 assert.equal(rows.length,2);
 const c=rows.find(x=>x.origin==='catalog');
 assert.equal(c.key,'catalog:2027:29');assert.equal(c.hasDocument,true);assert.equal(c.contract_url,undefined);assert.equal(c.account_values,undefined);
 const d=m.details(c,null,[],[],[],[],'sales','sales');
 assert.equal(d.contract,null);assert.deepEqual(d.payments,[]);
});
const response={
 events:[real],accounts_event_catalog:[catalog],
 accepted_quote_terms:[{quote_number:'X1',version:2,total_payable_eur:120}],
 event_contracts:[{state:'signed',signed_at:null}],
 event_payment_schedule:[{label:'Reserva',status:'pending',amount_eur:30}],
 fe_artist_assignments:[{artist_id:'a',role_in_event:'Cante',payment_amount_eur:90}],
 fe_artist_roster:[{id:'a',display_name:'Prueba',active:true,email:'drop@example.test'}]
};
function fake(errorTable){
 const calls=[];
 return {calls,from(table){
  const chain={then(cb){return Promise.resolve(cb({data:response[table],error:table===errorTable?Error('fake'):null}));}};
  for(const name of ['select','eq','gte','lte','order','limit'])chain[name]=(...args)=>{calls.push([table,name,...args]);return chain;};
  return chain;
 }};
}
test('real list requests only non-test portal rows and the selected accounts year',async()=>{
 const db=fake(); const given=await m.list(db,'sales',2027);assert.equal(given.length,2);
 assert.ok(db.calls.some(x=>x.join('|')==='events|eq|is_test|false'));
 assert.ok(db.calls.some(x=>x.join('|')==='accounts_event_catalog|eq|year|2027'));
 await assert.rejects(m.list(fake('events'),'admin',2027));
});
test('Commercial requests and receives no amounts; signature must have a date',async()=>{
 const db=fake(); const event=m.project([real],[])[0];
 const d=await m.readDetails(db,'sales','sales',event);
 assert.equal(d.contracted,null);assert.equal(d.contract,null);
 assert.equal(d.payments[0].amount_eur,undefined);
 assert.ok(!db.calls.some(x=>x[1]==='select'&&x[2].includes('_eur')));
 const admin=await m.readDetails(fake(),'admin','admin',event);assert.equal(admin.contracted,120);
 const deny=fake(); await assert.rejects(m.readDetails(deny,'sales','admin',event)); assert.equal(deny.calls.length,0);
});
test('RRHH reads assignments by exact existing catalog key, without financial or contact fields',async()=>{
 const db=fake();const event=m.project([],[catalog])[0];
 const d=await m.readDetails(db,'sales','rrhh',event);
 assert.deepEqual(d.crew,[{name:'Prueba',slot:'Cante'}]);
 assert.ok(db.calls.some(x=>x.join('|')==='fe_artist_assignments|eq|catalog_year|2027'));
 assert.ok(db.calls.some(x=>x.join('|')==='fe_artist_assignments|eq|catalog_source_row|29'));
 assert.ok(!db.calls.some(x=>x[1]==='select'&&/email|phone|_eur/.test(x[2])));
});
