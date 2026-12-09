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

let mode='real', realEpoch=0, items=[];
const source=window.FEEventData;
function clearReal(){
 ++realEpoch;items=[];$('real-card').replaceChildren();$('real-event').replaceChildren();$('real-event').disabled=true;$('real-status').textContent='';
}
function modeView(next){
 mode=next;clearReal();
 $('real-mode').setAttribute('aria-pressed',String(mode==='real'));
 $('trial-mode').setAttribute('aria-pressed',String(mode==='trial'));
 $('real').hidden=mode!=='real';$('trial').hidden=mode!=='trial';
 $('mode-note').textContent=mode==='real'?'Consulta interna de solo lectura. No se envían avisos ni se modifican registros.':'Modo prueba. Datos ficticios. Nada se guarda ni se envía.';
 if(mode==='real'){realNav();void readList();}
 else render();
}
function realNav(){
 const host=$('real-views');host.replaceChildren();
 for(const [k,name] of Object.entries(titles)){
  if(k==='admin'&&role!=='admin')continue;
  const b=action(name,()=>{area=k;realNav();$('real-views').querySelector('[aria-pressed=true]')?.focus();void readCard();});
  b.setAttribute('aria-pressed',String(area===k));host.append(b);
 }
}
function selectLabel(e){
 const name=e.title||e.venue||'Evento sin nombre';
 const origin=e.origin==='catalog'?'Cuentas':'Portal';
 const ref=e.quote_number?' · '+e.quote_number:'';
 return (e.event_date?when(e.event_date)+' · ':'')+name+ref+' · '+origin;
}
async function readList(){
 if(!role||mode!=='real')return;
 const prev=$('real-event').value;clearReal();
 const ticket=realEpoch, who=role;
 $('real-status').textContent='Consultando el año seleccionado…';
 try{
  const loaded=await source.list(db,who,Number($('real-year').value));
  if(ticket!==realEpoch||role!==who||mode!=='real')return;
  items=loaded;
  for(const e of items){const opt=node('option',selectLabel(e));opt.value=e.key;$('real-event').append(opt);}
  if(items.some(e=>e.key===prev))$('real-event').value=prev;
  $('real-event').disabled=!items.length;
  if(!items.length){$('real-status').textContent='No hay registros en estas fuentes para este año.';return;}
  await readCard();
 }catch{if(ticket===realEpoch)$('real-status').textContent='No se pudo consultar el listado. Pulsa Actualizar para reintentar.';}
}
const contractLabels={signed:'Firmado',sent:'Enviado',draft:'Borrador',ready:'Preparado'};
const payLabels={received:'Cobro registrado',pending:'Pendiente'};
const eventLabels={accepted:'Aceptado',confirmed:'Confirmado',completed:'Realizado',contract_pending:'Contrato pendiente',cancelled:'Cancelado',draft:'Borrador',pending:'Pendiente',provisional:'Provisional'};
function known(x,chart){return !x?'Sin verificar':chart[x]??'Revisar estado';}
function drawReal(e,v){
 const host=$('real-card');host.replaceChildren();const p=panel(e.title||e.venue||'Ficha de evento');
 const sourceLabel=e.origin==='catalog'?'Catálogo de Cuentas':'Evento del portal';
 const contract=v.contract?known(v.contract,contractLabels):v.hasDocument?'Documento enlazado; firma sin verificar':'Firma sin verificar';
 const lines=[['Fuente',sourceLabel],['Fecha',v.date?when(v.date):'Sin fecha'],['Referencia',v.quote?String(v.quote)+(v.version?' · v'+v.version:''):'Sin referencia'],['Contrato',contract]];
 if(e.origin==='portal')lines.push(['Estado del evento',known(v.status,eventLabels)]);
 if(area==='admin'&&v.contracted!==null&&Number.isFinite(Number(v.contracted)))lines.push(['Importe en presupuesto aceptado',euro(Number(v.contracted)*100)]);
 facts(p,lines);
 if(e.origin==='catalog')p.append(node('p','El registro de Cuentas no equivale a reserva cobrada ni a contrato firmado.'));
 if(area==='rrhh'){
  facts(p,[['Lugar',v.venue||'Sin lugar'],['Horario registrado',v.schedule||'Sin verificar'],['Servicio',v.performance||'Sin detallar']]);
  p.append(node('p','Directorio: '+v.activeRosterCount+' colaboradores activos.'));
  if(!v.crew.length)p.append(node('p','No hay asignaciones vinculadas a esta ficha.'));
  else {const ul=node('ul');for(const line of v.crew)ul.append(node('li',line.name+' · '+(line.slot||'Función sin indicar')));p.append(ul);}
 }else{
  p.append(node('h3','Estado de cobros'));
  if(!v.payments.length)p.append(node('p','No hay vencimientos vinculados en el portal. No se puede verificar el cobro desde esta ficha.'));
  else{const ul=node('ul');for(const x of v.payments){
   const label=[x.label||'Vencimiento',known(x.status,payLabels),x.due_on?when(x.due_on):null];
   if(area==='admin'&&x.amount_eur!==null&&Number.isFinite(Number(x.amount_eur)))label.push(euro(Number(x.amount_eur)*100));
   ul.append(node('li',label.filter(Boolean).join(' · ')));
  }p.append(ul);}
  if(area==='admin')p.append(node('p','Conciliación ING y margen real: aún no conectados.'));
 }
 host.append(p);
}
async function readCard(){
 const e=items.find(x=>x.key===$('real-event').value);if(!role||mode!=='real'||!e)return;
 const ticket=++realEpoch, who=role, view=area;
 $('real-card').replaceChildren();$('real-status').textContent='Cargando ficha…';
 try{
  const v=await source.readDetails(db,who,view,e);
  if(ticket!==realEpoch||role!==who||mode!=='real')return;
  if(!v)throw Error('Ficha no disponible.');
  drawReal(e,v);
  const c=items.filter(x=>x.origin==='catalog').length;
  $('real-status').textContent=c+' registros de Cuentas y '+(items.length-c)+' eventos del portal.';
 }catch{if(ticket===realEpoch)$('real-status').textContent='No se pudo consultar la ficha seleccionada.';}
}
$('real-mode').addEventListener('click',()=>{if(role)modeView('real');});
$('trial-mode').addEventListener('click',()=>{if(role)modeView('trial');});
$('real-year').addEventListener('change',readList);
$('real-event').addEventListener('change',readCard);
$('real-refresh').addEventListener('click',readList);

