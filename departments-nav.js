/* Flamenco Events | navegación única de gestión, no sustituye a la seguridad RLS. */
(function(){
'use strict';
const nav=document.getElementById('fe-departments'),cfg=window.FE_PORTAL_CONFIG;
if(!nav||!cfg?.url||!cfg?.anonKey||!window.supabase)return;
const db=window.supabase.createClient(cfg.url,cfg.anonKey);
const pathname=location.pathname.split('/').pop().toLowerCase();
const adminPages=['admin.html','marketing.html','staff.html','rrhh.html'];
const salesPages=['staff.html','marketing.html','rrhh.html'];
const subpages={
 'admin.html':[
  ['staff.html','Solicitudes y coordinación'],['admin.html#commercial-workflow','Presupuestos y eventos'],
  ['admin.html#fe-quote-followups','Estado de presupuestos'],['admin.html#create-contract','Contratos'],
  ['admin.html#publish-contract','Publicación privada'],['admin.html#pruebas-de-lanzamiento','Pruebas de lanzamiento'],
  ['admin.html#facturacion','Facturación'],['admin.html#create-payment','Cobros'],['admin.html#users-list','Usuarios'],
  ['admin.html#economic-integration','Integración económica'],['balances.html','Balances económicos']
 ],
 'marketing.html':[
  ['marketing.html#prospeccion','Prospección'],['marketing.html#sectores','Sectores'],
  ['marketing.html#campanas','Campañas'],['marketing.html#plan-marketing','Plan y tareas'],
  ['marketing-venues.html','Espacios prioritarios'],['marketing-planners.html','Wedding planners'],['marketing-metrics.html','Indicadores']
 ],
 'staff.html':[
  ['staff.html#inicio','Inicio · Calendario'],['staff.html#fechas','Fechas cerradas'],
  ['staff.html#presupuesto','Nuevo presupuesto'],['staff.html#contrato','Nuevo contrato'],
  ['staff.html#enviados','Presupuestos enviados'],['staff.html#clientes','Nuestros clientes'],
  ['staff.html#bodas','Bodas.net'],['staff.html#otras','Otras funciones']
 ],
 'rrhh.html':[['rrhh.html#listado','Listado de artistas'],['rrhh.html#seleccion','Selección para eventos']]
};
const mapKeys={'admin.html':'administracion','marketing.html':'marketing','staff.html':'comercial','rrhh.html':'rrhh'};
const names={'admin.html':'Administración','marketing.html':'Marketing','staff.html':'Comercial','rrhh.html':'RR. HH.'};
const mktPages=['marketing.html','marketing-venues.html','marketing-planners.html','marketing-task.html','marketing-metrics.html'];
const section=mktPages.includes(pathname)?'marketing.html':pathname==='balances.html'?'admin.html':adminPages.includes(pathname)?pathname:'staff.html';
let syncEpoch=0;
function link(href,label,active){
 const a=document.createElement('a');a.href='./'+href;a.textContent=label;
 if(active)a.setAttribute('aria-current','page');return a;
}
let refreshActive=()=>{},dismiss=()=>{};
document.addEventListener('pointerdown',event=>{if(!nav.contains(event.target))dismiss();});
window.addEventListener('hashchange',()=>refreshActive());
function build(role){
 nav.replaceChildren();nav.hidden=false;nav.classList.add('fe-nav-ready');nav.setAttribute('aria-label','Navegación principal y secciones');
 const line=document.createElement('div');line.className='fe-nav-top';
 const brand=link('portal.html#gestion','Volver a Gestión',false);brand.className='fe-dept-label';line.append(brand);nav.append(line);
 const content=document.createElement('div');content.className='fe-nav-content';
 const main=document.createElement('div');main.className='fe-nav-main';main.setAttribute('role','group');main.setAttribute('aria-label','Departamentos');
 const pages=role==='admin'?adminPages:salesPages;
 const sub=document.createElement('div');sub.className='fe-nav-sub';sub.id='fe-nav-sub';sub.setAttribute('role','group');sub.hidden=true;
 const buttons=new Map();let opened='',pinned=false,restore=false;
 function activeSubLink(u){
  const hash=location.hash;
  return u.pathname.split('/').pop()===pathname&&(u.hash===hash||
   (pathname==='staff.html'&&((!hash&&u.hash==='#inicio')||(u.hash==='#presupuesto'&&/^#presupuesto\/paso-[1-7]$/.test(hash))))||
   (pathname==='rrhh.html'&&!hash&&u.hash==='#listado'));
 }
 refreshActive=()=>{for(const a of sub.querySelectorAll('a')){
  if(activeSubLink(new URL(a.href)))a.setAttribute('aria-current','page');else a.removeAttribute('aria-current');
 }};
 function collapse(){
  const last=buttons.get(opened);if(last)last.setAttribute('aria-expanded','false');
  sub.hidden=true;sub.replaceChildren();opened='';pinned=false;
 }
 dismiss=collapse;
 function show(file,lock=false){
  if(opened===file){pinned=pinned||lock;return;}
  collapse();opened=file;pinned=lock;
  buttons.get(file).setAttribute('aria-expanded','true');sub.setAttribute('aria-label','Secciones de '+names[file]);
  for(const [href,label] of subpages[file]){
   const a=link(href,label,activeSubLink(new URL(href,location.href)));
   a.addEventListener('click',()=>setTimeout(collapse,0));sub.append(a);
  }
  sub.hidden=false;
 }
 for(const file of pages){
  const group=document.createElement('div');group.className='fe-nav-dept';
  const page=link('portal.html#gestion/'+mapKeys[file],names[file],section===file);
  const control=document.createElement('button');control.type='button';control.className='fe-nav-disclose';control.textContent='▾';
  control.setAttribute('aria-label','Secciones de '+names[file]);control.setAttribute('aria-expanded','false');control.setAttribute('aria-controls',sub.id);
  buttons.set(file,control);group.append(page,control);main.append(group);
  group.addEventListener('pointerenter',e=>{if(e.pointerType==='mouse'&&!pinned)show(file);});
  group.addEventListener('focusin',()=>{if(!restore)show(file);});
  control.addEventListener('click',e=>{if(opened===file&&pinned)collapse();else{show(file,true);if(e.detail===0)sub.querySelector('a')?.focus();}});
  group.addEventListener('keydown',e=>{if(e.key==='ArrowDown'){e.preventDefault();show(file,true);sub.querySelector('a')?.focus();}});
 }
 content.append(main,sub);nav.append(content);
 content.addEventListener('pointerleave',e=>{if(e.pointerType==='mouse'&&!pinned&&!sub.contains(document.activeElement))collapse();});
 content.addEventListener('focusout',e=>{if(!content.contains(e.relatedTarget))collapse();});
 content.addEventListener('keydown',e=>{if(e.key==='Escape'&&opened){
  e.preventDefault();const previous=buttons.get(opened);collapse();restore=true;previous?.focus();restore=false;
 }});
}
async function sync(){
 const epoch=++syncEpoch;nav.hidden=true;nav.classList.remove('fe-nav-ready');nav.replaceChildren();refreshActive=()=>{};dismiss=()=>{};
 try{const a=await db.auth.getUser();if(epoch!==syncEpoch||a.error||!a.data?.user)return;
 const p=await db.from('profiles').select('role').eq('id',a.data.user.id).maybeSingle();
 if(epoch!==syncEpoch||p.error||!['admin','sales'].includes(p.data?.role))return;
 build(p.data.role);
 }catch(_){nav.hidden=true}
}
db.auth.onAuthStateChange(()=>setTimeout(sync,0));
sync();
})();
