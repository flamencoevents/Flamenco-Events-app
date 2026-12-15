// Install @electric-sql/pglite and jsdom@26 in a temporary prefix, then set NODE_PATH to its node_modules.
const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const {PGlite}=require('@electric-sql/pglite');
const {JSDOM}=require('jsdom');
test('exact revision, retries, draft and access in isolated PostgreSQL',async()=>{
 const db=new PGlite();
 try{
 await db.exec(`create role anon; create role authenticated; create schema auth; create schema app_private;
 create table auth.users(id uuid primary key);
 insert into auth.users values ('00000000-0000-0000-0000-000000000001');
 create function auth.uid() returns uuid language sql as $$ select '00000000-0000-0000-0000-000000000001'::uuid $$;
 create function app_private.is_staff() returns boolean language sql as $$ select current_setting('test.profile',true) in ('admin','sales') $$;
 create table fe_quote_followups(source_key text primary key,quote_number text,revision integer,brand text,event_date date,venue text,pdf_url text,commercial_status text);
 insert into fe_quote_followups values ('TEST-v1','TEST',1,'FLAMENCO_EVENTS','2031-04-03','Lugar ficticio',null,'ENVIADO');
 create table accepted_quote_terms(id uuid,quote_number text,version int,total_payable_eur numeric,deposit_payable_eur numeric,billing_mode text,tax_details jsonb);
 insert into accepted_quote_terms values (null,'TEST',2,700,0,'test',null);
 grant usage on schema app_private to authenticated;`);
 await db.exec(fs.readFileSync('supabase/migrations/20261215090000_commercial_quote_decisions.sql','utf8'));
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
 row.commercial_quote_decisions={decision:args.p_decision,version:args.p_version+1,client_name:args.p_client||'',snapshot:{...row,venue:'Lugar ficticio',total_payable_eur:460}};
 return {single:async()=>({data:row.commercial_quote_decisions})}}};
 const ui=window.FECommercialDashboard;ui.init(db);await ui.load({id:'staff'},'sales');
 document.querySelector('[data-fe-section="enviados"]').click();
 const select=document.querySelector('[data-quote-decision]');select.value='Confirmado';select.dispatchEvent(new window.Event('change',{bubbles:true}));
 await new Promise(setImmediate);
 const form=document.querySelector('[data-quote-draft]');assert.match(form.textContent,/460/);
 form.elements.client_name.value='Cliente ficticio';form.dispatchEvent(new window.Event('submit',{bubbles:true,cancelable:true}));
 await new Promise(setImmediate);await ui.load({id:'staff'},'admin');
 assert.equal(document.querySelector('[data-quote-draft]').elements.client_name.value,'Cliente ficticio');
 dom.window.close();
});
