/* Titles and routes refer to sections in the authenticated department workspaces. */
(function(root){
 'use strict';
 const admin=(fragment,label)=>[label,'admin.html#'+fragment];
 const section=(file,fragment,label)=>[label,file+'.html#'+fragment];
 const departments={
  administracion:{name:'Administración',en:'Administration',groups:[
   [admin('calendario','Calendario de eventos'),admin('event-list','Eventos'),admin('preparacion-eventos','Preparación de eventos')],
   [admin('commercial-workflow','Presupuestos y eventos'),admin('fe-quote-followups','Estado de presupuestos'),admin('accepted-quote-form','Importe aceptado')],
   [admin('create-contract','Contratos'),admin('publish-contract','Publicación privada'),admin('upload-document','Documentos PDF privados'),admin('confirm-booking','Confirmación de reserva')],
   [admin('facturacion','Facturación'),admin('create-payment','Cobros'),['Balances económicos','balances.html']],
   [admin('economic-integration','Integración económica'),admin('accounts-events','Eventos de cuentas'),admin('accounts-history','Histórico de cuentas'),admin('generated-contract-intake','Contratos generados')],
   [admin('users-list','Usuarios y funciones'),admin('staff-invite-form','Invitar al equipo'),admin('invite-client','Invitar cliente')],
   [admin('lead-list','Solicitudes'),['Solicitudes y coordinación','staff.html'],admin('test-enquiry','Nueva solicitud de prueba')],
   [admin('pruebas-de-lanzamiento','Pruebas de lanzamiento'),['Formulario público de prueba','index.html?view=public']]
  ]},
  marketing:{name:'Marketing',en:'Marketing',groups:[
   [section('marketing','prospeccion','Prospección'),['Directorio de bodas','directorio-espana.html']],
   [['Espacios prioritarios','marketing-venues.html']],
   [section('marketing','sectores','Sectores'),['Eventos corporativos','directorio-corporativos.html'],['Moda y marcas','directorio-marcas.html']],
   [section('marketing','campanas','Campañas'),section('marketing','email-marketing','Email marketing')],
   [section('marketing','plan-marketing','Plan y tareas')],
   [['Wedding planners','marketing-planners.html']],
   [['Hostelería premium','directorio-hosteleria-espana.html']]
  ]},
  comercial:{name:'Comercial',en:'Commercial',groups:[
   ['inicio','Inicio · Calendario'],['fechas','Fechas cerradas'],['presupuesto','Nuevo presupuesto'],['contrato','Nuevo contrato'],
   ['enviados','Presupuestos enviados'],['clientes','Nuestros clientes'],['bodas','Bodas.net'],['otras','Otras funciones']
  ].map(([key,label])=>[section('staff',key,label)])},
  rrhh:{name:'RR. HH.',en:'Human Resources',groups:[
   ['guitarristas','Guitarristas'],['cantaores','Cantaores/as'],['bailaoras','Bailaoras'],['percusionistas','Percusionistas'],
   ['instrumentistas','Instrumentistas'],['alta','Alta de artista'],['seleccion','Selección para eventos'],['listado','Listado de artistas']
  ].map(([key,label])=>[section('rrhh',key,label)])}
 };
 let observer;
 function draw(host,role,lang){
  if(observer)observer.disconnect();
  const allowed=Object.keys(departments).filter(key=>role==='admin'||(role==='sales'&&key!=='administracion'));
  if(!allowed.length)return;
  const key=location.hash.match(/^#gestion\/([a-z]+)$/)?.[1],dept=allowed.includes(key)?departments[key]:null;
  const en=lang==='en',name=d=>en?d.en:d.name,home=en?'Management':'Gestión';
  document.title=(dept?name(dept):home)+' | Flamenco Events';
  const groups=dept?dept.groups:allowed.map(id=>[[name(departments[id]),'#gestion/'+id]]);
  if(dept){
   const back=document.createElement('a');back.href='#gestion';back.className='map-back';back.textContent=en?'← Back to management':'← Volver a Gestión';host.append(back);
  }
  const map=document.createElement('nav');map.className='management-map '+(dept?'department-map':'home-map');map.setAttribute('aria-label',dept?name(dept):home);host.append(map);
  const svg=document.createElementNS('http://www.w3.org/2000/svg','svg');svg.setAttribute('aria-hidden','true');map.append(svg);
  const hub=document.createElement('h1');hub.className='map-hub';hub.textContent=dept?name(dept):home;hub.tabIndex=-1;map.append(hub);
  const slots=dept?[1,2,3,4,5,6,7,8]:groups.length===4?[1,3,5,7]:[1,4,6];
  const nodes=groups.map((links,i)=>{
   const node=document.createElement('div');node.className='map-node slot-'+slots[i];map.append(node);
   for(const [label,url] of links){const a=document.createElement('a');a.href=url.startsWith('#')?url:'./'+url;a.textContent=label;node.append(a);}
   const edge=document.createElementNS(svg.namespaceURI,'g');
   const line=document.createElementNS(svg.namespaceURI,'path');
   line.setAttribute('class','map-branch');
   const tip=document.createElementNS(svg.namespaceURI,'path');
   tip.setAttribute('class','map-arrow');
   edge.append(line,tip);
   svg.append(edge);
   node.addEventListener('pointerenter',event=>{
    if(event.pointerType!=='touch')edge.classList.add('pointed');
   });
   node.addEventListener('pointerleave',()=>edge.classList.remove('pointed'));
   node.addEventListener('focusin',()=>edge.classList.add('focused'));
   node.addEventListener('focusout',event=>{
    if(!node.contains(event.relatedTarget))edge.classList.remove('focused');
   });
   return {node,line,tip};
  });
  function connect(){
   const bounds=map.getBoundingClientRect();
   const center=hub.getBoundingClientRect();
   const x=center.left+center.width/2-bounds.left;
   const y=center.top+center.height/2-bounds.top;
   for(const {node,line,tip} of nodes){
    const rect=node.getBoundingClientRect();
    const dx=rect.left+rect.width/2-bounds.left-x;
    const dy=rect.top+rect.height/2-bounds.top-y;
    const distance=Math.hypot(dx,dy);
    if(!distance)continue;
    // Stop at the label's box so a branch never runs under its text.
    const inset=Math.min(rect.width/(2*Math.abs(dx)),rect.height/(2*Math.abs(dy)));
    const end=Math.max(0,1-inset);
    const start=Math.min(end,(center.width/2+3)/distance);
    const xx=x+dx*start, yy=y+dy*start, ex=x+dx*end, ey=y+dy*end;
    const bend=Math.min(9,Math.max(1,(end-start)*distance/14));
    const bx=(xx+ex)/2-dy/distance*bend, by=(yy+ey)/2+dx/distance*bend;
    line.setAttribute('d',`M${xx},${yy} Q${bx},${by} ${ex},${ey}`);
    const len=Math.hypot(ex-bx,ey-by)||1, ux=(ex-bx)/len, uy=(ey-by)/len;
    const l=Math.min(8,(end-start)*distance/2), w=l*.53;
    tip.setAttribute('d',`M${ex-ux*l-uy*w},${ey-uy*l+ux*w} L${ex},${ey} L${ex-ux*l+uy*w},${ey-uy*l-ux*w}`);
   }
  }
  observer=new ResizeObserver(connect);
  for(const element of [map,hub,...nodes.map(item=>item.node)])observer.observe(element);
  connect();
 }
 root.FEManagementMap={draw};
})(window);
