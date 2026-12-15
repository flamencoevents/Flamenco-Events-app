/* Panel comercial organizado. Funciones existentes siguen intactas en sección auxiliar.
 * No impersonar clientes ni afirmar envíos WhatsApp desde una web sin puente autorizado.
 */
(function(root){
'use strict';
const safe=x=>String(x??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const el=id=>document.getElementById(id);
const monthNames=['Enero','Febrero','Marzo','Abril','Mayo','Junio','Julio','Agosto','Septiembre','Octubre','Noviembre','Diciembre'];
const docUrl=x=>{try{const u=new URL(x);return u.protocol==='https:'&&['docs.google.com','drive.google.com','www.canva.com'].includes(u.hostname)?u.href:null}catch{return null}};
const docLink=(url,label)=>docUrl(url)?'<a href="'+safe(docUrl(url))+'" target="_blank" rel="noopener noreferrer">'+safe(label)+'</a>':'';
let accountSources=new Map(),lookupEpoch=0;
let database=null,actor=null,role=null,active='inicio',calMonth=new Date().getMonth(),calYear=new Date().getFullYear(),yearClosed=calYear,closed=[],quotes=[],clientEvents=[],requests=[],selectedClient=null,portalTasks=[],portalPayments=[],portalContracts=[],portalChanges=[],portalMessages=[],portalDocuments=[],attachments=[],artistRoster=[],artistAssignments=[],verifiedArtistFees=[],quoteTerms=[],reviewContacts=[];
function init(db){database=db;const nav=el('fe-commercial-main-nav'),host=el('fe-commercial-dashboard');if(!db||!nav||!host)return;
nav.innerHTML='<button data-fe-section="inicio">Inicio · Calendario</button><button data-fe-section="fechas">Fechas cerradas</button><button data-fe-section="presupuesto">Nuevo presupuesto</button><button data-fe-section="contrato">Nuevo contrato</button><button data-fe-section="enviados">Presupuestos enviados</button><button data-fe-section="clientes">Nuestros clientes</button><button data-fe-section="bodas">Bodas.net</button><button data-fe-section="otras">Otras funciones</button>';
nav.addEventListener('click',e=>{const b=e.target.closest('[data-fe-section]');if(b)show(b.dataset.feSection)});
host.addEventListener('click',e=>{const prev=e.target.closest('[data-fe-month]');if(prev){const delta=Number(prev.dataset.feMonth),d=new Date(calYear,calMonth+delta,1);calYear=d.getFullYear();calMonth=d.getMonth();render();return}const target=e.target.closest('[data-fe-client]');if(target){selectedClient=target.dataset.feClient;render();return}const go=e.target.closest('[data-fe-edit-portal]');if(go){selectedClient=go.dataset.feEditPortal;render();return}const copy=e.target.closest('[data-fe-copy]');if(copy){const request=requests.find(x=>x.id===copy.dataset.feCopy);if(request){const message=formatRequest(request);if(navigator.clipboard&&navigator.clipboard.writeText){navigator.clipboard.writeText(message).then(()=>{el('fe-action-note').textContent='Texto copiado. Selecciona el grupo en WhatsApp, pega el mensaje y envíalo.'}).catch(()=>{el('fe-action-note').textContent='No se pudo copiar: selecciona el texto desde la ficha.'})}else el('fe-action-note').textContent=message}return}});
host.addEventListener('click',async e=>{
const button=e.target.closest('[data-fe-open-file]');if(!button)return;
const file=attachments.find(x=>x.id===button.dataset.feOpenFile);if(!file||!database)return;
button.disabled=true;
try{const signed=await database.storage.from('commercial-event-attachments').createSignedUrl(file.storage_path,60);
if(signed.error)throw signed.error;
const link=document.createElement('a');link.href=signed.data.signedUrl;link.target='_blank';link.rel='noopener noreferrer';document.body.append(link);link.click();link.remove()
}catch(error){const output=button.closest('details')?.querySelector('.fe-upload-feedback');if(output)output.textContent='Error al abrir: '+(error.message||'Error de conexión')}
finally{button.disabled=false}
});
host.addEventListener('change',e=>{if(e.target.id==='fe-year-closed'){yearClosed=Number(e.target.value);render()}});
host.addEventListener('submit',prepareReviewRequest);
host.addEventListener('change',editQuoteDecision);
host.addEventListener('submit',editQuoteDecision);
host.addEventListener('submit',prepareExistingQuotePdf);
host.addEventListener('click',directQuoteAction);
host.addEventListener('submit',onSubmit);
show('inicio');
}
function visible(mark){for(const b of el('fe-commercial-main-nav').querySelectorAll('button'))b.setAttribute('aria-current',b.dataset.feSection===mark?'page':'false')}
function show(section){active=section;visible(section);el('fe-commercial-dashboard').hidden=false;el('fe-old-extras').hidden=section!=='otras';render()}
function validClosed(row){return row.event_date&&/^20\d{2}-\d{2}-\d{2}$/.test(row.event_date)}
function allClosedInYear(yr){return closed.filter(x=>Number(x.year)===yr&&validClosed(x)).sort((a,b)=>String(a.event_date).localeCompare(String(b.event_date)))}
function dateHuman(s){if(!s)return 'Sin fecha';const p=s.split('-');return p.length===3?p[2]+'/'+p[1]+'/'+p[0]:s}
function renderCalendar(){
 const first=new Date(calYear,calMonth,1),week=(first.getDay()+6)%7,last=new Date(calYear,calMonth+1,0).getDate();
 let html='<div class="fe-home-head"><div><h2>Calendario de eventos</h2><p class="fe-muted">Mes actual al acceder. Días azules: eventos anotados en el libro de cuentas; no se deduce por sí sola la formalización de cada reserva.</p></div><div class="fe-cal-controls"><button type="button" data-fe-month="-1">‹ Mes anterior</button><strong>'+monthNames[calMonth]+' '+calYear+'</strong><button type="button" data-fe-month="1">Mes siguiente ›</button></div></div>';
 html+='<div class="fe-month-calendar">'+['L','M','X','J','V','S','D'].map(d=>'<span class="fe-day-label">'+d+'</span>').join('');
 for(let i=0;i<week;i++)html+='<div></div>';
 const now=new Date();
 const byDay=new Map();
 for(const event of closed){if(!validClosed(event))continue;const from=event.event_date,to=event.account_values?.calendar_end_date||from;
  for(let day=1;day<=last;day++){const d=calYear+'-'+String(calMonth+1).padStart(2,'0')+'-'+String(day).padStart(2,'0');if(d<from||d>to)continue;if(!byDay.has(day))byDay.set(day,[]);byDay.get(day).push(event)}
 }
 for(let d=1;d<=last;d++){const list=byDay.get(d)||[],today=now.getFullYear()===calYear&&now.getMonth()===calMonth&&now.getDate()===d;html+='<div class="fe-day '+(list.length?'has-event ':'')+(today?'today':'')+'"><span class="fe-day-number">'+d+'</span>'+list.map(x=>'<small title="'+safe(x.venue||'')+'">'+safe(x.venue||'Sin lugar')+' · '+safe(x.client_label||'Cliente no indicado')+'</small>').join('')+'</div>'}
 html+='</div><p class="fe-muted">'+[...new Set([...byDay.values()].flat().map(x=>x.year+'-'+x.source_row))].length+' registros de eventos este mes · Fuente: Cuentas Flamenco Events 2026–2027.</p>';
 return html;
}
const uploadKinds={justificante_transferencia:'Justificante de transferencia',otros_documentos:'Otros documentos'};
function getAttachments(ref){return attachments.filter(a=>ref.eventId?a.event_id===ref.eventId:Number(a.catalog_year)===Number(ref.year)&&Number(a.catalog_source_row)===Number(ref.sourceRow))}
function attachmentsMarkup(ref){
const related=getAttachments(ref),data=ref.eventId?'data-fe-upload-event="'+safe(ref.eventId)+'"':'data-fe-upload-ledger="'+safe(ref.year)+'-'+safe(ref.sourceRow)+'"';
return '<details class="fe-card fe-attachment-panel"><summary><b>Adjuntar documentos</b> · '+related.length+' archivo(s)</summary><p class="fe-muted">Archivo privado para el equipo Comercial. No visible automáticamente para el cliente.</p>'+
'<form '+data+'><label>Tipo de documento<select name="kind" required><option value="justificante_transferencia">Justificante de transferencia</option><option value="otros_documentos">Otros documentos</option></select></label>'+
'<label>Adjuntar archivo del dispositivo<input name="file" type="file" accept=".pdf,.jpg,.jpeg,.png,.webp,application/pdf,image/jpeg,image/png,image/webp" required></label>'+
'<p class="fe-muted">PDF, JPG, PNG o WebP. Máximo 10 MB.</p><button type="submit">Guardar documento</button><p role="status" class="fe-upload-feedback"></p></form>'+
'<div class="fe-uploaded-list">'+(related.length?related.map(a=>'<p><b>'+safe(uploadKinds[a.kind]||a.kind)+'</b> · '+safe(a.original_filename)+' · '+new Date(a.created_at).toLocaleDateString('es-ES')+' <button type="button" class="fe-alt" data-fe-open-file="'+safe(a.id)+'">Abrir archivo</button></p>').join(''):'<p class="fe-muted">No hay archivos adjuntos.</p>')+'</div></details>'
}
function signedForRef(ref){return !!ref.eventId&&portalContracts.some(c=>c.event_id===ref.eventId&&!!c.signed_at)}
function artistWhatsapp(artist,ref){
 const phone=String(artist?.phone_whatsapp||'').replace(/[\s().-]/g,'');
 if(!/^\+[1-9]\d{7,14}$/.test(phone))return null;
 const ev=ref.eventId?clientEvents.find(e=>e.id===ref.eventId):closed.find(e=>Number(e.year)===Number(ref.year)&&Number(e.source_row)===Number(ref.sourceRow));
 if(!ev)return null;
 const content=['Hola '+artist.display_name+', te escribimos de Flamenco Events.',
 'Tenemos previsto contar contigo para el siguiente evento:',
 'Fecha: '+dateHuman(ev.event_date),
 'Lugar: '+(ev.venue||'Por confirmar'),
 'Formación: '+(ev.performance||ev.title||'Por confirmar'),
 'Horario: '+(ev.schedule||ev.schedule_notes||'Por confirmar'),
 '¿Nos confirmas tu disponibilidad?',
 'Muchas gracias.'].join('\n');
 return 'https://wa.me/'+phone.slice(1)+'?text='+encodeURIComponent(content);
}
function artistAssignmentsMarkup(ref,quoteNumber){
 const relevant=artistAssignments.filter(a=>ref.eventId?a.event_id===ref.eventId:Number(a.catalog_year)===Number(ref.year)&&Number(a.catalog_source_row)===Number(ref.sourceRow));
 const ev=ref.eventId?clientEvents.find(x=>x.id===ref.eventId):closed.find(x=>Number(x.year)===Number(ref.year)&&Number(x.source_row)===Number(ref.sourceRow));
 const isSuite=/suite\s*flamenca/i.test([ev?.performance,ev?.title,ev?.account_values?.ARTISTAS].join(' '));
 const proposed=['Nacho Marroco','Azahara Molero',...(isSuite?['Maribel González']:[])];
 const signed=signedForRef(ref);
 const attr=ref.eventId?'data-fe-assign-event="'+safe(ref.eventId)+'"':'data-fe-assign-ledger="'+safe(ref.year)+'-'+safe(ref.sourceRow)+'"';
 const options=artistRoster.filter(a=>a.active).map(a=>'<option value="'+safe(a.id)+'">'+safe(a.display_name)+' · '+safe(a.category||a.specialty||'Sin especialidad')+'</option>').join('');
 const list=relevant.length?relevant.map(a=>{const artist=artistRoster.find(x=>x.id===a.artist_id),fee=verifiedArtistFees.find(c=>c.artist_id===a.artist_id&&c.quote_number===a.quote_number),wa=artistWhatsapp(artist,ref);
 return '<div class="fe-card"><b>'+safe(artist?.display_name||'Artista')+'</b> · '+safe(a.role_in_event||artist?.specialty||'Función pendiente')+
 '<p class="fe-muted">'+(fee?Number(fee.fee_eur).toLocaleString('es-ES',{style:'currency',currency:'EUR'})+' · coste según presupuesto '+safe(a.quote_number):'Caché pendiente de desglose verificable')+'</p>'+
 (wa?'<a href="'+safe(wa)+'" target="_blank" rel="noopener noreferrer">Preparar WhatsApp al artista</a><p class="fe-muted">Revisar destinatario y pulsar Enviar en WhatsApp.</p>':'<p class="fe-muted">Añade un WhatsApp con prefijo internacional en su ficha de RR. HH. para preparar el aviso.</p>')+'</div>'}).join(''):'<p class="fe-muted">Todavía no hay artistas asignados.</p>';
 const proposals='<p><b>Propuesta habitual según formación:</b> '+proposed.map(safe).join(' · ')+(isSuite?' (incluye bailaora principal)':'')+'</p><p class="fe-muted">Son sugerencias, no asignaciones confirmadas. Se revisará la composición exacta, especialmente en formaciones instrumentales sin cante.</p>';
 return '<details class="fe-card fe-artist-panel"><summary><b>Artistas del evento</b> · '+relevant.length+' asignado(s)</summary>'+
 proposals+list+
 (signed?'<form '+attr+'><label>Seleccionar artista<select name="artist_id" required><option value="">Selecciona artista…</option>'+options+'</select></label>'+
 '<label>Función en el evento<input name="role_in_event" maxlength="160" placeholder="Guitarra, cante, baile, percusión…"></label>'+
 '<p class="fe-muted">Contrato firmado verificado. El caché individual se mostrará solo si está respaldado por una partida económica de este presupuesto: '+safe(quoteNumber||'sin referencia')+'.</p><button type="submit">Asignar artista</button><p class="fe-artist-feedback" role="status"></p></form>':
 '<p class="fe-status"><b>Asignación bloqueada.</b> Se habilita cuando el contrato figure firmado y se vincule a este evento en el portal. En los eventos históricos hay que comprobar y vincular la firma; la presencia en Cuentas no basta.</p>')+
 '<p><a href="./rrhh.html">Abrir catálogo y fichas de RR. HH.</a></p></details>';
}
const sourceSheetIds={2026:324490406,2027:1417413252};
function accountsSourceUrl(year,source){
 try{
  if(!Object.hasOwn(sourceSheetIds,year))return null;
  const u=new URL(source);
  const file=u.pathname.match(/^\/spreadsheets\/d\/([\w-]+)(?:\/|$)/)?.[1];
  if(u.origin!=='https://docs.google.com'||u.username||u.password||!file)return null;
  return u.origin+'/spreadsheets/d/'+file+'/edit#gid='+sourceSheetIds[year];
 }catch{return null}
}
function clearAccountLinks(){lookupEpoch++;accountSources.clear();el('fe-accounts-source-year')?.remove();}
function renderClosed(){const book=accountSources.get(yearClosed);let options=[2026,2027].map(y=>'<option value="'+y+'"'+(yearClosed===y?' selected':'')+'>'+y+'</option>').join('');
let html='<h2>Fechas cerradas</h2><p class="fe-muted">Listado del libro de eventos con acceso a los documentos disponibles. La importación del libro no acredita por sí sola firma o cobro.</p><div class="fe-toolbar"><label>Año <select id="fe-year-closed">'+options+'</select></label><span class="fe-badge">'+allClosedInYear(yearClosed).length+' registros</span>'+(book?'<span id="fe-accounts-source-year">'+docLink(book,'Abrir Cuentas Flamenco Events '+yearClosed)+'</span>':'')+'</div><div class="fe-list">';
const arr=allClosedInYear(yearClosed);for(const x of arr){const links=[docLink(x.quotation_url,'Presupuesto'),docLink(x.contract_url,'Contrato'),docLink(x.source_link,'Libro original')].filter(Boolean).join(' · ');html+='<article class="fe-card"><h3>'+safe(x.venue||'Lugar sin identificar')+'</h3><p><b>'+dateHuman(x.event_date)+'</b> · '+safe(x.client_label||'Cliente sin indicar')+'</p><p class="fe-muted">N.º '+safe(x.quote_number||'—')+' · '+safe(x.schedule||'Sin horario')+'</p>'+(links?'<p>'+links+'</p>':'<p class="fe-muted">Sin enlaces de documentos en el catálogo actual</p>')+reviewMarkup(x,{},true)+attachmentsMarkup({year:x.year,sourceRow:x.source_row})+artistAssignmentsMarkup({year:x.year,sourceRow:x.source_row},x.quote_number)+(root.FEBilling?.panel()||'')+'</article>'}return html+(arr.length?'':'<p>No hay eventos importados para este año.</p>')+'</div>'}
function formatRequest(r){
 const date=r.event_date?dateHuman(r.event_date):'Por confirmar',service=String(r.event_description||'').trim(),notes=String(r.request_notes||'').trim();
 if(r.kind==='presupuesto')return [
 '/presupuesto',
 'Número de servicios: '+(notes.match(/^Número de servicios:\s*(\d+)/mi)?.[1]||'1'),
 'Cliente: '+r.client_name,
 'Lugar: '+r.venue,
 'Fecha: '+date,
 service.match(/^Servicio\s+1\s*:/im)?service:'Servicio 1: '+service,
 notes.replace(/^Número de servicios:.*(?:\r?\n|$)/mi,'').trim(),
 'Referencia solicitud web: '+r.id,
 'Revisar datos pendientes y confirmar en el grupo únicamente cuando esté completo.'
 ].filter(Boolean).join('\n');
 return ['SOLICITUD DE CONTRATO · Flamenco Events','Cliente: '+r.client_name,'Lugar: '+r.venue,'Fecha: '+date,'Servicio: '+service,notes,'Referencia solicitud web: '+r.id,'Revisar presupuesto aceptado y condiciones antes de emitir contrato.'].filter(Boolean).join('\n');
}
function shareWhatsappUrl(r){return 'https://wa.me/?text='+encodeURIComponent(formatRequest(r))}
async function directQuoteAction(event){
 const button=event.target.closest('[data-direct-quote]');
 if(!button||button.disabled||!actor||!['admin','sales'].includes(role))return;
 const card=button.closest('article'),out=card.querySelector('[role=status]'),epoch=lookupEpoch;
 const current=()=>epoch===lookupEpoch&&card.isConnected;
 button.disabled=true;
 try{
  const body={operation:button.dataset.ticket?'commercial_create':'commercial_preview',document_id:button.dataset.directQuote,ticket:button.dataset.ticket};
  const result=await database.functions.invoke('quote-bridge',{body});
  if(result.error)throw result.error;
  if(!current())return;
  const data=result.data;
  if(data.state==='preview'){
   out.textContent=[data.client,data.date,data.venue,data.service,data.description,data.terms,'Total: '+data.total+' EUR'].join(' · ');
   button.dataset.ticket=data.ticket;button.textContent='Confirmar y generar PDF';return;
  }
  if(data.state!=='registered')throw Error('Referencia sin confirmar');
  delete button.dataset.ticket;
  const pdf=await database.functions.invoke('quote-bridge',{body:{operation:'commercial_pdf',source_sheet:'FE_Cola',source_key:data.source_key,quote_number:data.quote_number,version:data.version}});
  if(pdf.error)throw pdf.error;
  if(!current())return;
  if(pdf.data?.source_key!==data.source_key)throw Error('Revisión distinta de la registrada');
  button.textContent='Comprobar PDF';
  out.textContent='Presupuesto '+data.source_key+' registrado. ';
  if(pdf.data.state==='pending'){out.append('Canva está preparando el PDF.');return;}
  if(pdf.data.state!=='ready'||typeof pdf.data.file_id!=='string'||!/^[A-Za-z0-9_-]{1,160}$/.test(pdf.data.file_id))throw Error('Referencia de descarga no válida');
  const a=document.createElement('a');a.textContent='Descargar PDF';a.href='https://drive.google.com/uc?export=download&id='+pdf.data.file_id;a.target='_blank';a.rel='noopener noreferrer';out.append(a);
  const synced=await database.from('fe_quote_followups').select(followupColumns).eq('source_key',data.source_key).maybeSingle();
  if(current()&&synced.data)quotes=[synced.data,...quotes.filter(q=>q.source_key!==data.source_key)];
 }catch(error){
  if(current()){delete button.dataset.ticket;button.textContent='Revisar solicitud';let message=error.message;
   try{message=(await error.context.json()).error||message;}catch{}
   if(current())out.textContent=message||'No se ha podido comprobar la operación.';}
 }finally{button.disabled=false;}
}
const followupColumns='source_key,quote_number,revision,client_label,venue,event_date,commercial_status,sent_at,expires_at,reminder_status,pdf_url,is_test,commercial_quote_decisions(decision,version,client_name,client_document,client_address,snapshot)';
function directQuoteCard(r){
 return '<article class="fe-card"><h3>'+safe(r.client_name)+'</h3><p>'+safe(r.venue)+' · '+dateHuman(r.event_date)+'</p><button type="button" data-direct-quote="'+safe(r.id)+'">Revisar presupuesto</button><p role="status"></p></article>';
}
function pdfForm(){
 return '<form data-existing-pdf class="fe-card"><h3>PDF de un presupuesto registrado</h3><label>Número de presupuesto<input name="quote_number" required maxlength="11"></label><label>Revisión<input name="version" type="number" min="1" max="99" required></label><button>Preparar PDF</button><p role="status"></p></form>';
}
async function prepareExistingQuotePdf(event){
 const form=event.target.closest('[data-existing-pdf]');
 if(!form)return;
 event.preventDefault();
 if(!actor||!['admin','sales'].includes(role))return;
 const number=form.elements.quote_number.value.trim(),version=Number(form.elements.version.value);
 const sourceKey=number+'-v'+version,button=form.querySelector('button'),output=form.querySelector('[role=status]');
 const epoch=lookupEpoch;
 button.disabled=true;
 output.textContent='Comprobando la revisión…';
 try{
  const response=await database.functions.invoke('quote-bridge',{body:{operation:'commercial_pdf',source_sheet:'FE_Cola',quote_number:number,version,source_key:sourceKey}});
  if(epoch!==lookupEpoch||!form.isConnected)return;
  if(response.error)throw response.error;
  const result=response.data;
  if(result?.source_key!==sourceKey)throw Error('La respuesta corresponde a otra revisión.');
  if(result.state==='pending'){
   output.textContent='Canva está preparando esta revisión. Vuelve a pulsar Preparar PDF para consultar el resultado.';
   return;
  }
  if(result.state!=='ready'||typeof result.file_id!=='string'||!/^[A-Za-z0-9_-]{1,160}$/.test(result.file_id))throw Error('Referencia de archivo no válida.');
  const link=document.createElement('a');
  link.href='https://drive.google.com/uc?export=download&id='+encodeURIComponent(result.file_id);
  link.textContent='Descargar PDF '+sourceKey;
  link.target='_blank';link.rel='noopener noreferrer';
  output.replaceChildren(link);
 }catch(error){output.textContent='No se pudo preparar la revisión. '+(error.message||'Comprueba la conexión.');}
 finally{button.disabled=false;}
}

function prepareQuoteServices(host){
 const box=host.querySelector('[data-fe-products]');
 if(!box||!actor||!['admin','sales'].includes(role))return;
 const form=box.closest('form'),submit=form.querySelector('button[value="direct"]');
 const primary=form.elements.service_code_primary,secondary=form.elements.service_code_secondary;
 const note=box.querySelector('[data-fe-price-reference]'),selects=[primary,secondary];
 const families={'1':'Música instrumental flamenca','2':'Son del Alma','3':'Suite Flamenca','4':'Sonorización y DJ'};
 const currentActor=actor.id;
 const stillOpen=()=>box.isConnected&&actor?.id===currentActor;
 const setOptions=(select,data,index)=>{
  select.replaceChildren(new Option(index?'Sin segundo servicio':'Selecciona un servicio',''));
  for(const [key,family] of Object.entries(families)){
   const items=data.filter(x=>x.code.startsWith(key+'.'));
   if(!items.length)continue;
   const group=document.createElement('optgroup');group.label=family;
   for(const p of items)group.append(new Option(p.label,p.code));
   select.append(group);
  }
  select.disabled=false;
 };
 database.functions.invoke('quote-bridge',{body:{operation:'commercial_services'}}).then(({data,error})=>{
  if(!stillOpen())return;
  if(error||!Array.isArray(data?.services)||!data.services.length)throw Error('Catálogo no disponible');
  const services=data.services;
  selects.forEach((select,index)=>setOptions(select,services,index));
  const price=new Intl.NumberFormat('es-ES',{style:'currency',currency:'EUR'});
  const summarize=()=>{
   const selected=selects.map(x=>services.find(p=>p.code===x.value)).filter(Boolean);
   note.textContent=selected.length?selected.map(p=>p.label+' · '+p.formation+' · '+price.format(p.base_eur)).join(' | ')+' · Referencia comercial por servicio, sin desplazamiento, extras ni impuestos.':'Elige uno o dos servicios para ver su referencia comercial.';
  };
  selects.forEach(select=>select.addEventListener('change',summarize));summarize();submit.disabled=false;
 }).catch(()=>{
  if(!stillOpen())return;
  primary.replaceChildren(new Option('Catálogo no disponible',''));
  note.textContent='No se pudo consultar el catálogo. Vuelve a abrir Nuevo presupuesto para reintentar.';
 });
}
function renderRequest(kind){const quote=kind==='presupuesto';const instructions=quote
?'<b>Prepara el presupuesto desde el panel.</b> Completa los datos, guarda y revisa el cálculo antes de generar el PDF. No necesitas abrir WhatsApp para crear el presupuesto.'
:'<b>Continúa la solicitud en WhatsApp.</b> Guarda aquí los datos y abre WhatsApp desde la ficha. Selecciona el grupo «PRESUPUESTOS SOLICITADOS AUTOM.» y envía el mensaje. La solicitud de contrato requiere revisión comercial y no genera automáticamente el PDF.';
return '<h2>Nuevo '+(quote?'presupuesto':'contrato')+'</h2><div class="fe-status">'+instructions+'</div><form class="fe-card" data-fe-request="'+kind+'"><label>Cliente<input name="client_name" required maxlength="160" placeholder="Nombre o empresa"></label><label>Lugar<input name="venue" required maxlength="200" placeholder="Establecimiento o localidad"></label><label>Fecha del evento<input type="date" name="event_date"></label>'+(quote?'<div data-fe-products><label>Servicio del catálogo<select name="service_code_primary" required disabled><option value="">Cargando servicios…</option></select></label><label>Segundo servicio (opcional)<select name="service_code_secondary" disabled><option value="">Sin segundo servicio</option></select></label><p class="fe-muted" data-fe-price-reference role="status"></p></div><label>Artistas, pases y duración<textarea name="event_description" required maxlength="5000" placeholder="Indica la formación exacta, los pases, la duración y cualquier extra."></textarea></label><div class="fe-fields">':'<label>Servicio, artistas, pases y duración<textarea name="event_description" required maxlength="5000" placeholder="Formación exacta; si son varios servicios, importes separados o total único."></textarea></label><div class="fe-fields"><label>Número de servicios<input name="service_count" type="number" min="1" max="12" value="1" required></label>')+'<label>Presentación de precios<select name="pricing_style"><option>Un único total</option><option>Separados por servicio</option><option>Por determinar</option></select></label><label>Tipo de cliente<select name="client_type"><option>Particular</option><option>Empresa</option></select></label><label>Comisión wedding<select name="commission"><option>No</option><option>Sí · 10%</option></select></label><label>Sonido e iluminación<select name="sound"><option>Por determinar</option><option>Sí</option><option>No</option></select></label><label>Tarima<select name="stage"><option>No</option><option>Sí</option><option>Por determinar</option></select></label><label>Transporte<select name="transport"><option>Coche</option><option>Avión</option><option>Por determinar</option></select></label><label>Importe acordado o referencia<input name="price" placeholder="Por calcular"></label><label>Número de presupuesto anterior (contratos)<input name="quote_number" placeholder="Si ya existe"></label></div><label>Desplazamientos, noches, dietas, extras, IVA / IRPF y condiciones<textarea name="request_notes" maxlength="3000" placeholder="Km, coches, gasolina, avión, hotel, dietas, peajes, comisión, detalles de factura..."></textarea></label>'+(quote?'<button type="submit" value="direct" disabled>Guardar y pasar a revisión</button>':'<button type="submit" value="whatsapp">Guardar y preparar WhatsApp</button>')+'</form><h3>Solicitudes registradas</h3><p id="fe-action-note" role="status"></p><div class="fe-list">'+requests.filter(x=>x.kind===kind).map(r=>r.direct_pdf?directQuoteCard(r):'<article class="fe-card"><h3>'+safe(r.client_name)+'</h3><p>'+safe(r.venue)+' · '+dateHuman(r.event_date)+'</p><span class="fe-badge">'+safe(r.status)+'</span><p class="fe-muted">Registrada: '+new Date(r.created_at).toLocaleDateString('es-ES')+'</p><div class="fe-details"><a href="'+safe(shareWhatsappUrl(r))+'" target="_blank" rel="noopener noreferrer">Abrir WhatsApp con la solicitud</a><button type="button" class="fe-alt" data-fe-copy="'+safe(r.id)+'">Copiar texto</button></div><p class="fe-muted">Selecciona el grupo y pulsa Enviar. El enlace no confirma la entrega. '+(kind==='contrato'?'La solicitud de contrato no genera automáticamente el PDF.':'El bot te pedirá confirmar el presupuesto antes de generar Canva.')+'</p></article>').join('')+'</div>'}
function quoteDraft(key, decision){
 const snapshot=decision.snapshot,menu=snapshot.staff_menu;
 const staffText=menu&&Number.isSafeInteger(menu.artists)&&Number.isSafeInteger(menu.technicians)
  ?(menu.technicians>0?'Recuento de la plantilla para el menú: '+(menu.artists+menu.technicians)+'. Formación confirmada: '+menu.artists+' artista(s) y '+menu.technicians+' técnico(s). Revisar la inclusión del personal técnico antes de emitir.':'Menú de personal: '+menu.artists+' artista(s) en la revisión confirmada.')
  :'Menú de personal: número de artistas pendiente de verificación en la formación confirmada.';
 const fields=[['Fecha',snapshot.event_date],['Lugar',snapshot.venue],['Modalidad',snapshot.billing_mode],['Servicio',snapshot.service],['Descripción',snapshot.description],['Condiciones',snapshot.conditions],
   ['Total EUR',snapshot.total_payable_eur],['Señal EUR',snapshot.deposit_payable_eur],
   ['Detalle fiscal',snapshot.tax_details && JSON.stringify(snapshot.tax_details)]];
 return '<form data-quote-draft="'+safe(key)+'"><h4>Borrador de contrato · '+safe(snapshot.quote_number)+' v'+safe(snapshot.revision)+'</h4>'+
   fields.map(([label,value])=>'<p>'+label+': '+safe(value??'Pendiente de verificar')+'</p>').join('')+
   '<p>Cláusulas pendientes de aprobación. Sin firma ni reserva.</p><label>Nombre o razón social del cliente<input name="client_name" maxlength="160" required value="'+safe(decision.client_name)+'"></label><label>Documento del cliente<input name="client_document" maxlength="300" value="'+safe(decision.client_document)+'"></label><label>Dirección completa<textarea name="client_address" maxlength="300">'+safe(decision.client_address)+'</textarea></label><p>'+safe(staffText)+'</p>'+(snapshot.tax_details?.payment_method==='efectivo100'?'<p>Modalidad efectivo100: plantilla pendiente de aprobación.</p>':'')+'<button>Guardar borrador</button></form>';
}
function renderSent(){
 const rows=quotes.filter(q=>(!q.is_test||q.reminder_status==='NO_PROGRAMADO') && (q.commercial_status==='ENVIADO'||q.commercial_quote_decisions));
 return '<h2>Presupuestos enviados</h2><div class="fe-list">'+rows.map(q=>{
   const d=q.commercial_quote_decisions;
   const options=['Enviado','Confirmado','Rechazado'].map(value=>'<option'+(d?.decision===value?' selected':'')+'>'+value+'</option>').join('');
   return '<article class="fe-card"><h3>'+safe(q.client_label)+'</h3><p>'+safe(q.venue)+' · '+dateHuman(q.event_date)+'</p><p>Presupuesto '+safe(q.quote_number)+' v'+safe(q.revision)+(q.is_test?' (PRUEBA)':'')+' · '+dateHuman(q.sent_at?.slice(0,10))+'</p>'+
     '<p>'+ (q.reminder_status==='NO_PROGRAMADO'?'PDF generado en Comercial':'Seguimiento de origen: '+safe(q.commercial_status))+' · '+safe(q.reminder_status==='NO_PROGRAMADO'?'Aviso no programado':q.reminder_status)+(q.expires_at?' · Vence '+dateHuman(q.expires_at.slice(0,10)):'')+'</p>'+docLink(q.pdf_url,'Consultar presupuesto')+
     '<label>Decisión comercial<select data-quote-decision="'+safe(q.source_key)+'"><option disabled'+(d?'':' selected')+'>Sin registrar</option>'+options+'</select></label>'+
     (d?.decision==='Confirmado'?quoteDraft(q.source_key,d):'')+'<p role="status" data-quote-feedback></p></article>';
 }).join('')+(rows.length?'':'<p>No constan presupuestos en seguimiento.</p>')+'</div>';
}
async function editQuoteDecision(event){
 const control=event.target.closest(event.type==='submit'?'form[data-quote-draft]':'select[data-quote-decision]');
 if(!control)return;
 event.preventDefault();
 const key=control.dataset.quoteDraft||control.dataset.quoteDecision;
 const quote=quotes.find(q=>q.source_key===key);
 if(!quote||!actor||!['sales','admin'].includes(role))return;
 const card=control.closest('article'), draft=event.type==='submit', previous=quote.commercial_quote_decisions;
 const select=card.querySelector('select'), button=card.querySelector('button');
 const status=card.querySelector('[data-quote-feedback]'), epoch=lookupEpoch;
 const decision=draft?'Confirmado':select.value;
 select.disabled=true;
 if(button)button.disabled=true;
 try{
   const result=await database.rpc('save_commercial_quote',{p_key:key,p_version:previous?.version??0,p_decision:decision,p_client:draft?control.elements.client_name.value:null,p_document:draft?control.elements.client_document.value:null,p_address:draft?control.elements.client_address.value:null}).single();
   if(result.error)throw result.error;
   if(epoch!==lookupEpoch)return;
   quote.commercial_quote_decisions=result.data;
   if(card.isConnected){
     render();
     const current=Array.from(el('fe-commercial-dashboard').querySelectorAll('[data-quote-decision]')).find(item=>item.dataset.quoteDecision===key);
     current?.closest('article').querySelector('[data-quote-feedback]').replaceChildren(document.createTextNode(draft?'Borrador guardado.':'Decisión guardada.'));
   }
 }catch(error){
   select.selectedIndex=previous?Array.from(select.options).findIndex(o=>o.value===previous.decision):0;
   status.textContent='No se pudo guardar. '+(error.message||'Comprueba la conexión.');
 }finally{
   select.disabled=false;
   if(button)button.disabled=false;
 }
}
const bodasReviewUrl='https://www.bodas.net/musica/flamenco-events--e122203/opiniones';
const googleReviewKey='fe-google-review-url';
function reviewMarkup(event,contact={},historical=false){
 const date=historical?(event.account_values?.calendar_end_date||event.event_date):event.event_date;
 const today=new Intl.DateTimeFormat('sv-SE',{timeZone:'Europe/Madrid'}).format(new Date());
 const completed=event.status==='completed';
 if(!completed&&(!date||date>=today||(!historical&&event.status!=='confirmed')))return '';
 let googleUrl='';
 try{googleUrl=root.localStorage.getItem(googleReviewKey)||''}catch{}
 return '<details class="fe-card"><summary><b>Solicitar reseñas después del evento</b></summary>'+
 '<form data-fe-review><div class="fe-fields">'+
 '<label>Nombre del cliente<input name="recipient" value="'+safe(contact.contact_name||event.client_label||'')+'" maxlength="160"></label>'+
 '<label>Idioma<select name="language"><option value="es">Español</option><option value="en">English</option></select></label>'+
 '<label>Correo del cliente<input type="email" name="email" value="'+safe(contact.contact_email||'')+'"></label>'+
 '<label>WhatsApp con prefijo internacional<input type="tel" name="phone" value="'+safe(contact.contact_phone||'')+'" placeholder="+34…"></label>'+
 '<label>Enlace directo de reseña de Google<input type="url" name="google" value="'+safe(googleUrl)+'" placeholder="https://g.page/r/…/review" required></label></div>'+
 '<p class="fe-muted">Se incluye también el enlace de Bodas.net. Revisa el destinatario y envía el mensaje desde la aplicación que se abra.</p>'+
 (completed?'':'<label><input type="checkbox" required> Confirmo que el evento se celebró.</label>')+
 '<button type="submit" value="email">Preparar correo</button> <button type="submit" value="whatsapp">Preparar WhatsApp</button>'+
 '<p role="status"></p></form></details>';
}
function prepareReviewRequest(e){
 const form=e.target.closest('[data-fe-review]');
 if(!form)return;
 e.preventDefault();
 const status=form.querySelector('[role="status"]');
 status.textContent='';
 const {recipient,language,email,phone,google}=form.elements;
 let url;
 try{url=new URL(google.value.trim())}catch{status.textContent='Introduce un enlace de Google válido.';return}
 const isReviewUrl=url.protocol==='https:'&&!url.port&&!url.username&&!url.password&&(
  (url.hostname==='g.page'&&/^\/r\/[\w-]+\/review\/?$/.test(url.pathname))||
  (url.hostname==='search.google.com'&&url.pathname==='/local/writereview'&&url.searchParams.get('placeid')));
 if(!isReviewUrl){status.textContent='Pega el enlace directo del perfil de empresa de Google para escribir una reseña.';return}
 const whatsapp=e.submitter?.value==='whatsapp';
 const address=email.value.trim();
 const number=phone.value.replace(/[\s().-]/g,'').replace(/^00/,'+');
 if(whatsapp?!/^\+[1-9]\d{7,14}$/.test(number):!address){
  status.textContent=whatsapp?'Introduce el WhatsApp del cliente con prefijo internacional.':'Introduce el correo del cliente.';
  return;
 }
 try{root.localStorage.setItem(googleReviewKey,url.href)}catch{}
 const name=recipient.value.trim();
 const english=language.value==='en';
 const subject=english?'Thank you for choosing Flamenco Events Agency':'Gracias por contar con Flamenco Events Agency';
 const greeting=(english?'Hi':'Hola')+(name?' '+name:'')+(english?',':':');
 const text=english?'Thank you for having us at your celebration. If you’d like to share your experience, you can leave us a review on either of these platforms:':
  'Gracias por contar con nosotros para vuestra celebración. Si os apetece compartir vuestra experiencia, podéis dejarnos una reseña en cualquiera de estas plataformas:';
 const body=[greeting,'',text,'','Bodas.net: '+bodasReviewUrl,'Google: '+url.href,'','Azahara · Flamenco Events Agency'].join('\n');
 const href=whatsapp?'https://wa.me/'+number.slice(1)+'?text='+encodeURIComponent(body):
  'mailto:'+encodeURIComponent(address).replace(/%40/g,'@')+'?subject='+encodeURIComponent(subject)+'&body='+encodeURIComponent(body.replace(/\n/g,'\r\n'));
 if(whatsapp)root.open(href,'_blank','noopener,noreferrer');
 else root.location.href=href;
 status.textContent='Mensaje preparado. Revísalo y pulsa Enviar en '+(whatsapp?'WhatsApp.':'tu aplicación de correo.');
}
function renderClients(){
const confirmed=clientEvents.filter(x=>x.status!=='cancelled'&&!x.is_test);
let html='<h2>Nuestros clientes</h2><p class="fe-muted">Eventos del portal privado ya aceptados (incluye los pendientes de contrato y confirmación). No se muestran como reserva formal hasta que el estado lo acredite.</p>';
html+='<div class="fe-list">';
for(const ev of confirmed){html+='<article class="fe-card"><h3>'+safe(ev.title||'Evento')+'</h3><p>'+safe(ev.venue||'Lugar no registrado')+' · '+dateHuman(ev.event_date)+'</p><p><span class="fe-badge">'+safe(ev.status)+'</span></p><button type="button" data-fe-client="'+safe(ev.id)+'">Ver y actualizar ficha del cliente</button></article>'}
html+=(confirmed.length?'':'<p>Aún no hay eventos de clientes reales vinculados al portal. La relación histórica importada aparece a continuación.</p>')+'</div>';const historical=closed.filter(x=>validClosed(x)).sort((a,b)=>String(b.event_date).localeCompare(String(a.event_date)));html+='<details class="fe-card"><summary><b>Eventos del libro de cuentas (2026–2027) · '+historical.length+'</b></summary><p class="fe-muted">No todos tienen cliente autenticado ni espacio privado asociado. Conservamos los documentos y no afirmamos que estén firmados.</p><div class="fe-list">'+historical.map(x=>'<article class="fe-card"><b>'+safe(x.venue||'Lugar sin identificar')+'</b><p>'+dateHuman(x.event_date)+' · '+safe(x.client_label||'Cliente sin indicar')+'</p><p>'+[docLink(x.quotation_url,'Presupuesto'),docLink(x.contract_url,'Contrato'),docLink(x.source_link,'Fuente')].filter(Boolean).join(' · ')+'</p><p class="fe-muted">Sin enlace a espacio cliente mientras no exista una vinculación validada.</p>'+reviewMarkup(x,{},true)+attachmentsMarkup({year:x.year,sourceRow:x.source_row})+artistAssignmentsMarkup({year:x.year,sourceRow:x.source_row},x.quote_number)+(root.FEBilling?.panel()||'')+'</article>').join('')+'</div></details>';
if(selectedClient){const ev=confirmed.find(x=>x.id===selectedClient);if(ev)html+='<section class="fe-card"><h2>Ficha privada · '+safe(ev.title||'Evento')+'</h2><p class="fe-muted">Vista de coordinación de los campos del espacio cliente. No se suplanta la sesión del cliente ni se permite acceder a sus mensajes personales como si fueras él.</p><form data-fe-event="'+safe(ev.id)+'"><div class="fe-fields"><label>Repertorio<textarea name="repertoire" maxlength="3000">'+safe(ev.repertoire||'')+'</textarea></label><label>Vestuario<textarea name="wardrobe" maxlength="3000">'+safe(ev.wardrobe||'')+'</textarea></label><label>Horarios y notas<textarea name="schedule_notes" maxlength="3000">'+safe(ev.schedule_notes||'')+'</textarea></label><label>Contacto in situ<input name="onsite_contact" maxlength="300" value="'+safe(ev.onsite_contact||'')+'"></label></div><p class="fe-details">'+docLink(ev.quotation_url,'Presupuesto')+docLink(ev.contract_url,'Contrato')+'</p><button type="submit">Guardar actualización de coordinación</button> <button type="button" class="fe-alt" data-fe-client="">Cerrar ficha</button><p id="fe-update-feedback" role="status"></p></form><p class="fe-muted">Las modificaciones guardadas en estos campos quedan disponibles para el cliente en su portal, según los permisos y funciones existentes.</p>'+
reviewMarkup(ev,reviewContacts.find(contact=>contact.id===ev.enquiry_id))+(root.FEBilling?.panel()||'')+attachmentsMarkup({eventId:ev.id})+artistAssignmentsMarkup({eventId:ev.id},quoteTerms.find(t=>t.id===ev.quote_terms_id)?.quote_number||'Pendiente de consulta')+'<h3>Información adicional visible en el portal del cliente</h3>'+
'<p><b>Tareas:</b> '+(portalTasks.filter(x=>x.event_id===ev.id).map(x=>(x.completed?'✓ ':'○ ')+safe(x.title)).join(' · ')||'Sin tareas registradas')+'</p>'+
'<p><b>Pagos programados:</b> '+(portalPayments.filter(x=>x.event_id===ev.id).map(x=>safe(x.label)+' · '+Number(x.amount_eur||0).toLocaleString('es-ES')+' € · '+safe(x.status)).join(' | ')||'Sin pagos registrados')+'</p>'+
'<p><b>Contrato:</b> '+(portalContracts.filter(x=>x.event_id===ev.id).map(x=>safe(x.state)+(x.signed_at?' · firmado '+dateHuman(x.signed_at.slice(0,10)):'')).join(' · ')||'No consta contrato en el portal')+'</p>'+
'<p><b>Documentos internos vinculados:</b> '+portalDocuments.filter(x=>x.event_id===ev.id).map(x=>safe(x.kind)+' (v'+safe(x.version)+')').join(' · ')+'</p>'+
'<h3>Solicitudes de cambio del cliente</h3>'+(portalChanges.filter(x=>x.event_id===ev.id).map(x=>'<p class="fe-card">'+safe(x.topic)+' · '+safe(x.status)+'<br>'+safe(x.details)+'</p>').join('')||'<p>Sin solicitudes registradas.</p>')+
'<h3>Mensajes registrados</h3>'+(portalMessages.filter(x=>x.event_id===ev.id).map(x=>'<p class="fe-card"><small>'+safe(x.created_at?.slice(0,10)||'')+'</small><br>'+safe(x.message)+'</p>').join('')||'<p>Sin mensajes registrados.</p>')+
'</section>'}
return html}
function renderBodas(){
 return '<h2>Clientes Flamenco Events</h2>'+
 '<div class="fe-card"><p>La conexión con Bodas.net está pendiente. Mientras tanto, puedes consultar las solicitudes y sus estados en el área de empresas.</p>'+
 '<p><a href="https://www.bodas.net/emp-Acceso.php" target="_blank" rel="noopener noreferrer">Abrir área de empresas de Bodas.net</a></p>'+
 '<p class="fe-muted">El envío automático está pendiente de conectar el WhatsApp Business de Azahara.</p></div>';
}
function render(){const host=el('fe-commercial-dashboard');if(!host)return;if(active==='inicio')host.innerHTML=renderCalendar();if(active==='fechas')host.innerHTML=renderClosed();if(active==='presupuesto'||active==='contrato'){host.innerHTML=(active==='presupuesto'?pdfForm():'')+renderRequest(active);if(active==='presupuesto')prepareQuoteServices(host);}if(active==='enviados')host.innerHTML=renderSent();if(active==='clientes')host.innerHTML=renderClients();if(active==='bodas')host.innerHTML=renderBodas();if(active==='otras')host.innerHTML='<h2>Funciones adicionales</h2><p class="fe-muted">Acceso al sistema previo de solicitudes, mensajes, tareas, avisos, cambios solicitados y herramientas auxiliares. Este apartado mantiene los controles existentes.</p>';}
async function onSubmit(e){const form=e.target.closest('[data-fe-request],[data-fe-event],[data-fe-upload-event],[data-fe-upload-ledger],[data-fe-assign-event],[data-fe-assign-ledger],[data-fe-add-artist]');if(!form)return;e.preventDefault();const button=form.querySelector('button[type=submit]');button.disabled=true;
try{
if(form.hasAttribute('data-fe-add-artist')){
const row={display_name:form.elements.display_name.value.trim(),specialty:form.elements.specialty.value.trim()||'Por determinar',created_by:actor.id};
const response=await database.from('fe_artist_roster').insert(row).select('*').single();
if(response.error)throw response.error;
artistRoster.push(response.data);artistRoster.sort((a,b)=>a.display_name.localeCompare(b.display_name,'es'));
render();const notes=document.querySelectorAll('.fe-artist-feedback');const note=notes[notes.length-1];if(note)note.textContent='Artista añadido al catálogo; ya puede seleccionarse en los eventos.';
return
}
if(form.hasAttribute('data-fe-assign-event')||form.hasAttribute('data-fe-assign-ledger')){
const row={artist_id:form.elements.artist_id.value,role_in_event:form.elements.role_in_event.value.trim(),quote_number:'',payment_amount_eur:null,payment_status:'Pendiente de presupuesto',assigned_by:actor.id};
if(form.dataset.feAssignEvent){row.event_id=form.dataset.feAssignEvent;const ev=clientEvents.find(e=>e.id===row.event_id);row.quote_number=quoteTerms.find(t=>t.id===ev?.quote_terms_id)?.quote_number||''}
else{const parts=form.dataset.feAssignLedger.split('-');row.catalog_year=Number(parts[0]);row.catalog_source_row=Number(parts[1]);const ev=closed.find(e=>Number(e.year)===row.catalog_year&&Number(e.source_row)===row.catalog_source_row);row.quote_number=ev?.quote_number||''}
if(!row.artist_id)throw Error('Selecciona un artista de la lista.');
if(!signedForRef({eventId:row.event_id}))throw Error('Debe constar el contrato firmado antes de asignar artistas.');
const response=await database.from('fe_artist_assignments').insert(row).select('*').single();
if(response.error)throw response.error;
artistAssignments.push(response.data);
render();const ref=row.event_id?'event-'+row.event_id:'ledger-'+row.catalog_year+'-'+row.catalog_source_row;
for(const panel of document.querySelectorAll('.fe-artist-panel')){const form=panel.querySelector('[data-fe-assign-event],[data-fe-assign-ledger]');if(!form)continue;const key=form.dataset.feAssignEvent?'event-'+form.dataset.feAssignEvent:'ledger-'+form.dataset.feAssignLedger;if(key===ref){panel.open=true;const feedback=panel.querySelector('.fe-artist-feedback');if(feedback)feedback.textContent='Artista asignado. Sueldo pendiente de vinculación económica.'}}
return
}
if(form.hasAttribute('data-fe-upload-event')||form.hasAttribute('data-fe-upload-ledger')){
const ref={};
if(form.dataset.feUploadEvent)ref.event_id=form.dataset.feUploadEvent;
else{const parts=form.dataset.feUploadLedger.split('-');ref.catalog_year=Number(parts[0]);ref.catalog_source_row=Number(parts[1])}
const file=form.elements.file.files?.[0],kind=form.elements.kind.value,feedback=form.querySelector('.fe-upload-feedback');
if(!file)throw Error('Selecciona un archivo.');
const mime=file.type,ext=(file.name.split('.').pop()||'').toLowerCase(),mapping={pdf:'application/pdf',jpg:'image/jpeg',jpeg:'image/jpeg',png:'image/png',webp:'image/webp'};
if(mapping[ext]!==mime)throw Error('Formato no permitido. Utiliza PDF, JPG, PNG o WebP.');
if(file.size<1||file.size>10485760)throw Error('El archivo debe ocupar como máximo 10 MB.');
if(!Object.prototype.hasOwnProperty.call(uploadKinds,kind))throw Error('Selecciona el tipo de documento.');
const prefix=ref.event_id||('ledger-'+ref.catalog_year+'-'+ref.catalog_source_row);
const storagePath=prefix+'/'+crypto.randomUUID()+'.'+ext;
feedback.textContent='Subiendo documento…';
const uploaded=await database.storage.from('commercial-event-attachments').upload(storagePath,file,{contentType:mime,cacheControl:'3600',upsert:false});
if(uploaded.error)throw uploaded.error;
const row={...ref,kind,original_filename:file.name.slice(0,220),storage_path:storagePath,mime_type:mime,size_bytes:file.size,uploaded_by:actor.id};
const saved=await database.from('commercial_event_attachments').insert(row).select('*').single();
if(saved.error)throw Error('Archivo subido pero sin registrar en la ficha. Avisa a administración: '+saved.error.message);
attachments.unshift(saved.data);
render();
const key=ref.event_id?'event-'+ref.event_id:'ledger-'+ref.catalog_year+'-'+ref.catalog_source_row;
for(const panel of document.querySelectorAll('.fe-attachment-panel')){const uploadForm=panel.querySelector('form');if(!uploadForm)continue;const panelKey=uploadForm.dataset.feUploadEvent?'event-'+uploadForm.dataset.feUploadEvent:'ledger-'+uploadForm.dataset.feUploadLedger;
if(panelKey===key){panel.open=true;const msg=panel.querySelector('.fe-upload-feedback');if(msg)msg.textContent='Documento guardado de forma privada.'}}
return
}
if(form.dataset.feRequest){const direct=form.dataset.feRequest==='presupuesto';const d=new FormData(form);
const codes=direct?[d.get('service_code_primary'),d.get('service_code_secondary')].filter(Boolean).map(String):[];
const record={kind:form.dataset.feRequest,client_name:String(d.get('client_name')||'').trim(),venue:String(d.get('venue')||'').trim(),event_date:d.get('event_date')||null,event_description:String(d.get('event_description')||'').trim(),request_notes:['Número de servicios: '+String(direct?codes.length:(d.get('service_count')||'1')),'Presentación de precios: '+String(d.get('pricing_style')||''),'Tipo de cliente: '+String(d.get('client_type')||''),'Comisión: '+String(d.get('commission')||''),'Sonido: '+String(d.get('sound')||''),'Tarima: '+String(d.get('stage')||''),'Transporte: '+String(d.get('transport')||''),'Importe referencia: '+String(d.get('price')||''),'Presupuesto anterior: '+String(d.get('quote_number')||''),'Otros datos: '+String(d.get('request_notes')||'')].join('\n').slice(0,3000),created_by:actor.id};if(direct){
 if(!d.get('service_code_primary')||!codes.length||codes.length>2||codes.some(c=>!/^[1-4]\.\d{1,2}$/.test(c)))throw Error('Selecciona el servicio del catálogo.');
 record.service_codes=codes;
 if(!record.event_date)throw Error('Indica la fecha del evento para revisar este presupuesto.');
 const storageKey='fe-direct-request-'+actor.id,signature=JSON.stringify(record);
 const hash=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(signature))),b=>b.toString(16).padStart(2,'0')).join('');
 let pending=JSON.parse(sessionStorage.getItem(storageKey)||'null');
 if(!pending||pending.hash!==hash){pending={hash,id:crypto.randomUUID()};sessionStorage.setItem(storageKey,JSON.stringify(pending));}
 record.id=pending.id;record.direct_pdf=true;
 const result=await database.from('commercial_document_requests').insert(record).select('*').single();
 let saved=result.data;
 if(result.error){
  if(result.error.code!=='23505')throw result.error;
  const old=await database.from('commercial_document_requests').select('*').eq('id',pending.id).single();
  if(old.error||Object.keys(record).some(k=>JSON.stringify(old.data?.[k])!==JSON.stringify(record[k])))throw Error('Conflicto en la solicitud guardada');
  saved=old.data;
 }
 requests=[saved,...requests.filter(x=>x.id!==saved.id)];sessionStorage.removeItem(storageKey);render();
 const note=el('fe-action-note');if(note)note.textContent='Solicitud guardada. Revisa el presupuesto antes de confirmar el PDF.';
 Array.from(el('fe-commercial-dashboard').querySelectorAll('[data-direct-quote]')).find(button=>button.dataset.directQuote===saved.id)?.focus();return;
}
const result=await database.from('commercial_document_requests').insert(record).select('*').single();if(result.error)throw result.error;requests.unshift(result.data);render();const n=el('fe-action-note');if(n)n.textContent='Solicitud guardada. Abre WhatsApp desde la ficha, selecciona el grupo y envía el mensaje. Ningún documento se ha enviado automáticamente.';return}
if(form.dataset.feEvent){const id=form.dataset.feEvent,ev=clientEvents.find(x=>x.id===id);if(!ev)return;const d=new FormData(form);const fields={};for(const k of ['repertoire','wardrobe','schedule_notes','onsite_contact'])fields[k]=String(d.get(k)||'').trim();const result=await database.from('events').update(fields).eq('id',id).select('id,repertoire,wardrobe,schedule_notes,onsite_contact').single();if(result.error)throw result.error;Object.assign(ev,result.data);render();const n=el('fe-update-feedback');if(n)n.textContent='Cambios guardados correctamente. Revisa los datos antes de comunicárselos al cliente.'}}
catch(error){const n=form.querySelector('.fe-artist-feedback')||form.querySelector('.fe-upload-feedback')||el('fe-update-feedback')||el('fe-action-note');if(n)n.textContent='Error al guardar: '+(error.message||'Error de conexión');else alert('No se pudo guardar: '+error.message)}
finally{button.disabled=false}
}
async function load(a,r,contacts=[]){clearAccountLinks();const lookup=lookupEpoch;actor=a;role=r;reviewContacts=contacts;if(!database||!a||!['admin','sales'].includes(r))return;const results=await Promise.all([
database.from('accounts_event_catalog').select('year,source_row,event_date,venue,client_label,schedule,quote_number,source_link,quotation_url,contract_url,account_values').in('year',[2026,2027]).limit(1000),
database.from('fe_quote_followups').select(followupColumns).limit(1000),
database.from('events').select('id,title,venue,event_date,performance,status,is_test,quotation_url,contract_url,wardrobe,repertoire,schedule_notes,onsite_contact,quote_terms_id,enquiry_id').limit(1000),
database.from('commercial_document_requests').select('*').order('created_at',{ascending:false}).limit(300),
database.from('event_tasks').select('event_id,title,completed').limit(1000),
database.from('event_payment_schedule').select('event_id,label,amount_eur,status,due_on').limit(1000),
database.from('event_contracts').select('event_id,state,signed_at').limit(1000),
database.from('event_change_requests').select('event_id,topic,status,details').limit(1000),
database.from('event_messages').select('event_id,created_at,message').limit(1000),
database.from('event_documents').select('event_id,kind,version').limit(1000),
database.from('commercial_event_attachments').select('id,event_id,catalog_year,catalog_source_row,kind,original_filename,storage_path,created_at').order('created_at',{ascending:false}).limit(1000),
database.from('fe_artist_roster').select('id,display_name,specialty,category,phone_whatsapp,active').order('display_name').limit(1000),
database.from('fe_artist_assignments').select('id,artist_id,event_id,catalog_year,catalog_source_row,role_in_event,quote_number,payment_amount_eur,payment_source,payment_status').limit(1000),
database.from('fe_quote_artist_cost_lines').select('quote_number,artist_id,fee_eur,source_reference').limit(1000),
database.from('accepted_quote_terms').select('id,quote_number').limit(1000),
database.from('accounts_year_catalog').select('year,source_url').in('year',[2026,2027])
]);if(lookup!==lookupEpoch)return;
for(const item of results[15].data||[]){const yr=Number(item.year),link=accountsSourceUrl(yr,item.source_url);if(link)accountSources.set(yr,link);}
const names=['fechas','presupuestos','clientes','solicitudes','tareas cliente','pagos cliente','contratos cliente','cambios cliente','mensajes cliente','documentos cliente','adjuntos comerciales','catálogo de artistas','asignaciones de artistas','costes individuales verificados','referencias de presupuestos','enlaces a las cuentas'];const errors=[];results.forEach((x,i)=>{if(x.error)errors.push(names[i]+': '+x.error.message)});
closed=results[0].data||[];quotes=results[1].data||[];clientEvents=results[2].data||[];requests=results[3].data||[];portalTasks=results[4].data||[];portalPayments=results[5].data||[];portalContracts=results[6].data||[];portalChanges=results[7].data||[];portalMessages=results[8].data||[];portalDocuments=results[9].data||[];attachments=results[10].data||[];artistRoster=results[11].data||[];artistAssignments=results[12].data||[];verifiedArtistFees=results[13].data||[];quoteTerms=results[14].data||[];
const info=el('fe-commercial-alert');if(info)info.textContent=errors.length?'No se pudieron consultar algunos datos: '+errors.join(' | '):'';
render();
}
function openLedger(year,sourceRow){
 yearClosed=Number(year);active='fechas';visible('fechas');el('fe-commercial-dashboard').hidden=false;el('fe-old-extras').hidden=true;render();
 const form=[...document.querySelectorAll('[data-fe-assign-ledger]')].find(x=>x.dataset.feAssignLedger===year+'-'+sourceRow);
 if(form){const panel=form.closest('details');if(panel)panel.open=true;panel.scrollIntoView({behavior:'smooth',block:'center'});}
}
root.FECommercialDashboard={init,load,openLedger,clearAccountLinks};
})(window);
