/* This screen uses fabricated fixtures only. Supabase is only used to read the signed-in role. */
(function(){
'use strict';
const M=window.FEEventTrial,$=id=>document.getElementById(id);
const titles={admin:'Administración',sales:'Comercial',rrhh:'RR. HH.'};
const sales={accepted:'Presupuesto aceptado',quoted:'Presupuesto enviado'};
const contracts={signed:'Firmado',not_started:'Sin contrato'};
const euro=n=>new Intl.NumberFormat('es-ES',{style:'currency',currency:'EUR'}).format(n/100);
const when=d=>d.split('-').reverse().join('/');
const areaIn=new URL(location.href).searchParams.get('area');
let state=M.fixtures(),role=null,area='sales',epoch=0;
function node(tag,text){const n=document.createElement(tag);if(text!==undefined)n.textContent=text;return n;}
function action(label,fn){const b=node('button',label);b.type='button';b.addEventListener('click',fn);return b;}
function facts(container,items){const d=node('div');d.className='facts';for(const [k,v] of items){const x=node('div');x.className='fact';x.append(node('strong',k),node('span',v));d.append(x)}container.append(d);}
function panel(title){const p=node('section');p.className='panel';p.append(node('h3',title));return p;}
function say(text,focus){render(focus);$('notice').textContent=text;}
function selectFor(label,options){const select=node('select');select.setAttribute('aria-label',label);for(const [id,title] of options){const o=node('option',title);o.value=id;select.append(o)}return select;}
function render(focus){
 if(!role)return;
 const e=state.events.find(x=>x.id===$('event').value);
 const view=M.projection(state,e,area,role);if(!view)return;
 const nav=$('views');nav.replaceChildren();let selectedButton;
 for(const k of Object.keys(titles)){if(k==='admin'&&role!=='admin')continue;const b=action(titles[k],()=>{area=k;say('','tab')});b.setAttribute('aria-pressed',String(area===k));nav.append(b);if(area===k)selectedButton=b;}
 const host=$('card');host.replaceChildren();
 const p=panel(view.brand+' · '+view.title+' · '+when(view.date));
 facts(p,[['Comercial',sales[view.sale]],['Contrato',contracts[view.contract]],['Referencia',view.id]]);
 if(area==='sales'){
  p.append(node('p',view.paymentSummary.length?view.paymentSummary.map(x=>x.label+': '+x.status).join(' · '):'Sin compromisos de cobro'));
  p.append(node('p',view.crewReady?'Equipo completo':'Equipo por completar'));
 }
 if(area==='rrhh'){
  facts(p,[['Lugar',view.venue],['Llegada',view.call],['Prueba de sonido',view.soundcheck],['Horario',view.start+'–'+view.end]]);
  const ul=node('ul');for(const slot of view.requirements){const a=view.crew.find(x=>x.slot===slot);ul.append(node('li',slot+': '+(a?state.people.find(x=>x.id===a.person).name:'sin asignar')))}p.append(ul);
  if(view.contract==='signed'){
   const pending=view.requirements.filter(x=>!view.crew.some(c=>c.slot===x));
   if(pending.length){
    const row=node('div');row.className='actions';
    const slot=selectFor('Función a cubrir',pending.map(x=>[x,x]));
    const people=selectFor('Persona',state.people.filter(x=>!view.crew.some(c=>c.person===x.id)).map(x=>[x.id,x.name+(M.conflict(state,e,x.id)?' · Solape':'')]));
    row.append(slot,people,action('Asignar en la prueba',()=>say(M.assign(state,e,people.value,slot.value,role)?'Asignación de prueba registrada.':'No se puede asignar: la persona tiene un solape o la función ya está cubierta.','tab')));
    p.append(row);
   }
  }else p.append(node('p','Sin asignación definitiva hasta que conste la firma.'));
 }
 if(area==='admin'){
  p.append(node('p',view.payments.length?view.payments.map(x=>x.label+': '+euro(x.cents)+' · '+x.status).join(' / '):'Sin vencimientos registrados'));
  facts(p,[['Margen directo previsto',view.margin?euro(view.margin.planned):'No contratado'],['Margen con costes registrados',view.margin?.actual!=null?euro(view.margin.actual):'Sin costes reales completos']]);
  p.append(node('p','Margen del servicio, no saldo disponible ni beneficio de la empresa.'));
 }
 host.append(p);
 if(area==='admin'){
  const bank=panel('Conciliación de prueba');
  for(const entry of state.entries){
   const row=node('div');row.className='entry';row.append(node('strong',entry.label+' · '+euro(entry.cents)));
   if(entry.kind==='transfer')row.append(node('p','Traspaso: excluido de ventas.'));
   else if(state.matches[entry.id]){
    const target=state.events.find(x=>x.payments.some(p=>p.id===state.matches[entry.id]));
    row.append(node('span',' · Conciliado con '+target.id),action('Deshacer',()=>say(M.unlink(state,role,entry.id)?'Conciliación deshecha.':'Sin cambios.','tab')));
   }else{
    const options=M.candidates(state,entry);
    row.append(node('p',(entry.kind==='cash'?'Efectivo':'Banco')+' · '+(options.length?'Coincidencias para revisar:':'Sin coincidencia. No se cuenta como cobrado.')));
    for(const {e,p,exact} of options)row.append(action('Confirmar '+e.id+' · '+p.label+(exact?' (referencia coincide)':''),()=>say(M.link(state,role,entry.id,p.id)?'Cobro de prueba confirmado.':'No se pudo confirmar.','tab')));
   }
   bank.append(row);
  }
  host.append(bank);
 }
 if(focus==='tab')selectedButton?.focus();
}
function launch(r){
 role=r;state=M.fixtures();area=Object.hasOwn(titles,areaIn)&&!(areaIn==='admin'&&r!=='admin')?areaIn:r==='admin'?'admin':'sales';
 const sel=$('event');sel.replaceChildren();
 for(const event of state.events){const o=node('option',event.brand+' · '+event.title);o.value=event.id;sel.append(o)}
 $('gate').hidden=true;$('trial').hidden=false;render();
}
$('event').addEventListener('change',()=>say(''));
$('reset').addEventListener('click',()=>{state=M.fixtures();say('Datos de prueba restablecidos.');});
const cfg=window.FE_PORTAL_CONFIG;
if(!cfg?.url||!cfg?.anonKey||!window.supabase){$('gate').textContent='Acceso no disponible. Usa Acceso a clientes.';return;}
const db=window.supabase.createClient(cfg.url,cfg.anonKey);
async function auth(){
 const ticket=++epoch;role=null;state=M.fixtures();$('trial').hidden=true;$('card').replaceChildren();$('notice').textContent='';$('gate').hidden=false;$('gate').textContent='Comprobando acceso…';
 try{
  const a=await db.auth.getUser();if(ticket!==epoch)return;
  if(a.error||!a.data?.user){$('gate').textContent='Inicia sesión con un perfil del equipo desde Acceso a clientes.';return;}
  const p=await db.from('profiles').select('role').eq('id',a.data.user.id).maybeSingle();
  if(ticket!==epoch)return;
  if(p.error||!['admin','sales'].includes(p.data?.role)){$('gate').textContent='Vista de prueba reservada al equipo interno.';return;}
  launch(p.data.role);
 }catch{if(ticket===epoch)$('gate').textContent='No se pudo comprobar el acceso.';}
}
db.auth.onAuthStateChange(ev=>{if(['SIGNED_OUT','SIGNED_IN','USER_UPDATED'].includes(ev))setTimeout(auth,0)});
auth();
})();
