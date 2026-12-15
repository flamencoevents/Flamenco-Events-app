// Install @electric-sql/pglite and jsdom@26 in a temporary prefix, then set NODE_PATH to its node_modules.
const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const {PGlite}=require('@electric-sql/pglite');
const {JSDOM}=require('jsdom');
test('exact revision, retries, draft and access in isolated PostgreSQL',async()=>{
 const db=new PGlite();
 try{
 await db.exec(fs.readFileSync('tests/commercial-decisions-fixture.sql','utf8'));
 await db.exec(fs.readFileSync('supabase/migrations/20261215090000_commercial_quote_decisions.sql','utf8'));
 await db.exec(fs.readFileSync('supabase/migrations/20261215090200_quote_draft_identity.sql','utf8'));
 const save=async(version,state,name=null)=>(await db.query('select * from save_commercial_quote($1,$2,$3,$4)',['TEST-v1',version,state,name])).rows[0];
 await db.exec("set role authenticated; set test.profile='sales'");
 assert.equal((await save(0,'Enviado')).version,1);
 await assert.rejects(save(1,'Confirmado'),/Faltan/);
 await db.exec("reset role; insert into accepted_quote_terms values (null,'TEST',1,460,0,'test',null); set role authenticated");
 const confirmed=await save(1,'Confirmado');
 assert.equal(confirmed.snapshot.total_payable_eur,460);
 assert.equal(confirmed.snapshot.deposit_payable_eur,0);
 assert.equal((await save(1,'Confirmado')).version,2);
 await db.exec("reset role; update fe_quote_followups set venue='Cambio de origen',commercial_status='CERRADO'; set role authenticated; set test.profile='admin'");
 const saved=await save(2,'Confirmado','Cliente ficticio');
 assert.equal(saved.snapshot.venue,'Lugar ficticio');
 assert.equal((await save(2,'Confirmado','Cliente ficticio')).version,3);
 await assert.rejects(save(1,'Rechazado'),/cambiado/);
 assert.equal((await save(3,'Rechazado')).decision,'Rechazado');
 await db.exec("set test.profile='client'");
 assert.equal((await db.query('select * from commercial_quote_decisions')).rows.length,0);
 await assert.rejects(save(4,'Enviado'),/Acceso reservado/);
 await db.exec('reset role; set role anon');
 await assert.rejects(save(4,'Enviado'),/permission denied/);
 }finally{await db.close()}
});
test('staff entry opens the exact draft, saves the client and reopens after reload',async()=>{
 const html=fs.readFileSync('staff.html','utf8');
 const dom=new JSDOM(html,{runScripts:'outside-only'});
 const {window}=dom,document=window.document;
 const script=[...document.scripts].find(s=>s.src.includes('commercial-dashboard-v2.js'));
 assert.ok(script);
 window.eval(fs.readFileSync(script.getAttribute('src').split('?')[0],'utf8'));
 const row={source_key:'TEST-v1',quote_number:'TEST',revision:1,venue:'Lugar ficticio',commercial_status:'ENVIADO',is_test:false};
 const db={from(table){const q={select(){return q},in(){return q},order(){return q},limit(){return q},then(resolve){resolve({data:table==='fe_quote_followups'?[structuredClone(row)]:[]})}};return q},
 rpc(name,args){assert.equal(name,'save_commercial_quote');assert.equal(args.p_key,row.source_key);
 row.commercial_quote_decisions={decision:args.p_decision,version:args.p_version+1,client_name:args.p_client||'',snapshot:{...row,venue:'Lugar ficticio',total_payable_eur:460,staff_menu:{artists:3,technicians:1}}};
 return {single:async()=>({data:row.commercial_quote_decisions})}}};
 const ui=window.FECommercialDashboard;ui.init(db);await ui.load({id:'staff'},'sales');
 document.querySelector('[data-fe-section="enviados"]').click();
 const select=document.querySelector('[data-quote-decision]');select.value='Confirmado';select.dispatchEvent(new window.Event('change',{bubbles:true}));
 await new Promise(setImmediate);
 const form=document.querySelector('[data-quote-draft]');assert.match(form.textContent,/460/);assert.match(form.textContent,/menú: 4.*3 artista.*1 técnico/);
 form.elements.client_name.value='Cliente ficticio';form.dispatchEvent(new window.Event('submit',{bubbles:true,cancelable:true}));
 await new Promise(setImmediate);await ui.load({id:'staff'},'admin');
 assert.equal(document.querySelector('[data-quote-draft]').elements.client_name.value,'Cliente ficticio');
 document.querySelector('[data-fe-section="presupuesto"]').click();
 let requests=0;
 db.functions={invoke:async(name,{body})=>{
  assert.equal(name,'quote-bridge');assert.deepEqual({...body},{operation:'commercial_pdf',source_sheet:'FE_Cola',source_key:'X26-P900001-v2',quote_number:'X26-P900001',version:2});
  return {data:++requests===1?{source_key:body.source_key,state:'pending'}:{source_key:body.source_key,state:'ready',file_id:'fixture_pdf'}};
 }};
 const pdfForm=document.querySelector('[data-existing-pdf]');
 pdfForm.elements.quote_number.value='X26-P900001';pdfForm.elements.version.value='2';
 pdfForm.requestSubmit();await new Promise(setImmediate);
 assert.match(pdfForm.textContent,/preparando/);
 pdfForm.requestSubmit();await new Promise(setImmediate);
 assert.equal(pdfForm.querySelector('a').href,'https://drive.google.com/uc?export=download&id=fixture_pdf');
 dom.window.close();
});
test('direct decision freezes issued terms with no accepted quote or event',async()=>{
 const db=new PGlite();
 try{
  for(const path of ['tests/commercial-decisions-fixture.sql','supabase/migrations/20261215090000_commercial_quote_decisions.sql','supabase/migrations/20261215090200_quote_draft_identity.sql'])await db.exec(fs.readFileSync(path,'utf8'));
  await db.exec(`update fe_quote_followups set issued_terms='{"staff_menu":{"artists":3,"technicians":1},"total_payable_eur":321,"deposit_payable_eur":0,"conditions":"Condición ficticia"}'; set role authenticated; set test.profile='sales'`);
  const r=await db.query("select * from save_commercial_quote('TEST-v1',0,'Confirmado','Prueba','FICTICIO','Dirección ficticia')");
  assert.equal(r.rows[0].snapshot.staff_menu.artists,3);assert.equal(r.rows[0].snapshot.total_payable_eur,321);assert.equal(r.rows[0].client_document,'FICTICIO');
  await db.exec('reset role');
  await assert.rejects(db.exec("update fe_quote_followups set issued_terms='{}'"),/inmutables/);
  assert.equal((await db.query("select * from accepted_quote_terms where version=1")).rows.length,0);
 }finally{await db.close();}
});