function launch(r){
 role=r;state=M.fixtures();area=Object.hasOwn(titles,areaIn)&&!(areaIn==='admin'&&r!=='admin')?areaIn:r==='admin'?'admin':'sales';
 const sel=$('event');sel.replaceChildren();
 for(const event of state.events){const o=node('option',event.brand+' · '+event.title);o.value=event.id;sel.append(o)}
 const y=$('real-year');if(!y.options.length){const year=new Date().getFullYear();for(const n of [...new Set([2025,2026,2027,year,year+1])].sort((a,b)=>a-b)){const o=node('option',String(n));o.value=String(n);y.append(o);}y.value=String(Math.max(2027,year));}
 $('gate').hidden=true;$('mode').hidden=false;modeView('real');
}
$('event').addEventListener('change',()=>say(''));
$('reset').addEventListener('click',()=>{state=M.fixtures();say('Datos de prueba restablecidos.');});
const cfg=window.FE_PORTAL_CONFIG;
if(!cfg?.url||!cfg?.anonKey||!window.supabase){$('gate').textContent='Acceso no disponible. Usa Acceso a clientes.';return;}
const db=window.supabase.createClient(cfg.url,cfg.anonKey);
async function auth(){
 const ticket=++epoch;role=null;state=M.fixtures();clearReal();$('mode').hidden=true;$('real').hidden=true;$('trial').hidden=true;$('card').replaceChildren();$('notice').textContent='';$('gate').hidden=false;$('gate').textContent='Comprobando acceso…';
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
