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
let database=null,actor=null,role=null,active='inicio',calMonth=new Date().getMonth(),calYear=new Date().getFullYear(),yearClosed=calYear,closed=[],quotes=[],clientEvents=[],requests=[],selectedClient=null,portalTasks=[],portalPayments=[],portalContracts=[],portalChanges=[],portalMessages=[],portalDocuments=[],attachments=[],artistRoster=[],artistAssignments=[],verifiedArtistFees=[],quoteTerms=[],reviewContacts=[],manualCanvaRows=[];
function init(db){database=db;const nav=el('fe-commercial-main-nav'),host=el('fe-commercial-dashboard');if(!db||!nav||!host)return;
host.addEventListener('change',saveSentQuoteStatus);
nav.innerHTML='<button data-fe-section="inicio">Inicio · Calendario</button><button data-fe-section="fechas">Fechas cerradas</button><button data-fe-section="presupuesto">Nuevo presupuesto</button><button data-fe-section="contrato">Nuevo contrato</button><button data-fe-section="enviados">Presupuestos enviados</button><button data-fe-section="clientes">Nuestros clientes</button><button data-fe-section="bodas">Bodas.net</button><button data-fe-section="otras">Otras funciones</button>';
nav.addEventListener('click',e=>{const b=e.target.closest('[data-fe-section]');if(b){const hash='#'+b.dataset.feSection;if(location.hash!==hash)history.pushState(null,'',hash);show(b.dataset.feSection)}});
host.addEventListener('click',e=>{const prev=e.target.closest('[data-fe-month]');if(prev){const delta=Number(prev.dataset.feMonth),d=new Date(calYear,calMonth+delta,1);calYear=d.getFullYear();calMonth=d.getMonth();selectedCalendarDay=null;render();host.querySelector('[data-fe-month="'+delta+'"]')?.focus();return}const day=e.target.closest('[data-fe-calendar-day]');if(day){const value=Number(day.dataset.feCalendarDay);selectedCalendarDay=selectedCalendarDay===value?null:value;render();host.querySelector('[data-fe-calendar-day="'+value+'"]')?.focus();return}const target=e.target.closest('[data-fe-client]');if(target){selectedClient=target.dataset.feClient;render();return}const go=e.target.closest('[data-fe-edit-portal]');if(go){selectedClient=go.dataset.feEditPortal;render();return}const copy=e.target.closest('[data-fe-copy]');if(copy){const request=requests.find(x=>x.id===copy.dataset.feCopy);if(request&&usesLegacyQuote(request)){const message=formatRequest(request);if(navigator.clipboard&&navigator.clipboard.writeText){navigator.clipboard.writeText(message).then(()=>{el('fe-action-note').textContent='Texto copiado. Selecciona el grupo en WhatsApp, pega el mensaje y envíalo.'}).catch(()=>{el('fe-action-note').textContent='No se pudo copiar: selecciona el texto desde la ficha.'})}else el('fe-action-note').textContent=message}return}});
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
host.addEventListener('change',e=>{if(e.target.id==='fe-year-closed'){yearClosed=Number(e.target.value);render();return;} syncQuoteWizard(e.target.form);if(e.target.form?.hasAttribute('data-quote-wizard')){e.target.form.dataset.dirty='1';keepQuoteDraft(e.target.form,{touch:true});}});
host.addEventListener('input',e=>{const f=e.target.form;if(f?.hasAttribute('data-quote-wizard')){f.dataset.dirty='1';syncQuoteWizard(f);keepQuoteDraft(f,{touch:true});}});
host.addEventListener('click',handleQuoteWizardClick);
host.addEventListener('click',handleQuoteIssueClick);
host.addEventListener('submit',prepareReviewRequest);
host.addEventListener('submit',onSubmit);
function openSection(event){const key=location.hash.slice(1);show(linkedQuoteStep()!==null?'presupuesto':[...nav.querySelectorAll('[data-fe-section]')].some(b=>b.dataset.feSection===key)?key:'inicio');applyLinkedQuoteStep();
 if(key==='presupuesto'&&/#presupuesto\/paso-[1-7]$/.test(event?.oldURL||'')){const form=host.querySelector('[data-quote-wizard]');if(form)quoteWizardStep(form,0,{focus:false,route:false});}
}
window.addEventListener('hashchange',openSection);
window.addEventListener('pagehide',saveOpenQuoteDraft);
document.addEventListener('visibilitychange',()=>{if(document.visibilityState==='hidden')saveOpenQuoteDraft();});openSection();
}
function visible(mark){for(const b of el('fe-commercial-main-nav').querySelectorAll('button'))b.setAttribute('aria-current',b.dataset.feSection===mark?'page':'false')}
function show(section){active=section;visible(section);el('fe-commercial-main-nav').hidden=section==='presupuesto';el('fe-commercial-dashboard').hidden=false;el('fe-old-extras').hidden=section!=='otras';render();if(section==='presupuesto')void loadQuoteRates({retry:true});}
function validClosed(row){return row.event_date&&/^20\d{2}-\d{2}-\d{2}$/.test(row.event_date)}
function allClosedInYear(yr){return closed.filter(x=>Number(x.year)===yr&&validClosed(x)).sort((a,b)=>String(a.event_date).localeCompare(String(b.event_date)))}
function dateHuman(s){if(!s)return 'Sin fecha';const p=s.split('-');return p.length===3?p[2]+'/'+p[1]+'/'+p[0]:s}
let selectedCalendarDay=null;
function renderCalendar(){
 const first=new Date(calYear,calMonth,1),week=(first.getDay()+6)%7,last=new Date(calYear,calMonth+1,0).getDate();
 let html='<div class="fe-calendar-view"><div class="fe-home-head"><div><h2>Calendario de eventos</h2><p class="fe-muted">Azul: evento anotado en Cuentas, no necesariamente confirmado.</p></div><div class="fe-cal-controls" aria-label="Navegación por mes"><button type="button" data-fe-month="-1">‹ Mes anterior</button><strong>'+monthNames[calMonth]+' '+calYear+'</strong><button type="button" data-fe-month="1">Mes siguiente ›</button></div></div>';
 html+='<div class="fe-month-calendar">'+['L','M','X','J','V','S','D'].map(d=>'<span class="fe-day-label">'+d+'</span>').join('');
 for(let i=0;i<week;i++)html+='<div></div>';
 const now=new Date();
 const byDay=new Map();
 for(const event of closed){if(!validClosed(event))continue;const from=event.event_date,to=event.account_values?.calendar_end_date||from;
  for(let day=1;day<=last;day++){const d=calYear+'-'+String(calMonth+1).padStart(2,'0')+'-'+String(day).padStart(2,'0');if(d<from||d>to)continue;if(!byDay.has(day))byDay.set(day,[]);byDay.get(day).push(event)}
 }
 for(let d=1;d<=last;d++){
  const list=byDay.get(d)||[],today=now.getFullYear()===calYear&&now.getMonth()===calMonth&&now.getDate()===d,current=today?' aria-current="date"':'';
  if(!list.length){html+='<div class="fe-day'+(today?' today':'')+'"'+current+'><span class="fe-day-number">'+d+'</span></div>';continue;}
  const label=d+' de '+monthNames[calMonth]+' · '+list.length+(list.length===1?' evento':' eventos');
  html+='<button type="button" class="fe-day has-event'+(today?' today':'')+'" data-fe-calendar-day="'+d+'" aria-label="'+safe(label)+'" aria-controls="fe-month-details" aria-expanded="'+(selectedCalendarDay===d)+'"'+current+'><span class="fe-day-number">'+d+'</span><span class="fe-event-count" aria-hidden="true">'+list.length+'</span><small aria-hidden="true">'+safe(list[0].venue||'Sin lugar')+'</small></button>';
 }
 html+='</div><p class="fe-muted">'+[...new Set([...byDay.values()].flat().map(x=>x.year+'-'+x.source_row))].length+' registros de eventos este mes · Fuente: Cuentas Flamenco Events 2026–2027.</p>';
 const selected=byDay.get(selectedCalendarDay)||[];
 html+='<div id="fe-month-details" class="fe-month-details"'+(selected.length?'':' hidden')+' aria-live="polite">'+(selected.length?'<h3>'+selectedCalendarDay+' de '+monthNames[calMonth]+'</h3><ul>'+selected.map(x=>'<li>'+safe(x.venue||'Sin lugar')+' · '+safe(x.client_label||'Cliente no indicado')+'</li>').join('')+'</ul>':'')+'</div></div>';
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
 if(!usesLegacyQuote(r))return '';
 const date=r.event_date?dateHuman(r.event_date):'Por confirmar',service=String(r.event_description||'').trim(),raw=String(r.request_notes||''),notes=(r.kind==='presupuesto'&&raw.startsWith(QUOTE_SPEC_PREFIX)?raw.split('\n').slice(1).join('\n'):raw).trim();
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
// Public commercial labels only. The FE3 server owns the pricing and cost data.
const REQUEST_SERVICE_LABELS=Object.freeze([
 "Guitarra flamenca solista",
 "Dúo instrumental flamenco",
 "Trío instrumental flamenco",
 "Cuarteto instrumental flamenco",
 "Dúo Son del Alma",
 "Trío Son del Alma",
 "Grupo Son del Alma",
 "Banda Son del Alma",
 "Cuadro de baile Suite Flamenca I",
 "Cuadro de baile Suite Flamenca II",
 "Cuadro de baile Suite Flamenca III",
 "Cuadro de baile Suite Flamenca IV",
 "DJ para barra libre",
 "Sonorización"
]);
const QUOTE_SERVICE_CODES=Object.freeze({"Guitarra flamenca solista":"1.1","Dúo instrumental flamenco":"1.2","Trío instrumental flamenco":"1.3","Cuarteto instrumental flamenco":"1.4","Dúo Son del Alma":"2.1","Trío Son del Alma":"2.2","Grupo Son del Alma":"2.3","Banda Son del Alma":"2.4","Cuadro de baile Suite Flamenca I":"3.1","Cuadro de baile Suite Flamenca II":"3.2","Cuadro de baile Suite Flamenca III":"3.3","Cuadro de baile Suite Flamenca IV":"3.4","DJ para barra libre":"4.1","Sonorización":"4.2"});
const QUOTE_FORMATION=Object.freeze({"1.1":"Guitarra flamenca","1.2":"Guitarra y un instrumento: segunda guitarra, percusión, flauta, violín o armónica","1.3":"Guitarra y dos instrumentistas","1.4":"Guitarra y tres instrumentistas","2.1":"Guitarra y voz","2.2":"Guitarra, voz y un instrumento: percusión, flauta, violín o armónica","2.3":"Guitarra, dos voces y percusión","2.4":"Guitarra, dos voces, percusión y teclado","3.1":"Guitarra, voz y una bailaora","3.2":"Guitarra, voz y dos bailaoras","3.3":"Guitarra, voz, una bailaora y percusión","3.4":"Guitarra, voz, dos bailaoras y percusión","4.1":"DJ durante cuatro horas","4.2":"Sonorización sin músicos en directo, por ubicación"});
const QUOTE_PRODUCT_FAMILIES=Object.freeze({
 '1':'Música instrumental flamenca','2':'Son del Alma','3':'Suite Flamenca','4':'Sonorización y DJ','custom':'Formación a medida'
});
function familyOfQuoteVariant(name){return name==='custom'?'custom':Object.hasOwn(QUOTE_SERVICE_CODES,name)?QUOTE_SERVICE_CODES[name].split('.')[0]:'';}
function leafChoices(family){
 return family==='custom'?[['custom','Formación a medida']]
  :Object.hasOwn(QUOTE_PRODUCT_FAMILIES,family)?REQUEST_SERVICE_LABELS.filter(label=>familyOfQuoteVariant(label)===family).map(label=>[label,label]):[];
}
function fillQuoteVariants(select,family){
 if(select.dataset.quoteVariantFamily===family)return;
 const existing=select.value,choices=leafChoices(family);
 select.replaceChildren(new Option('Selecciona el subproducto',''),...choices.map(([value,label])=>new Option(label,value)));
 select.dataset.quoteVariantFamily=family;
 if(choices.some(([value])=>value===existing))select.value=existing;
}
const QUOTE_PICKERS=['catalog_service','catalog_second','catalog_third'];
const QUOTE_PRODUCTS=QUOTE_PICKERS.map((_,i)=>'quote_product_'+i);
const QUOTE_SPEC_PREFIX='FE_QUOTE_SPEC_V1 ';
const QUOTE_PRICE=new Intl.NumberFormat('es-ES',{style:'currency',currency:'EUR'});
function quoteSpecRecord(r){
 if(r.kind!=='presupuesto')return null;
 const first=String(r.request_notes||'').split('\n',1)[0];
 if(!first.startsWith(QUOTE_SPEC_PREFIX))return null;
 try{
  const s=JSON.parse(first.slice(QUOTE_SPEC_PREFIX.length));
  return ['bundle','alternatives'].includes(s.mode)&&Array.isArray(s.lines)&&s.lines.length>=1&&s.lines.length<=3?s:{invalid:true};
 }catch{return {invalid:true};}
}
function usesLegacyQuote(r){
 if(typeof r?.request_notes==='string'&&r.request_notes.startsWith(MANUAL_CANVA_PREFIX))return false;
 const spec=quoteSpecRecord(r);
 return !spec||!spec.plan&&spec.mode==='bundle'&&spec.lines.length<=2;
}
function renderQuoteServices(){
 const products=Object.entries(QUOTE_PRODUCT_FAMILIES).map(([key,title])=>'<option value="'+safe(key)+'">'+safe(title)+'</option>').join('');
 return '<label class="fe-quote-mode">Modalidad de presupuesto<select name="quote_mode"><option value="bundle">Servicios juntos · un total</option><option value="alternatives">Opciones a elegir · un precio por opción</option></select></label>'
  +'<p class="fe-quote-mode-note fe-muted" data-fe-quote-mode-note aria-live="polite">Puedes combinar hasta tres servicios en un mismo presupuesto.</p>'
  +'<div class="fe-quote-picks">'+QUOTE_PICKERS.map((name,i)=>'<div class="fe-quote-pick"><label><span data-fe-quote-pick-label="'+i+'">Producto · servicio '+(i+1)+'</span><select name="'+QUOTE_PRODUCTS[i]+'"'+(i===0?' required':'')+'><option value="">Selecciona el producto</option>'+products+'</select></label>'
   +'<label data-quote-subproduct="'+i+'" hidden>Subproducto<select name="'+name+'" disabled><option value="">Selecciona el subproducto</option></select></label>'
   +'<label data-fe-quote-detail="'+i+'" hidden>Detalle<input name="quote_detail_'+i+'" maxlength="220" disabled placeholder="Formación, pases u otros detalles"></label>'
   +'<label data-fe-quote-price="'+i+'" hidden>Importe indicado de la opción '+(i+1)+' (€; pendiente de revisión)<input name="quote_amount_'+i+'" inputmode="decimal" maxlength="10" disabled placeholder="Ej. 1250,50"></label></div>').join('')+'</div>'
  +'<label>Artistas, pases y duración<textarea name="event_description" maxlength="3800" placeholder="Indica los detalles comunes de la actuación."></textarea></label><div class="fe-muted" data-quote-formation aria-live="polite" hidden><strong>Formación artística</strong><ul class="fe-quote-summary"></ul><button type="button" class="fe-alt" data-quote-retry-rates hidden>Volver a consultar precios</button></div>';
}
function setQuoteControl(label,enabled,required){
 if(!label)return;label.hidden=!enabled;
 const input=label.querySelector('input');if(input){input.disabled=!enabled;input.required=enabled&&required;}
}
function syncQuoteMode(form){
 if(!form?.matches('[data-fe-request="presupuesto"]'))return;
 const alts=form.elements.quote_mode.value==='alternatives',values=QUOTE_PICKERS.map(k=>form.elements[k].value);
 const modeNote=form.querySelector('[data-fe-quote-mode-note]');
 modeNote.textContent=alts?'El cliente elige una sola alternativa. Introduce el precio final de cada una.':'Puedes combinar hasta tres servicios en un mismo presupuesto.';
 const picks=['Servicio principal','Segundo servicio (opcional)','Tercer servicio (opcional)'];
 for(let i=0;i<3;i++){
  form.querySelector('[data-fe-quote-pick-label="'+i+'"]').textContent=alts?'Opción '+(i+1)+(i===2?' (opcional)':''):picks[i];
  const s=form.elements[QUOTE_PICKERS[i]];s.options[0].textContent=i===0?(alts?'Selecciona la primera opción':'Selecciona un servicio'):(alts?'Sin opción '+(i+1):'Sin añadir');
  s.required=i===0||i===1&&(alts||!!values[2]);
  setQuoteControl(form.querySelector('[data-fe-quote-detail="'+i+'"]'),!!values[i]&&(alts||values[i]==='custom'),values[i]==='custom');
  setQuoteControl(form.querySelector('[data-fe-quote-price="'+i+'"]'),alts&&!!values[i],true);
 }
 setQuoteControl(form.querySelector('[data-fe-quote-total]'),!alts,false);
 form.querySelector('button[type=submit]').textContent=alts||values[2]?'Guardar borrador':'Guardar solicitud';
}
function parseQuoteAmount(v,allowZero=false){
 const match=String(v??'').trim().match(/^(\d{1,7})(?:[,.](\d{1,2}))?$/);
 if(!match)throw Error('Introduce un precio en euros, sin separador de miles (ej.: 1250,50).');
 const cents=Number(match[1])*100+Number((match[2]||'').padEnd(2,'0'));
 if(!allowZero&&cents<=0)throw Error('El precio final debe ser mayor que cero.');
 return cents;
}
const QUOTE_DETAIL_FIELDS=[
 ['distance_km','Distancia total (km)','whole'],['vehicles','Número de vehículos','whole'],
 ['fuel','Combustible (€)','money'],['flight','Vuelos (€)','money'],['tolls','Peajes (€)','money'],
 ['nights','Noches de hotel','whole'],['hotel','Alojamiento (€)','money'],
 ['meal_count','Número de dietas','whole'],['meals','Dietas (€)','money'],
 ['extras_text','Descripción de extras','text'],['extras','Extras (€)','money'],
 ['vat','IVA','tax'],['irpf','IRPF','tax'],['invoice_details','Detalles de facturación','text'],
 ['conditions','Condiciones adicionales','long']
];
function renderQuoteDetails(onlyGroups,{omit=[]}={}){
 const groups=onlyGroups?[['Dietas',7,9],['Extras, fiscalidad y condiciones',9,15]].filter(g=>onlyGroups.includes(g[0])):[['Desplazamiento',0,5],['Alojamiento y dietas',5,9],['Extras, fiscalidad y condiciones',9,15]];
 return groups.map(([title,start,end])=>'<fieldset class="fe-quote-detail-group"><legend>'+title+'</legend><div class="fe-fields">'+QUOTE_DETAIL_FIELDS.slice(start,end).filter(([key])=>!omit.includes(key)).map(([key,label,type])=>{
  const name='quote_'+key;
  const control=type==='tax'?'<select name="'+name+'"><option value="">Según modalidad fiscal</option><option value="review">Revisar antes de emitir</option></select>'
   :type==='long'?'<textarea name="'+name+'" maxlength="420" placeholder="Indica las condiciones específicas del evento."></textarea>'
   :type==='whole'?'<input name="'+name+'" type="number" min="0" max="99999" step="1" placeholder="Sin indicar">'
   :type==='money'?'<input name="'+name+'" inputmode="decimal" maxlength="10" placeholder="Sin indicar">'
   :'<input name="'+name+'" maxlength="140" placeholder="Sin indicar">';
  return '<label'+(type==='long'?' class="fe-quote-detail-wide"':'')+'>'+label+control+'</label>';
 }).join('')+'</div></fieldset>').join('');
}
function collectQuoteDetails(d){
 const values={},summary=[];
 for(const [key,label,type] of QUOTE_DETAIL_FIELDS){
  const raw=String(d.get('quote_'+key)||'').trim();
  if(!raw)continue;
  if(type==='tax'){if(raw!=='review')throw Error('Indicación fiscal no válida.');values[key]='review';summary.push(label+': Revisar antes de emitir');continue;}
  let v=raw;
  if(type==='money'){try{v=parseQuoteAmount(raw,true);}catch(e){throw Error(label+': '+e.message);}}
  else if(type==='whole'){if(!/^\d{1,5}$/.test(raw))throw Error(label+': introduce un número entero entre 0 y 99999.');v=Number(raw);}
  else if(raw.length>(type==='long'?420:140))throw Error('Acorta el campo '+label+'.');
  values[key]=v;
  summary.push(label+': '+(type==='money'?QUOTE_PRICE.format(v/100):v));
 }
 return {values,summary};
}
const QUOTE_BILLING_LABELS=Object.freeze({
 individual_full_invoice:'Particular · pago íntegro en efectivo',
 individual_reservation:'Particular · reserva con IVA',
 business_full_invoice:'Empresa · facturación del 100 %'
});
function renderQuoteClientType(){
 return '<label>Tipo de cliente<select name="quote_fiscal_mode" required><option value="">Selecciona el tipo de cliente</option>'
  +Object.entries(QUOTE_BILLING_LABELS).map(([key,title])=>'<option value="'+key+'">'+safe(title)+'</option>').join('')+'</select></label>';
}
function renderQuoteFiscal(){
 return '<fieldset class="fe-quote-detail-group"><legend>Modalidad fiscal</legend><div class="fe-fields">'
 +'<p class="fe-fiscal-company"><strong data-fiscal-selection></strong></p>'
 +'<p class="fe-muted fe-fiscal-tip" data-fiscal-tip aria-live="polite"></p></div></fieldset>'
 +renderQuoteDetails(['Extras, fiscalidad y condiciones'],{omit:['irpf']});
}
function syncQuoteFiscal(form){
 const title=form.querySelector('[data-fiscal-selection]');if(!title)return;
 const mode=form.elements.quote_fiscal_mode.value;
 title.textContent=QUOTE_BILLING_LABELS[mode]||'Pendiente de elegir en Datos comerciales';
 form.querySelector('[data-fiscal-tip]').textContent=mode==='business_full_invoice'?'Se factura el 100 %. Retención profesional del 15 % de IRPF cuando corresponda, previa revisión de su procedencia y base.'
  :mode==='individual_full_invoice'?'Pagar en efectivo no elimina el IVA. Si el total de la operación llega al límite general de 1.000 €, revisa el método de pago antes de emitir.'
  :mode==='individual_reservation'?'Si la reserva es un anticipo sujeto a IVA, el impuesto se devenga al cobrarla. El resto del servicio mantiene el tratamiento que corresponda.'
  :'Selecciona el tipo de cliente en la página anterior.';
}
function quoteClientKind(billing){return billing?.mode==='business_full_invoice'?'Empresa':'Particular';}
function readQuoteBilling(d,spec){
 const previousClient=String(d.get('client_type')||''),mode=String(d.get('quote_fiscal_mode')||'');
 if(mode==='business_full_invoice'||previousClient==='Empresa')return {mode:'business_full_invoice',invoicePercent:100,indicativeProfessionalWithholdingPercent:15,withholdingReview:'required'};
 if(!['individual_full_invoice','individual_reservation'].includes(mode))throw Error('Selecciona el tipo de cliente en Datos comerciales.');
 if(mode==='individual_reservation')return {mode,vatTreatment:'review_advance_and_balance'};
 const amounts=spec.mode==='alternatives'?spec.lines.map(l=>l.priceCents):[spec.totalCents];
 return {mode,paymentMethod:'cash',vatTreatment:'review_applicable',cashReview:amounts.some(p=>Number.isSafeInteger(p)&&p>=100000)?'general_limit_reached':amounts.some(p=>p===null)?'amount_pending':'check_full_transaction'};
}
function standardTechnicalDetail(code,raw){
 const detail=String(raw||'').trim();
 if(code==='4.1'&&/^(?:4\s*(?:h\.?|horas)|240\s*(?:min\.?|minutos?))\.?$/i.test(detail))return '4 horas';
 if(code==='4.2'&&/^(?:1|una)\s+ubicaci[oó]n\.?$/i.test(detail))return '1 ubicación';
 return null;
}
function collectRequestServices(d,kind,allowMissingPrices=false){
 let notes=String(d.get('event_description')||'').trim();
 if(kind!=='presupuesto')return {description:notes,count:String(d.get('service_count')||'1')};
 const mode=String(d.get('quote_mode')||'bundle');
 if(!['bundle','alternatives'].includes(mode))throw Error('Selecciona el tipo de presupuesto.');
 const isAlt=mode==='alternatives',selected=QUOTE_PICKERS.map(k=>String(d.get(k)||''));
 for(let i=0;i<QUOTE_PRODUCTS.length;i++){
  const family=String(d.get(QUOTE_PRODUCTS[i])||'');
  if(family&&(!Object.hasOwn(QUOTE_PRODUCT_FAMILIES,family)||familyOfQuoteVariant(selected[i])!==family))throw Error('Selecciona un subproducto del producto elegido en '+(isAlt?'la opción ':'el servicio ')+(i+1)+'.');
 }
 if(!selected[0]||selected[2]&&!selected[1]||isAlt&&!selected[1])throw Error(isAlt?'Incluye al menos la primera y la segunda opción.':'Selecciona los servicios en orden, sin saltar el segundo.');
 const lines=selected.flatMap((name,i)=>{
  if(!name)return [];
  if(name!=='custom'&&!REQUEST_SERVICE_LABELS.includes(name))throw Error('Selecciona un servicio válido del catálogo.');
  const detail=isAlt||name==='custom'?String(d.get('quote_detail_'+i)||'').trim():'';
  if(name==='custom'&&!detail)throw Error('Describe la formación a medida en '+(isAlt?'la opción ':'el servicio ')+(i+1)+'.');
  if(detail.length>220)throw Error('Acorta el detalle de la opción o servicio '+(i+1)+'.');
  let priceCents=null;
  if(isAlt){const amount=String(d.get('quote_amount_'+i)||'').trim();if(amount||!(allowMissingPrices||d.get('quote_wizard')==='1')){try{priceCents=parseQuoteAmount(amount);}catch(e){throw Error('Opción '+(i+1)+': '+e.message);}}}
  return [{service:name,code:name==='custom'?null:QUOTE_SERVICE_CODES[name],productFamily:familyOfQuoteVariant(name),detail,priceCents}];
 });
 if(!isAlt&&lines.length===1)notes=standardTechnicalDetail(lines[0].code,notes)||notes;
 const rawTotal=String(d.get('price')||'').trim(),totalCents=!isAlt&&rawTotal?parseQuoteAmount(rawTotal):null;
 const details=collectQuoteDetails(d),spec={mode,lines,totalCents,details:details.values};
 if(d.get('quote_wizard')==='1'){spec.plan=readWizardPlan(d,lines);spec.billing=readQuoteBilling(d,spec);}
 const description=lines.map((l,i)=>(isAlt?'Opción ':'Servicio ')+(i+1)+': '+(l.service==='custom'?l.detail:l.service+(l.detail?' · '+l.detail:''))+(isAlt?(l.priceCents===null?' · Precio final por calcular':' · Precio final: '+QUOTE_PRICE.format(l.priceCents/100)):''))
  .concat(notes?['Detalles de formación, pases y duración: '+notes]:[]).join('\n');
 if(description.length>5000)throw Error('Acorta los detalles para no superar los 5000 caracteres.');
 return {description,count:String(lines.length),spec,detailSummary:details.summary};
}
function requestNotes(d,services){
 const s=services.spec,isAlt=s?.mode==='alternatives';
 const top=s?[QUOTE_SPEC_PREFIX+JSON.stringify(s)]:[];
 const notes=top.concat([
  (isAlt?'Número de opciones: ':'Número de servicios: ')+services.count,
  'Presentación de precios: '+(s?(isAlt?'Precio final por opción, no se suman':'Un único total'):String(d.get('pricing_style')||'')),
  'Tipo de cliente: '+(s?.billing?quoteClientKind(s.billing):String(d.get('client_type')||'')),...(s?.billing?['Modalidad fiscal: '+QUOTE_BILLING_LABELS[s.billing.mode]]:[]),'Comisión: '+String(d.get('commission')||''),
  'Sonido: '+String(d.get('sound')||''),'Tarima: '+String(d.get('stage')||''),'Transporte: '+String(d.get('transport')||''),
  ...(!isAlt?['Importe referencia: '+(s?(s.totalCents===null?'':QUOTE_PRICE.format(s.totalCents/100)):String(d.get('price')||''))]:[]),
  ...(s?(services.detailSummary||[]):['Presupuesto anterior: '+String(d.get('quote_number')||''),'Otros datos: '+String(d.get('request_notes')||'')])
 ]).join('\n');
 if(s&&notes.length>3000)throw Error('Acorta los datos adicionales para poder guardar el presupuesto completo.');
 return notes.slice(0,3000);
}
function renderSavedRequest(r){
 const legacy=usesLegacyQuote(r),spec=quoteSpecRecord(r);
 const totals=renderSavedQuoteAmounts(r,spec);
 return '<article class="fe-card"><h3>'+safe(r.client_name)+'</h3><p>'+safe(r.venue)+' · '+dateHuman(r.event_date)+'</p><span class="fe-badge">'+safe(legacy?r.status:'Pendiente de generación')+'</span><p class="fe-muted">Registrada: '+new Date(r.created_at).toLocaleDateString('es-ES')+'</p>'
  +(legacy?'<div class="fe-details"><a href="'+safe(shareWhatsappUrl(r))+'" target="_blank" rel="noopener noreferrer">Abrir WhatsApp con la solicitud</a><button type="button" class="fe-alt" data-fe-copy="'+safe(r.id)+'">Copiar texto</button></div><p class="fe-muted">Selecciona el grupo y pulsa Enviar. El enlace no confirma la entrega. '+(r.kind==='contrato'?'La solicitud de contrato no genera automáticamente el PDF.':'El bot te pedirá confirmar el presupuesto antes de generar Canva.')+'</p>'
   :'<ul class="fe-quote-summary">'+String(r.event_description||'').split('\n').filter(Boolean).map(line=>'<li>'+safe(line)+'</li>').join('')+'</ul>'+'<div class="fe-quote-recap" aria-live="polite" data-fe-receipt-amount="'+safe(r.id||'')+'">'+totals+'</div>')+'</article>';
}
const QUOTE_STEPS=['Cliente','Servicios','Transporte','Alojamiento y dietas','Datos comerciales','Extras y fiscalidad','Resumen'];
const QUOTE_LAST_STEP=QUOTE_STEPS.length-1;
const QUOTE_AIRPORTS={AGP:'Málaga',SVQ:'Sevilla',VLC:'Valencia',BCN:'Barcelona',PMI:'Palma de Mallorca',LPA:'Gran Canaria',BIO:'Bilbao',OVD:'Asturias / Oviedo',SCQ:'Santiago de Compostela',MAD:'Madrid',ALC:'Alicante',TFS:'Tenerife Sur',TFN:'Tenerife Norte',IBZ:'Ibiza',MAH:'Menorca',ACE:'Lanzarote',FUE:'Fuerteventura',GRX:'Granada',XRY:'Jerez',LEI:'Almería',LCG:'A Coruña',VGO:'Vigo',SDR:'Santander',EAS:'San Sebastián',PNA:'Pamplona',ZAZ:'Zaragoza',GRO:'Girona',REU:'Reus',RMU:'Murcia',VLL:'Valladolid',SPC:'La Palma',VIT:'Vitoria',LEN:'León',SLM:'Salamanca',RJL:'Logroño',CDT:'Castellón',BJZ:'Badajoz',MLN:'Melilla'};
const QUOTE_ARTISTS={'1.1':1,'1.2':2,'1.3':3,'1.4':4,'2.1':2,'2.2':3,'2.3':4,'2.4':5,'3.1':3,'3.2':4,'3.3':4,'3.4':5,'4.1':1,'4.2':0};
const QUOTE_CAR_RATE_CENTS_PER_KM=16;
function quoteCarMileage(raw){
 const value=String(raw??'').trim();
 if(!value)return {km:null,mileageCents:null};
 const units=value.match(/^(\d{1,4})(?:[,.](\d{1,2}))?$/);
 if(!units)throw Error('Indica los kilómetros de ida (hasta 9999, con un máximo de dos decimales).');
 const centiKm=Number(units[1])*100+Number((units[2]||'').padEnd(2,'0'));
 if(centiKm>999900)throw Error('Los kilómetros de ida no pueden superar 9999.');
 return {km:centiKm/100,mileageCents:Math.round(centiKm*2*QUOTE_CAR_RATE_CENTS_PER_KM/100)};
}
const WIZARD_COUNTS='<option>1</option><option>2</option><option>3</option>';
function quoteStep(i,inner){
 return '<section class="fe-quote-step" data-quote-step="'+i+'"'+(i?' hidden':'')+' aria-labelledby="fe-quote-step-'+i+'"><h3 id="fe-quote-step-'+i+'" tabindex="-1">'+QUOTE_STEPS[i]+'</h3>'+inner+'</section>';
}
function airportInput(name,label){
 const list=Object.entries(QUOTE_AIRPORTS).sort((a,b)=>a[1].localeCompare(b[1],'es'));
 return '<label>'+label+'<select name="'+name+'" required><option value="">Selecciona aeropuerto</option>'+list.map(([code,city])=>'<option value="'+code+'">'+safe(city)+' ('+code+')</option>').join('')+'</select></label>';
}
function quoteVehicle(i){
 return '<fieldset class="fe-quote-detail-group" data-quote-car="'+i+'" hidden disabled><legend>Vehículo '+(i+1)+'</legend><div class="fe-fields">'
 +'<label>¿Desde dónde sale?<input name="car_origin_'+i+'" maxlength="90" placeholder="Municipio de origen" required></label>'
 +'<label>Kilómetros de ida<input name="car_km_'+i+'" inputmode="decimal" maxlength="7" placeholder="Por consultar"></label>'
 +'<a data-car-route="'+i+'" target="_blank" rel="noopener noreferrer" hidden>Consultar distancia en Google Maps</a>'
 +'<p class="fe-muted" data-car-cost="'+i+'" aria-live="polite"></p></div></fieldset>';
}
function quoteFields(html){return '<div class="fe-fields">'+html+'</div>';}
function renderQuoteWizard(){
 const markup=renderQuoteServices();
 const product=markup.slice(markup.indexOf('<div class="fe-quote-picks">')).replace(/<label data-fe-quote-price="\d"[\s\S]*?<\/label>/g,'');
 const optionPrices=QUOTE_PICKERS.map((_,i)=>'<label data-fe-quote-price="'+i+'" hidden>Importe indicado de la opción '+(i+1)+' (€; pendiente de revisión)<input name="quote_amount_'+i+'" inputmode="decimal" maxlength="10" disabled placeholder="Pendiente de calcular"></label>').join('');
 const staff='<p class="fe-muted" data-wiz-staff aria-live="polite">Selecciona los productos para estimar la formación.</p>';
 const extras=renderQuoteClientType()+'<label>Comisión wedding<select name="commission"><option>No</option><option>Sí · 10%</option></select></label><label>Sonido e iluminación<select name="sound"><option>Por determinar</option><option>Sí</option><option>No</option></select></label><label>Tarima<select name="stage"><option>No</option><option>Sí</option><option>Por determinar</option></select><small>Suite Flamenca: la tarifa incluye la tarima.</small></label><label data-fe-quote-total>Precio final conjunto (€)<input name="price" inputmode="decimal" maxlength="10" placeholder="Pendiente de calcular"></label>';
 return '<div class="fe-quote-head"><a href="#inicio" data-wiz-leave>‹ Volver al Panel Comercial</a><h2>Nuevo presupuesto</h2><ol class="fe-quote-progress" aria-label="Pasos del presupuesto">'+QUOTE_STEPS.map((title,i)=>'<li data-step-marker="'+i+'"'+(i===0?' aria-current="step"':'')+'><a href="'+quoteStepLink(i)+'" data-quote-jump="'+i+'"'+(i===0?' aria-current="step"':'')+'><span>'+(i+1)+'</span>'+title+'</a></li>').join('')+'</ol></div>'
 +'<form class="fe-card" data-fe-request="presupuesto" data-quote-wizard data-step="0" novalidate><input type="hidden" name="quote_mode" value="bundle"><input type="hidden" name="quote_wizard" value="1"><p class="fe-pilot-actions"><button type="button" class="fe-alt" data-wiz-load-pilot hidden>Cargar datos de prueba</button></p>'
 +quoteStep(0,quoteFields('<label>Cliente<input name="client_name" required maxlength="160" placeholder="Nombre o empresa"></label><label>Fecha del evento<input type="date" name="event_date" required></label><label>Lugar<input name="venue" required maxlength="200" placeholder="Localidad o recinto"></label>'))
 +quoteStep(1,quoteFields('<label>¿Cuántos servicios quiere el cliente?<select name="wizard_services">'+WIZARD_COUNTS+'</select></label><label data-wiz-option-count>¿Cuántas opciones incluimos en el mismo presupuesto?<select name="wizard_options">'+WIZARD_COUNTS+'</select></label><label>Personal técnico adicional (si aplica)<input name="wizard_tech" type="number" min="0" max="30" placeholder="Por confirmar"></label>')+'<p class="fe-muted" data-fe-quote-mode-note aria-live="polite"></p>'+product+'<p class="fe-muted" data-wiz-technical-standard hidden aria-live="polite"></p>'+staff)
 +quoteStep(2,quoteFields('<label>Transporte<select name="transport"><option value="">Selecciona una modalidad</option><option value="Coche">Vehículo/s</option><option value="Avión">Avión</option><option value="Mixto">Avión y vehículo</option><option value="Por determinar">Por determinar</option></select></label>')
 +'<fieldset data-wiz-cars class="fe-quote-detail-group" hidden disabled><legend>En vehículo</legend>'+quoteFields('<label>¿Cuántos coches viajan?<select name="car_count">'+Array.from({length:10},(_,i)=>'<option>'+(i+1)+'</option>').join('')+'</select></label><label>Peajes totales (€)<input name="quote_tolls" inputmode="decimal" maxlength="10" placeholder="Sin indicar"></label>')+'<p class="fe-muted">Por cada coche: kilómetros de ida × 2 (ida y vuelta) × 0,16 €/km.</p>'+Array.from({length:10},(_,i)=>quoteVehicle(i)).join('')+'</fieldset>'
 +'<fieldset data-wiz-flight class="fe-quote-detail-group" hidden disabled><legend>En avión · ida y vuelta</legend>'+quoteFields(airportInput('flight_from','Aeropuerto de origen')+airportInput('flight_to','Aeropuerto de destino')+'<label>Fecha de ida<input type="date" name="flight_out" required></label><label>Fecha de vuelta<input type="date" name="flight_back" required></label><label>Personas que vuelan<input type="number" min="1" max="40" name="flight_pax" required placeholder="Confirmar viajeros"></label><label>2.ª tarifa más económica, total ida y vuelta (€)<input name="flight_quote" inputmode="decimal" maxlength="10" placeholder="Pendiente de consulta"></label><button type="button" class="fe-alt" data-flight-copy>Copiar consulta para el agente</button><a href="https://www.google.com/travel/flights" target="_blank" rel="noopener noreferrer">Abrir Google Vuelos</a>')+'<p class="fe-muted">Indica fechas que cubran el evento. Al comparar, usa el mismo número de viajeros y el mismo equipaje. La tarifa no se rellena automáticamente.</p></fieldset>')
 +quoteStep(3,quoteFields('<label>¿Cuántos artistas necesitan alojamiento?<input type="number" min="0" max="40" name="lodging_artists" placeholder="0 si no hace falta"></label>')+'<fieldset data-wiz-hotel class="fe-quote-detail-group" hidden disabled><legend>Datos del alojamiento</legend>'+quoteFields('<label>Noches de hotel<input type="number" min="0" max="99" name="quote_nights" placeholder="Por confirmar"></label><label>Importe de alojamiento (€)<input inputmode="decimal" name="quote_hotel" maxlength="10" placeholder="Pendiente de calcular"></label>')+'</fieldset>'+renderQuoteDetails(['Dietas']))
 +quoteStep(4,quoteFields(extras+optionPrices))
 +quoteStep(5,renderQuoteFiscal())
 +quoteStep(6,'<div class="fe-quote-recap" data-wiz-recap></div>')
 +'<p class="fe-muted" data-quote-draft-state aria-live="polite" hidden></p><p class="fe-muted" role="status" id="fe-action-note"></p><div class="fe-quote-actions"><button type="button" class="fe-alt" data-wiz-prev hidden>Anterior</button><button type="button" data-wiz-next>Siguiente</button><button type="submit" hidden>Confirmar</button></div></form>';
}
function readWizardPlan(d,lines){
 const get=k=>String(d.get(k)||'').trim();
 const transport=get('transport'),cars=[];
 const byCar=['Coche','Mixto'].includes(transport),byAir=['Avión','Mixto'].includes(transport);
 const whole=(k,max,minimum=0)=>{
  const raw=get(k);if(!raw)return null;
  if(!/^\d{1,2}$/.test(raw)||Number(raw)>max||Number(raw)<minimum)throw Error('Indica un número entero válido en '+({lodging_artists:'alojamiento',flight_pax:'viajeros',wizard_tech:'personal técnico'}[k]||k)+'.');
  return Number(raw);
 };
 if(byCar){
  const count=whole('car_count',10,1);if(count===null)throw Error('Indica cuántos coches viajan.');
  for(let i=0;i<count;i++){
   const origin=get('car_origin_'+i);if(!origin||origin.length>90)throw Error('Indica el origen del vehículo '+(i+1)+'.');
   cars.push({origin,...quoteCarMileage(get('car_km_'+i))});
  }
 }
 let flight=null;
 if(byAir){
  const from=get('flight_from'),to=get('flight_to'),out=get('flight_out'),back=get('flight_back'),event=get('event_date');
  const pax=whole('flight_pax',40,1);
  if(!Object.hasOwn(QUOTE_AIRPORTS,from)||!Object.hasOwn(QUOTE_AIRPORTS,to)||from===to)throw Error('Elige dos aeropuertos diferentes.');
  if(!/^\d{4}-\d{2}-\d{2}$/.test(out)||!/^\d{4}-\d{2}-\d{2}$/.test(back)||back<out||event&&(out>event||back<event))throw Error('La ida debe ser como máximo el día del evento y la vuelta no puede ser anterior.');
  if(pax===null)throw Error('Indica cuántas personas vuelan.');
  flight={from,to,out,back,pax,secondFareCents:get('flight_quote')?parseQuoteAmount(get('flight_quote')):null};
 }
 const catalog=lines.map(l=>l.code&&Object.hasOwn(QUOTE_ARTISTS,l.code)?QUOTE_ARTISTS[l.code]:null);
 return {transport,cars,...(byCar?{carRateCentsPerKm:QUOTE_CAR_RATE_CENTS_PER_KM}:{}),flight,lodgingArtists:whole('lodging_artists',40),technicalCrew:whole('wizard_tech',30),artistCounts:catalog};
}
let quoteDraftOwner=null,quoteDraftMemory=null,suspendedQuoteDraftOwner=null;
const QUOTE_DRAFT_TTL=12*60*60*1000;
const QUOTE_UUID=/^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
function quoteDraftKey(owner){return 'flamenco-events:staff:quote-session:v1:'+owner;}
function quoteBrowserKey(owner){return 'flamenco-events:staff:quote-browser:v1:'+owner;}
function quoteClosed(owner,id,mark=false){
 if(!owner||!QUOTE_UUID.test(id||''))return false;
 try{
  const k='flamenco-events:staff:quote-closed:v1:'+owner,raw=JSON.parse(root.localStorage.getItem(k))||{};
  const recent=Object.fromEntries(Object.entries(raw).filter(([key,at])=>QUOTE_UUID.test(key)&&Number.isFinite(at)&&Date.now()-at<=QUOTE_DRAFT_TTL).slice(-20));
  const closed=Object.hasOwn(recent,id);
  if(mark){recent[id]=Date.now();root.localStorage.setItem(k,JSON.stringify(recent));}
  return closed;
 }catch{return false;}
}
function readQuoteSnapshot(owner,shared){
 try{return JSON.parse(shared?root.localStorage.getItem(quoteBrowserKey(owner)):root.sessionStorage.getItem(quoteDraftKey(owner)));}catch{return null;}
}
function currentQuoteSnapshot(value,owner){
 return value&&value.owner===owner&&Number.isFinite(value.at)&&Date.now()-value.at<=QUOTE_DRAFT_TTL&&value.values&&typeof value.values==='object'&&!quoteClosed(owner,value.id);
}
function clearQuoteDraft(owner=quoteDraftOwner,id=null){
 if(!owner)return;
 if(quoteDraftMemory?.owner===owner&&(!id||quoteDraftMemory.id===id))quoteDraftMemory=null;
 try{const local=readQuoteSnapshot(owner,true);if(!id||local?.id===id||!local?.id)root.localStorage.removeItem(quoteBrowserKey(owner));}catch{}
 try{root.sessionStorage.removeItem(quoteDraftKey(owner));}catch{}
}
function ensureQuoteDraftId(form){
 if(!QUOTE_UUID.test(form.dataset.quoteId||''))form.dataset.quoteId=root.crypto.randomUUID();
 return form.dataset.quoteId;
}
function keepQuoteDraft(form,{touch=false}={}){
 if(!quoteDraftOwner||form.dataset.quoteOwner!==quoteDraftOwner||form.dataset.dirty!=='1')return;
 if(touch||!form.dataset.quoteUpdatedAt)form.dataset.quoteUpdatedAt=String(Date.now());
 const values=Object.fromEntries(Array.from(form.elements).filter(e=>e.name&&['INPUT','SELECT','TEXTAREA'].includes(e.tagName)&&e.type!=='hidden'&&e.type!=='submit').map(e=>[e.name,e.value]));
 const snap={owner:quoteDraftOwner,id:ensureQuoteDraftId(form),at:Number(form.dataset.quoteUpdatedAt),step:Number(form.dataset.step)||0,values};
 if(quoteClosed(quoteDraftOwner,snap.id))return;
 quoteDraftMemory=snap;
 let local=false,tab=false;
 try{const saved=readQuoteSnapshot(quoteDraftOwner,true);if(!currentQuoteSnapshot(saved,quoteDraftOwner)||saved.at<=snap.at){root.localStorage.setItem(quoteBrowserKey(quoteDraftOwner),JSON.stringify(snap));local=true;}else if(saved.id===snap.id&&saved.at===snap.at)local=true;}catch{}
 try{root.sessionStorage.setItem(quoteDraftKey(quoteDraftOwner),JSON.stringify(snap));tab=true;}catch{}
 const label=form.querySelector('[data-quote-draft-state]');if(label){
  const msg=local?'Borrador temporal guardado en este navegador.':tab?'Borrador temporal guardado en esta pestaña.':'El borrador se conserva mientras esta página siga abierta.';
  if(label.textContent!==msg)label.textContent=msg;label.hidden=false;
 }
}
function restoreQuoteDraft(form){
 if(!form||!quoteDraftOwner||form.dataset.quoteOwner===quoteDraftOwner)return;
 form.dataset.quoteOwner=quoteDraftOwner;
 const own=[quoteDraftMemory,readQuoteSnapshot(quoteDraftOwner,false)].filter(v=>currentQuoteSnapshot(v,quoteDraftOwner)).sort((a,b)=>b.at-a.at)[0];
 const shared=readQuoteSnapshot(quoteDraftOwner,true);
 const value=currentQuoteSnapshot(shared,quoteDraftOwner)&&(!own||shared.id&&shared.id===own.id&&shared.at>own.at)?shared:own;
 if(!value)return;
 if(QUOTE_UUID.test(value.id||''))form.dataset.quoteId=value.id;
 form.dataset.quoteUpdatedAt=String(value.at);
 for(const field of form.elements){
  if(!field.name||!['INPUT','SELECT','TEXTAREA'].includes(field.tagName)||field.type==='hidden'||(!Object.hasOwn(value.values,field.name)&&!(field.name==='quote_fiscal_mode'&&value.values.client_type==='Empresa')))continue;
  const raw=field.name==='quote_fiscal_mode'&&value.values.client_type==='Empresa'?'business_full_invoice':value.values[field.name];
  if(typeof raw!=='string'||raw.length>5000)continue;
  if(field.tagName==='SELECT'&&!Array.from(field.options).some(option=>option.value===raw))continue;
  field.value=raw;
 }
 QUOTE_PICKERS.forEach((key,i)=>{
  const select=form.elements[key],parent=form.elements[QUOTE_PRODUCTS[i]];
  const leaf=value.values[key],family=value.values[QUOTE_PRODUCTS[i]]||familyOfQuoteVariant(leaf);
  if(!family||!Object.hasOwn(QUOTE_PRODUCT_FAMILIES,family))return;
  parent.value=family;fillQuoteVariants(select,family);
  if(familyOfQuoteVariant(leaf)===family)select.value=leaf;
 });
 form.dataset.dirty='1';
 syncQuoteWizard(form);
 const step=Number.isInteger(value.step)?Math.max(0,Math.min(QUOTE_LAST_STEP,value.step)):0;
 quoteWizardStep(form,step,{focus:false,save:false});
 const label=form.querySelector('[data-quote-draft-state]');if(label){label.textContent='Borrador temporal recuperado en este navegador.';label.hidden=false;}
}
function saveOpenQuoteDraft(){
 const form=el('fe-commercial-dashboard')?.querySelector('form[data-quote-wizard]');
 if(form)keepQuoteDraft(form);
}
function suspendQuoteOwner(){
 if(!quoteDraftOwner)return;
 quoteIssueController?.forget(quoteDraftOwner);
 saveOpenQuoteDraft();
 suspendedQuoteDraftOwner=quoteDraftOwner;quoteDraftOwner=null;
 if(active==='presupuesto')el('fe-commercial-dashboard')?.replaceChildren();
}
function setQuoteOwner(id){
 const next=typeof id==='string'&&id?id:null,previous=quoteDraftOwner||suspendedQuoteDraftOwner;
 const host=el('fe-commercial-dashboard');
 quoteDraftOwner=next;suspendedQuoteDraftOwner=null;
 if(previous!==next&&previous){quoteIssueController?.forget(previous);clearQuoteDraft(previous);if(active==='presupuesto'&&host)host.replaceChildren();}
 if(previous!==next){quoteRates={owner:null,status:'idle',items:new Map()};openQuoteReceipt=null;}
 if(next&&active==='presupuesto'&&host){render();applyLinkedQuoteStep();void loadQuoteRates();}
}
function quoteEditorOpen(){
 return active==='presupuesto'&&!!el('fe-commercial-dashboard')?.querySelector('[data-quote-wizard],[data-quote-receipt]');
}
let quoteRates={owner:null,status:'idle',items:new Map()},openQuoteReceipt=null;
function baseQuotePrice(code){
 return code&&quoteRates.owner===quoteDraftOwner?quoteRates.items.get(code)??null:null;
}
function quoteBaseLabel(code){
 if(!code)return 'Precio de catálogo no aplicable';
 const cents=baseQuotePrice(code);
 if(cents!==null)return 'Base de catálogo: '+QUOTE_PRICE.format(cents/100);
 return quoteRates.status==='loading'?'Consultando base de catálogo…':'Base de catálogo pendiente de conexión';
}
async function loadQuoteRates({retry=false}={}){
 const owner=quoteDraftOwner;
 if(!owner||!database?.functions?.invoke||active!=='presupuesto'||quoteRates.owner===owner&&(quoteRates.status==='loading'||(quoteRates.status==='ready'||quoteRates.status==='unavailable')&&!retry))return;
 const query={owner,status:'loading',items:new Map()};quoteRates=query;
 const open=el('fe-commercial-dashboard')?.querySelector('[data-quote-wizard]');
 if(open){syncQuoteWizard(open);if(Number(open.dataset.step)===QUOTE_LAST_STEP)quoteWizardStep(open,QUOTE_LAST_STEP,{focus:false,save:false});}
 try{
  const invoke=()=>database.functions.invoke('quote-bridge',{body:{operation:'commercial_services'}});
  let ret=await invoke();
  if(quoteRates!==query||quoteDraftOwner!==owner)return;
  // Apps Script can briefly reject the read while its shared lock is busy.
  // Never retry expired sessions/permission errors or background stale forms.
  const status=ret.error?.context?.status;
  if(ret.error&&([422,429,502,503,504].includes(status)||ret.error.name==='FunctionsFetchError')){
   await new Promise(resolve=>root.setTimeout(resolve,750));
   if(quoteRates!==query||quoteDraftOwner!==owner||active!=='presupuesto'){if(quoteRates===query)query.status='idle';return;}
   ret=await invoke();
  }
  if(quoteRates!==query||quoteDraftOwner!==owner)return;
  if(ret.error||!Array.isArray(ret.data?.services))throw Error('Catálogo no disponible');
  const valid=new Set(Object.values(QUOTE_SERVICE_CODES));
  for(const p of ret.data.services){
   if(!p||!valid.has(p.code)||typeof p.base_eur!=='number'||!Number.isFinite(p.base_eur)||p.base_eur<=0||p.base_eur>10000000)continue;
   if(query.items.has(p.code))throw Error('Catálogo ambiguo');
   query.items.set(p.code,Math.round(p.base_eur*100));
  }
  query.status=query.items.size?'ready':'unavailable';
 }catch{query.items.clear();query.status='unavailable';}
 if(quoteRates===query&&quoteDraftOwner===owner){
  const form=el('fe-commercial-dashboard')?.querySelector('[data-quote-wizard]');
  if(form){syncQuoteWizard(form);if(Number(form.dataset.step)===QUOTE_LAST_STEP)quoteWizardStep(form,QUOTE_LAST_STEP,{focus:false,save:false});}
  const host=el('fe-commercial-dashboard');
  const amounts=host?.querySelector('[data-quote-receipt]')?host.querySelector('[data-fe-receipt-amount]'):null;
  if(amounts){const row=openQuoteReceipt?.created_by===owner&&openQuoteReceipt.id===amounts.dataset.feReceiptAmount?openQuoteReceipt:null;if(row)amounts.innerHTML=renderSavedQuoteAmounts(row,quoteSpecRecord(row));}
 }
}
function syncQuoteWizard(form){
 if(!form?.hasAttribute('data-quote-wizard'))return;
 const qty=Number(form.elements.wizard_services.value),altCount=Number(form.elements.wizard_options.value);
 const options=qty===1&&altCount>1,count=qty===1?altCount:qty;
 form.elements.quote_mode.value=options?'alternatives':'bundle';
 const chooseOptions=form.querySelector('[data-wiz-option-count]');chooseOptions.hidden=qty!==1;form.elements.wizard_options.disabled=qty!==1;
 form.querySelector('[data-fe-quote-mode-note]').textContent=options?'El cliente elegirá una sola opción. Cada una tiene su precio final.':'Los servicios seleccionados se incluyen en un único total.';
 const counts=[],formations=[];
 QUOTE_PICKERS.forEach((key,i)=>{
  const select=form.elements[key],parent=form.elements[QUOTE_PRODUCTS[i]],visible=i<count,slot=select.closest('.fe-quote-pick');
  const family=parent.value,hasFamily=visible&&Object.hasOwn(QUOTE_PRODUCT_FAMILIES,family);
  fillQuoteVariants(select,family);
  const selected=hasFamily&&!!select.value;
  if(selected){
   const code=QUOTE_SERVICE_CODES[select.value],composition=QUOTE_FORMATION[code];
   if(composition||select.value==='custom')formations.push((options?'Opción ':'Servicio ')+(i+1)+' · '+(code?select.value+': '+composition:'Formación a medida')+' · '+quoteBaseLabel(code));
  }
  slot.hidden=!visible;parent.disabled=!visible;parent.required=visible;select.disabled=!hasFamily;select.required=hasFamily;
  slot.querySelector('[data-quote-subproduct]').hidden=!hasFamily;
  form.querySelector('[data-fe-quote-pick-label="'+i+'"]').textContent='Producto · '+(options?'opción ':'servicio ')+(i+1);
  setQuoteControl(form.querySelector('[data-fe-quote-detail="'+i+'"]'),selected&&(options||select.value==='custom'),select.value==='custom');
  setQuoteControl(form.querySelector('[data-fe-quote-price="'+i+'"]'),options&&selected,false);
  if(visible){const code=QUOTE_SERVICE_CODES[select.value];counts.push(code&&Object.hasOwn(QUOTE_ARTISTS,code)?QUOTE_ARTISTS[code]:null);}
 });
 const standard=form.querySelector('[data-wiz-technical-standard]');
 if(standard){
  const code=count===1&&!options?QUOTE_SERVICE_CODES[form.elements[QUOTE_PICKERS[0]].value]:null;
  standard.hidden=code!=='4.1'&&code!=='4.2';
  standard.textContent=code==='4.1'?'DJ estándar: escribe «4 horas» en Artistas, pases y duración.':code==='4.2'?'Sonorización estándar: escribe «1 ubicación» en Artistas, pases y duración.':'';
 }
 const formation=form.querySelector('[data-quote-formation]');
 if(formation){
  const list=formation.querySelector('ul');formation.hidden=formations.length===0;
  const retry=formation.querySelector('[data-quote-retry-rates]');if(retry)retry.hidden=quoteRates.status!=='unavailable';
  const previous=Array.from(list.children,node=>node.textContent);
  if(previous.length!==formations.length||previous.some((value,i)=>value!==formations[i]))list.replaceChildren(...formations.map(value=>{const li=document.createElement('li');li.textContent=value;return li;}));
 }
 setQuoteControl(form.querySelector('[data-fe-quote-total]'),!options,false);
 syncQuoteFiscal(form);
 const tech=form.elements.wizard_tech.value,format=n=>n===null?'formación pendiente':n+' artista'+(n===1?'':'s')+(tech!==''?' · '+(n+Number(tech))+' menús staff orientativos':' · '+n+' menús, sin contar técnicos por confirmar');
 form.querySelector('[data-wiz-staff]').textContent=options?counts.map((n,i)=>'Opción '+(i+1)+': '+format(n)).join(' | '):'Estimación: '+format(counts.includes(null)?null:counts.reduce((a,b)=>a+b,0))+' (revisar si coinciden profesionales).';
 const t=form.elements.transport.value,hasCar=['Coche','Mixto'].includes(t),hasAir=['Avión','Mixto'].includes(t);
 const show=(attr,on)=>{const a=form.querySelector(attr);a.hidden=!on;a.disabled=!on;};
 show('[data-wiz-cars]',hasCar);show('[data-wiz-flight]',hasAir);
 const n=Number(form.elements.car_count.value),venue=form.elements.venue.value.trim();
 form.querySelectorAll('[data-quote-car]').forEach((group,i)=>{
  const on=hasCar&&i<n;group.hidden=!on;group.disabled=!on;if(!on)return;
  const get=key=>form.elements[key+'_'+i].value.trim(),origin=get('car_origin');
  const link=group.querySelector('[data-car-route]');link.hidden=!origin||!venue;
  if(!link.hidden)link.href='https://www.google.com/maps/dir/?'+new URLSearchParams({api:'1',origin,destination:venue,travelmode:'driving'});
  const cost=group.querySelector('[data-car-cost]');
  try{
   const {km,mileageCents}=quoteCarMileage(get('car_km'));
   cost.textContent=mileageCents===null?'Importe pendiente: indica los kilómetros de ida.':'Ida y vuelta: '+(km*2).toLocaleString('es-ES',{maximumFractionDigits:2})+' km · '+QUOTE_PRICE.format(mileageCents/100);
  }catch(e){cost.textContent=e.message;}
 });
 show('[data-wiz-hotel]',Number(form.elements.lodging_artists.value)>0);
}
function quoteCostPreview(spec){
 const plan=spec.plan||{},d=spec.details||{},items=[],pending=[];
 const add=(label,value,expected=false)=>{
  if(Number.isSafeInteger(value)&&value>=0)items.push({label,value});
  else if(expected)pending.push(label);
 };
 (plan.cars||[]).forEach((car,i)=>{const fixed=Object.hasOwn(car,'mileageCents');add((fixed?'Kilometraje':'Combustible')+' · vehículo '+(i+1),fixed?car.mileageCents:car.fuelCents,true);});
 if(plan.flight)add('Vuelos ida y vuelta',plan.flight.secondFareCents,true);
 add('Peajes',d.tolls);add('Alojamiento',d.hotel,plan.lodgingArtists>0);
 if(plan.lodgingArtists>0&&(!Number.isSafeInteger(d.nights)||d.nights<1))pending.push('Noches de alojamiento');
 add('Dietas',d.meals,d.meal_count>0);add('Extras',d.extras,!!d.extras_text);
 return {items,pending,knownCents:items.reduce((sum,row)=>sum+row.value,0)};
}
// Parámetros del escenario FE3 actual (IVA 21 %, reserva 30 %, retención profesional 15 %).
// Es una estimación comercial; las bases y tipos definitivos se revisan antes de emitir.
function quoteTaxEstimate(cents,mode,review){
 if(review||!Number.isSafeInteger(cents)||cents<=0)return null;
 const vatPercent=21,reservationPercent=30,withholdingPercent=15;
 function result(base,vat,withholding,total,reservation=null){
  return {base,vat,withholding,total,reservation};
 }
 if(mode==='individual_full_invoice'){
  const vat=Math.round(cents*vatPercent/100);return result(cents,vat,0,cents+vat);
 }
 if(mode==='business_full_invoice'){
  const base=Math.round(cents*100/(100-withholdingPercent));
  const withholding=Math.round(base*withholdingPercent/100),vat=Math.round(base*vatPercent/100);
  return result(base,vat,withholding,base+vat-withholding);
 }
 if(mode==='individual_reservation'){
  const approx=Math.round(cents/(1-reservationPercent*vatPercent/(100*(100+vatPercent))));
  for(let delta=-5;delta<=5;delta++){
   const total=approx+delta,reservation=Math.round(total*reservationPercent/100);
   const base=Math.round(reservation*100/(100+vatPercent)),vat=reservation-base;
   if(total-vat===cents)return result(base,vat,0,total,reservation);
  }
 }
 return null;
}
function quoteReviewNumbers(bases,costs,withWedding,billingMode,vatReview){
 const basesKnown=bases.length>0&&bases.every(v=>Number.isSafeInteger(v)&&v>=0);
 const beforeCommission=basesKnown?bases.reduce((sum,cents)=>sum+cents,0)+costs.knownCents:null;
 const weddingCents=!withWedding?0:beforeCommission!==null&&!costs.pending.length?Math.round(beforeCommission/10):null;
 const subCents=beforeCommission===null||weddingCents===null?null:beforeCommission+weddingCents;
 const taxes=!costs.pending.length?quoteTaxEstimate(subCents,billingMode,vatReview):null;
 return {weddingCents,subCents,taxes};
}
function quoteEconomicBreakdown(spec,withWedding,isReceipt=false){
 const eur=cents=>cents===null?'Por calcular':QUOTE_PRICE.format(cents/100);
 const pair=(a,b)=>'<dt>'+safe(a)+'</dt><dd>'+safe(b)+'</dd>';
 const description=l=>l.service==='custom'?l.detail:l.service+(l.detail?' · '+l.detail:'');
 const group=l=>QUOTE_PRODUCT_FAMILIES[l.productFamily]||'';
 const costs=quoteCostPreview(spec),details=spec.details||{},billing=spec.billing||{};
 const money=cents=>Number.isSafeInteger(cents)?eur(cents):'Por calcular';
 const lineLabel=l=>(group(l)?group(l)+' · ':'')+description(l);
 const pricedLines=spec.lines.map(l=>({label:lineLabel(l),cents:baseQuotePrice(l.code)}));
 function breakdown(lines,final,title){
  const {weddingCents,subCents,taxes}=quoteReviewNumbers(lines.map(l=>l.cents),costs,withWedding,billing.mode,details.vat==='review');
  const reference=taxes?.total??subCents;
  const financialDifference=title&&!costs.pending.length&&Number.isSafeInteger(final)&&reference!==null
    ?pair(taxes?'Diferencia entre la estimación y el importe indicado':'Diferencia entre el subtotal y el importe indicado',eur(final-reference)):'';
  const taxRows=taxes?(
    pair(taxes.reservation!==null?'Base imponible orientativa de la reserva':'Base imponible orientativa',eur(taxes.base))
    +pair(taxes.reservation!==null?'IVA de la reserva (21 % orientativo)':'IVA (21 % orientativo)',eur(taxes.vat))
    +(taxes.reservation!==null?pair('Reserva orientativa (incluye IVA)',eur(taxes.reservation))+pair('IVA del resto del servicio','Pendiente de revisión'): '')
    +(billing.mode==='business_full_invoice'?pair('Retención IRPF orientativa (15 %, si procede)',eur(-taxes.withholding)):'')
    +pair('Total del presupuesto (orientativo)',eur(taxes.total))
   ):pair('IVA',details.vat==='review'?'Revisar antes de emitir':'No calculado')+pair('Total del presupuesto','No disponible con los datos actuales');
  return '<dl>'+lines.map(l=>pair('Base de catálogo · '+l.label,l.cents===null?'Precio base por consultar':eur(l.cents))).join('')
   +costs.items.map(r=>pair(r.label,eur(r.value))).join('')
   +(withWedding?pair('Comisión wedding (10 %)',money(weddingCents)):'')
   +pair(costs.pending.length?'Subtotal parcial antes de impuestos' :'Subtotal conocido antes de ajustes e impuestos',money(subCents))
   +taxRows+financialDifference+(title?pair(title,money(final)):'')+'</dl>';
 }
 const pricing=spec.mode==='alternatives'
  ?spec.lines.map((l,i)=>'<h5>Opción '+(i+1)+'</h5>'+breakdown([pricedLines[i]],l.priceCents,Number.isSafeInteger(l.priceCents)?'Importe indicado de la opción '+(i+1)+' (pendiente de revisión)':null)).join('')
   +'<p class="fe-muted">Los gastos comunes se muestran en cada alternativa. El cliente elige una opción. Los precios no se suman.</p>'
  :breakdown(pricedLines,isReceipt?spec.totalCents:null,isReceipt&&Number.isSafeInteger(spec.totalCents)?'Importe indicado':null);
 const baseNote='<p class="fe-muted">'+(costs.items.length?safe('Subtotal de gastos registrados: '+eur(costs.knownCents)+'. '):'')
  +(costs.pending.length?safe('Gastos pendientes: '+costs.pending.join(', ')+'. '):'')
  +safe('El IVA y el total fiscal son orientativos según los parámetros actuales; revisa si son aplicables antes de emitir. El importe definitivo se revisa en el PDF.')+'</p>';
 const retry=spec.lines.some(l=>l.code&&baseQuotePrice(l.code)===null);
 const hint=retry?'<p class="fe-muted" role="status">'+(quoteRates.status==='loading'?'Consultando precios del catálogo…':'Falta el precio de uno o más servicios del catálogo.')+'</p>'
  +(quoteRates.status==='loading'?'':'<button type="button" class="fe-alt" data-quote-retry-rates>Volver a consultar precios</button>'):'';
 return pricing+baseNote+hint;
}
function renderSavedQuoteAmounts(record,spec){
 if(!spec||!Array.isArray(spec.lines))return '';
 const withWedding=typeof spec.wedding==='boolean'?spec.wedding:/^Comisión:\s*Sí · 10%\s*$/m.test(String(record.request_notes||''));
 return '<h4>Datos económicos</h4>'+quoteEconomicBreakdown(spec,withWedding,true);
}
function quoteSummary(d){
 const spec=collectRequestServices(d,'presupuesto').spec,plan=spec.plan||{},details=spec.details,billing=spec.billing||{};
 const val=k=>String(d.get(k)||'').trim();
 const pair=(a,b)=>'<dt>'+safe(a)+'</dt><dd>'+safe(b)+'</dd>';
 const pricing=quoteEconomicBreakdown(spec,val('commission')==='Sí · 10%');
 const routes=(plan.cars||[]).map((car,i)=>pair('Vehículo '+(i+1),car.origin+(car.km===null?' · Km pendientes':' · '+car.km+' km de ida'))).join('');
 const f=plan.flight?pair('Vuelos',plan.flight.from+' → '+plan.flight.to+' · '+plan.flight.out+' / '+plan.flight.back+' · '+plan.flight.pax+' viajeros'):'';
 const extraRows=[['Tipo de cliente',quoteClientKind(billing)],['Comisión wedding',val('commission')],['Sonido e iluminación',val('sound')],['Tarima',val('stage')],['Descripción de extras',details.extras_text],['Modalidad fiscal',QUOTE_BILLING_LABELS[billing.mode]],['IVA',details.vat?'Revisar antes de emitir':billing.mode==='individual_reservation'?'Reserva anticipada; revisar también el resto del servicio':'Según la operación, no el medio de pago'],...(billing.mode==='business_full_invoice'?[['Importe a facturar','100 % del presupuesto'],['IRPF','15 % profesional, cuando proceda y previa revisión']]:[]),['Facturación',details.invoice_details],['Condiciones',details.conditions]];
 const staff=plan.artistCounts?.length
  ?(spec.mode==='alternatives'?plan.artistCounts.map((n,i)=>'Opción '+(i+1)+': '+(n===null?'por determinar':n)).join(' · '):plan.artistCounts.includes(null)?'Por determinar':String(plan.artistCounts.reduce((a,b)=>a+b,0)))+(plan.technicalCrew!=null?' · Técnicos adicionales: '+plan.technicalCrew:''):'Por determinar';
 return '<div class="fe-quote-review-grid"><div><h4>Datos del evento</h4><dl>'+pair('Cliente',val('client_name'))+pair('Fecha',dateHuman(val('event_date')))+pair('Lugar',val('venue'))+pair('Artistas estimados',staff)+pair('Transporte',plan.transport||'Por determinar')+routes+f+pair('Artistas con alojamiento',plan.lodgingArtists??'Por determinar')+(Number.isInteger(details.nights)?pair('Noches',details.nights):'')+(val('event_description')?pair('Artistas, pases y duración',val('event_description')):'')+'</dl></div>'
  +'<div><h4>Datos económicos</h4>'+pricing
  +'<h5>Datos comerciales y condiciones</h5><dl>'+extraRows.filter(([,v])=>v).map(([k,v])=>pair(k,v)).join('')+'</dl>'+(billing.cashReview==='general_limit_reached'?'<p class="fe-fiscal-warning">El total de alguna operación llega a 1.000 €. Revisa el medio de pago antes de emitir; el límite general se aplica al total de la operación.</p>':billing.cashReview==='amount_pending'?'<p class="fe-muted">Comprueba el límite de pago en efectivo antes de emitir.</p>':'')+'</div></div>';
}
function quoteStepLink(i){return '#presupuesto/paso-'+(i+1);}
function linkedQuoteStep(){const match=root.location.hash.match(/^#presupuesto\/paso-([1-7])$/);return match?Number(match[1])-1:null;}
function applyLinkedQuoteStep(){
 const i=linkedQuoteStep(),form=el('fe-commercial-dashboard')?.querySelector('[data-quote-wizard]');
 if(i!==null&&form&&Number(form.dataset.step)!==i)quoteWizardStep(form,i,{focus:false,save:true,route:false});
}
function quoteWizardStep(form,i,{focus=true,save=true,route=true}={}){
 form.dataset.step=String(i);
 form.querySelectorAll('[data-quote-step]').forEach(s=>s.hidden=Number(s.dataset.quoteStep)!==i);
 form.closest('#fe-commercial-dashboard')?.querySelectorAll('[data-step-marker]').forEach(s=>{for(const node of [s,s.querySelector('a')].filter(Boolean)){if(Number(s.dataset.stepMarker)===i)node.setAttribute('aria-current','step');else node.removeAttribute('aria-current');}});
 form.querySelector('[data-wiz-prev]').hidden=i===0;form.querySelector('[data-wiz-next]').hidden=i===QUOTE_LAST_STEP;form.querySelector('button[type=submit]').hidden=i!==QUOTE_LAST_STEP;
 if(i===QUOTE_LAST_STEP){
  const summary=form.querySelector('[data-wiz-recap]');
  try{summary.innerHTML=quoteSummary(new FormData(form));}
  catch(e){summary.textContent=e.message;}
 }
 if(focus)form.querySelector('[data-quote-step="'+i+'"] h3')?.focus();
 if(save)keepQuoteDraft(form,{touch:true});
 if(save&&route&&root.location.hash.startsWith('#presupuesto')&&root.location.hash!==quoteStepLink(i))try{root.history.replaceState(root.history.state,'',quoteStepLink(i));}catch{}
}
function failQuoteStep(form,message){form.querySelector('#fe-action-note').textContent=message;}
function validateQuoteStep(form,i){
 const section=form.querySelector('[data-quote-step="'+i+'"]');
 for(const control of section.querySelectorAll('input,select,textarea'))if(!control.matches(':disabled')&&!control.checkValidity()){control.reportValidity();return false;}
 try{
  if(i===1){
   const d=new FormData(form),tmp=new URLSearchParams();
   for(const k of ['quote_mode','event_description',...QUOTE_PRODUCTS,...QUOTE_PICKERS,'quote_detail_0','quote_detail_1','quote_detail_2'])if(d.has(k))tmp.set(k,d.get(k));
   collectRequestServices(tmp,'presupuesto',true);
  }
  if(i===2)readWizardPlan(new FormData(form),[]);
  if(i===3||i===5){
   const data=new URLSearchParams();for(const control of section.querySelectorAll('input,select,textarea'))if(!control.matches(':disabled')&&control.name)data.set(control.name,control.value);
   collectQuoteDetails(data);
   if(i===5)collectRequestServices(new FormData(form),'presupuesto');
  }
  if(i===4){
   const d=new FormData(form), services=collectRequestServices(d,'presupuesto',true);
   if(services.spec?.mode==='bundle'&&services.spec.lines.length===1&&/^3\.[1-4]$/.test(services.spec.lines[0].code)&&
      (d.get('sound')!=='Sí'||d.get('stage')!=='Sí')){
    failQuoteStep(form,'Suite Flamenca incluye sonido y tarima en la tarifa de catálogo. Selecciona Sí en ambos para generar el presupuesto. Una configuración distinta necesita revisión.');
    return false;
   }
   for(const name of ['price','quote_amount_0','quote_amount_1','quote_amount_2']){
    const field=form.elements[name];if(!field.matches(':disabled')&&field.value.trim())parseQuoteAmount(field.value);
   }
  }
 }catch(e){failQuoteStep(form,e.message);return false;}
 return true;
}
async function handleQuoteWizardClick(e){
 const pilotButton=e.target.closest('[data-wiz-load-pilot]');
 if(pilotButton){
  const form=pilotButton.closest('[data-quote-wizard]'),owner=quoteDraftOwner;
  if(!currentIssueForm(form,owner))return;
  if(form.dataset.dirty==='1'||form.elements.client_name.value||form.elements.venue.value||form.elements.event_date.value){
   failQuoteStep(form,'No se han modificado los datos. Abre un presupuesto nuevo para cargar la prueba interna.');return;
  }
  pilotButton.disabled=true;
  try{
   const r=await database.functions.invoke('quote-bridge',{body:{operation:'commercial_issue_capabilities'}});
   if(!currentIssueForm(form,owner)||form.dataset.dirty==='1')return;
   if(r.error||r.data?.enabled!==true||r.data?.pilot!==true){failQuoteStep(form,'La prueba interna no está disponible en esta cuenta o ya ha caducado.');return;}
   const values={client_name:'PRUEBA INTERNA · SIN VALIDEZ COMERCIAL',event_date:'2027-04-15',venue:'Granada',
    wizard_services:'1',wizard_options:'1',quote_product_0:'1',event_description:'Un pase de 30 min.',
    transport:'Coche',car_count:'1',car_origin_0:'Granada',car_km_0:'0',lodging_artists:'0',
    quote_fiscal_mode:'individual_reservation',commission:'No',sound:'Sí',stage:'No'};
   for(const [k,v] of Object.entries(values))form.elements[k].value=v;
   syncQuoteWizard(form);
   form.elements.catalog_service.value='Guitarra flamenca solista';
   syncQuoteWizard(form);form.dataset.dirty='1';
   quoteWizardStep(form,QUOTE_LAST_STEP);
   failQuoteStep(form,'Datos ficticios cargados. No se ha generado ni enviado nada.');
  }catch{if(currentIssueForm(form,owner))failQuoteStep(form,'No se pudo comprobar el permiso de prueba interna.');}
  finally{pilotButton.disabled=false;}
  return;
 }
 if(e.target.closest('[data-quote-retry-rates]')){void loadQuoteRates({retry:true});return;}
 const leave=e.target.closest('[data-wiz-leave]');
 if(leave){const draft=root.document.querySelector('[data-quote-wizard][data-dirty="1"]');if(draft&&getQuoteIssueController()?.recover(quoteDraftOwner,draft.dataset.quoteId))return;if(draft){if(!root.confirm('¿Volver al panel y descartar este borrador?')){e.preventDefault();return;}draft.removeAttribute('data-dirty');quoteClosed(quoteDraftOwner,draft.dataset.quoteId,true);clearQuoteDraft(quoteDraftOwner,draft.dataset.quoteId);}return;}
 const jump=e.target.closest('[data-quote-jump]');
 if(jump){if(jump.getAttribute('aria-disabled')==='true'){e.preventDefault();return;}if(e.ctrlKey||e.metaKey||e.shiftKey||e.altKey||e.button>0)return;const target=Number(jump.dataset.quoteJump),f=jump.closest('#fe-commercial-dashboard')?.querySelector('[data-quote-wizard]');if(f&&Number.isInteger(target)&&target>=0&&target<=QUOTE_LAST_STEP){e.preventDefault();failQuoteStep(f,'');try{if(root.location.hash!==quoteStepLink(target))root.history.pushState(root.history.state,'',quoteStepLink(target));}catch{}quoteWizardStep(f,target);}return;}
 const action=e.target.closest('[data-wiz-prev],[data-wiz-next],[data-flight-copy]');if(!action)return;
 const form=action.closest('[data-quote-wizard]');if(!form)return;const i=Number(form.dataset.step);
 failQuoteStep(form,'');
 if(action.hasAttribute('data-flight-copy')){
  if(!validateQuoteStep(form,2))return;
  const info=readWizardPlan(new FormData(form),[]).flight;if(!info)return;
  const msg='Busca vuelos de ida y vuelta '+info.from+' → '+info.to+', ida '+info.out+', vuelta '+info.back+', para '+info.pax+' personas. Fecha del evento: '+form.elements.event_date.value+'. Dame el precio total de la segunda opción más barata entre itinerarios comparables que permitan llegar a tiempo. Indica horarios, equipaje, fuente y hora de consulta. No reserves.';
  try{await navigator.clipboard.writeText(msg);failQuoteStep(form,'Consulta copiada. Pégala en el chat del agente para pedir la estimación.');}
  catch{failQuoteStep(form,msg);}return;
 }
 if(action.hasAttribute('data-wiz-prev'))quoteWizardStep(form,Math.max(0,i-1));
 else if(validateQuoteStep(form,i))quoteWizardStep(form,Math.min(QUOTE_LAST_STEP,i+1));
}

function renderRequest(kind){if(kind==='presupuesto')return renderQuoteWizard();return '<h2>Nuevo '+(kind==='presupuesto'?'presupuesto':'contrato')+'</h2>'+'<form class="fe-card" data-fe-request="'+kind+'"><label>Cliente<input name="client_name" required maxlength="160" placeholder="Nombre o empresa"></label><label>Lugar<input name="venue" required maxlength="200" placeholder="Establecimiento o localidad"></label><label>Fecha del evento<input type="date" name="event_date"></label>'+(kind==='presupuesto'?renderQuoteServices():'<label>Servicio, artistas, pases y duración<textarea name="event_description" required maxlength="5000" placeholder="Formación exacta; si son varios servicios, importes separados o total único."></textarea></label>')+'<div class="fe-fields">'+(kind==='contrato'?'<label>Número de servicios<input name="service_count" type="number" min="1" max="12" value="1" required></label><label>Presentación de precios<select name="pricing_style"><option>Un único total</option><option>Separados por servicio</option><option>Por determinar</option></select></label>':'')+'<label>Tipo de cliente<select name="client_type"><option>Particular</option><option>Empresa</option></select></label><label>Comisión wedding<select name="commission"><option>No</option><option>Sí · 10%</option></select></label><label>Sonido e iluminación<select name="sound"><option>Por determinar</option><option>Sí</option><option>No</option></select></label><label>Tarima<select name="stage"><option>No</option><option>Sí</option><option>Por determinar</option></select></label><label>Transporte<select name="transport"><option>Coche</option><option>Avión</option>'+(kind==='presupuesto'?'<option>Mixto</option>':'')+'<option>Por determinar</option></select></label>'+(kind==='presupuesto'?'<label data-fe-quote-total>Precio final conjunto (€)<input name="price" inputmode="decimal" maxlength="10" placeholder="Pendiente de calcular"></label>':'<label>Importe acordado o referencia<input name="price" placeholder="Por calcular"></label><label>Número de presupuesto anterior (contratos)<input name="quote_number" placeholder="Si ya existe"></label>')+'</div>'+(kind==='presupuesto'?renderQuoteDetails():'<label>Desplazamientos, noches, dietas, extras, IVA / IRPF y condiciones<textarea name="request_notes" maxlength="3000" placeholder="Km, coches, gasolina, avión, hotel, dietas, peajes, comisión, detalles de factura..."></textarea></label>')+'<button type="submit">'+(kind==='presupuesto'?'Guardar solicitud':'Guardar y preparar WhatsApp')+'</button></form><h3>Solicitudes registradas</h3><p id="fe-action-note" role="status"></p><div class="fe-list">'+requests.filter(x=>x.kind===kind).map(renderSavedRequest).join('')+'</div>'}
// Receipt annotations on existing test drafts are presentation-only. Never use them
// to set an official status, initiate a delivery, or schedule a reminder.
const INTERNAL_PILOT_PDF_PREFIX='FE_INTERNAL_PILOT_PDF_V1 ';
function internalPilotPdf(r){
 if(r?.kind!=='presupuesto'||!/^prueba(?:\s|$)/i.test(String(r.client_name||'').trim())||!quoteSpecRecord(r)?.plan)return null;
 const matches=String(r.request_notes||'').split('\n').filter(l=>l.startsWith(INTERNAL_PILOT_PDF_PREFIX));
 if(matches.length!==1)return null;
 try{
  const x=JSON.parse(matches[0].slice(INTERNAL_PILOT_PDF_PREFIX.length));
  if(!x||!QUOTE_UUID.test(String(x.draft_id||''))||x.draft_id!==r.id||
     typeof x.file_id!=='string'||!/^[A-Za-z0-9_-]{20,100}$/.test(x.file_id)||
     typeof x.sha256!=='string'||!/^[0-9a-f]{64}$/.test(x.sha256)||
     x.internal_delivery!=='received'||!Number.isSafeInteger(x.total_cents)||x.total_cents<=0||x.total_cents>1000000000)return null;
  return {url:'https://drive.google.com/file/d/'+x.file_id+'/view',totalCents:x.total_cents};
 }catch{return null;}
}
// Historical imports are display annotations only; this list never sends or starts reminders.
const MANUAL_CANVA_PREFIX='FE_MANUAL_CANVA_IMPORT_V1 ';
function manualCanvaHistory(row){
 if(row?.kind!=='presupuesto'||row.status!=='Enviado manualmente'||typeof row.request_notes!=='string')return null;
 const lines=row.request_notes.split('\n'),first=lines[0];
 if(!first.startsWith(MANUAL_CANVA_PREFIX)||lines.slice(1).some(l=>l.startsWith(MANUAL_CANVA_PREFIX)))return null;
 try{
  const x=JSON.parse(first.slice(MANUAL_CANVA_PREFIX.length));
  const n=typeof x?.number==='number'&&Number.isSafeInteger(x.number)?String(x.number):x?.number;
  if(x?.source!=='owner_number_order'||typeof n!=='string'||!/^\d{4,9}$/.test(n)||Number(n)<1000||
    typeof x.canva_id!=='string'||!/^DA[A-Za-z0-9_-]{9,29}$/.test(x.canva_id)||
    typeof x.canva_created_at!=='string'||!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{1,3})?Z$/.test(x.canva_created_at)||
    !Number.isFinite(Date.parse(x.canva_created_at)))return null;
  return {number:n,canvaId:x.canva_id};
 }catch{return null;}
}
const canonicalQuoteNumber=n=>/^\d+$/.test(n)?n.replace(/^0+(?=\d)/,''):n;
function quoteChronology(number){
 const raw=String(number),classic=raw.match(/^(\d{3,7})(\d{2})$/),prefixed=raw.match(/^X(\d{2})-P(\d{6})$/);
 if(classic)return [Number(classic[2]),Number(classic[1])];
 if(prefixed)return [Number(prefixed[1]),Number(prefixed[2])];
 return [-1,-1];
}
function compareQuoteChronology(a,b){
 const [ay,an]=quoteChronology(a.number),[by,bn]=quoteChronology(b.number);
 return by-ay||bn-an||b.number.localeCompare(a.number,'es',{numeric:true});
}
const COMMERCIAL_QUOTE_LABELS=Object.freeze({
 ENVIADO:'Enviado',CONFIRMADO:'Confirmado',CANCELADO:'Cancelado',CERRADO:'Contrato solicitado',PENDIENTE_ENVIO:'Pendiente de envío'
});
const SENT_QUOTE_EDITABLE=Object.freeze(['ENVIADO','CONFIRMADO','CANCELADO']);
const GENERATED_QUOTE_TRANSITIONS=Object.freeze({
 PENDIENTE_ENVIO:Object.freeze(['ENVIADO','CANCELADO']),
 ENVIADO:Object.freeze(['CONFIRMADO','CANCELADO']),
 CONFIRMADO:Object.freeze(['CANCELADO'])
});
function generatedQuoteState(row){
 const generated=typeof row?.generated_at==='string'&&Number.isFinite(Date.parse(row.generated_at));
 return generated&&row.is_test===false&&typeof row.pdf_url==='string'&&
  /^https:\/\/drive\.google\.com\/file\/d\/[A-Za-z0-9_-]{20,100}\/view$/.test(row.pdf_url);
}
function sentQuotePanelState(row){
 const status=row?.panel_status,at=row?.panel_status_changed_at;
 if(status===null&&at===null)return {status:'ENVIADO',at:''};
 return SENT_QUOTE_EDITABLE.includes(status)&&typeof at==='string'&&Number.isFinite(Date.parse(at))?{status,at}:null;
}
function compactQuoteRow(number,url,status,trial=false,edit=null){
 const options=trial?[[status,status]]:edit?.source==='generated'?
  [status,...(GENERATED_QUOTE_TRANSITIONS[status]||[])].map(value=>[value,COMMERCIAL_QUOTE_LABELS[value]]):
  [['ENVIADO','Enviado'],['CONFIRMADO','Confirmado'],['CANCELADO','Cancelado']];
 if(!trial&&!options.some(([value])=>value===status))options.unshift([status,COMMERCIAL_QUOTE_LABELS[status]]);
 const label=trial?'Estado de la prueba interna':'Estado del presupuesto '+number;
 return '<li class="fe-compact-quote-row"><span class="fe-compact-quote-number">'+
  (docLink(url,number)||safe(number))+'</span><select class="fe-compact-quote-status" aria-label="'+safe(label)+'"'+
  (edit?' data-fe-sent-source="'+safe(edit.source)+'" data-fe-sent-key="'+safe(edit.key)+'" data-fe-sent-at="'+safe(edit.at)+'" data-fe-sent-current="'+safe(status)+'"':' disabled')+'>'+
  options.map(([value,name])=>'<option value="'+safe(value)+'"'+(value===status?' selected':'')+'>'+safe(name)+'</option>').join('')+
  '</select></li>';
}
function renderInternalPilotPdfs(rows){
 const used=new Set();
 const html=rows.map(r=>{
  const pdf=internalPilotPdf(r);if(!pdf||used.has(pdf.url))return '';used.add(pdf.url);
  // A test draft has no verified official quote number.
  return compactQuoteRow('Prueba interna',pdf.url,'Copia interna recibida',true);
 }).join('');
 return html?'<section aria-labelledby="fe-internal-pilots-title"><h3 id="fe-internal-pilots-title">Pruebas internas</h3><ul class="fe-compact-quote-list">'+html+'</ul></section>':'';
}
function renderSent(){
 const latest=new Map();
 for(const x of quotes){
  const n=String(x.quote_number??'').trim();
  if(x.is_test||!n||!Object.hasOwn(COMMERCIAL_QUOTE_LABELS,x.commercial_status)||!Number.isInteger(x.revision)||x.source_key!==n+'-v'+x.revision)continue;
  const key=canonicalQuoteNumber(n),prev=latest.get(key);if(!prev||x.revision>prev.revision)latest.set(key,{...x,number:n});
 }
 const rows=[...latest.values()].map(q=>{
  if(q.generated_at!=null){
   const edit=generatedQuoteState(q)&&GENERATED_QUOTE_TRANSITIONS[q.commercial_status]?.length?
    {source:'generated',key:q.source_key,at:''}:null;
   return {...q,edit};
  }
  const state=q.commercial_status==='ENVIADO'?sentQuotePanelState(q):null;
  return state?{...q,commercial_status:state.status,edit:{source:'followup',key:q.source_key,at:state.at}}:q;
 });
 const included=new Set(latest.keys()),canvaIds=new Set();
 const historical=manualCanvaRows.map(row=>{const parsed=manualCanvaHistory(row);return parsed?{...parsed,row}:null;}).filter(Boolean).sort(compareQuoteChronology);
 for(const item of historical){
  const n=canonicalQuoteNumber(item.number);if(included.has(n)||canvaIds.has(item.canvaId))continue;
  included.add(n);canvaIds.add(item.canvaId);
  // No guessed Canva URL; this record is proof of manual follow-up, not a document permission.
  const state=typeof item.row.id==='string'&&/^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/.test(item.row.id)?sentQuotePanelState(item.row):null;
  rows.push({number:item.number,pdf_url:'',commercial_status:state?.status||'ENVIADO',edit:state?{source:'canva',key:item.row.id,at:state.at}:null});
 }
 const markup=rows.sort(compareQuoteChronology).map(x=>compactQuoteRow(x.number,x.pdf_url,x.commercial_status,false,x.edit)).join('');
 return '<h2>Presupuestos enviados</h2>'+(markup?
  '<div id="fe-compact-status-note" class="fe-muted" role="status" aria-live="polite"></div><ul class="fe-compact-quote-list">'+markup+'</ul>':
  '<p>No constan presupuestos sincronizados en el seguimiento comercial.</p>')+renderInternalPilotPdfs(requests);
}
async function saveSentQuoteStatus(e){
 const select=e.target.closest('select[data-fe-sent-key]');
 if(!select||select.disabled||!actor||!database||!['admin','sales'].includes(role))return;
 const {feSentKey:key,feSentSource:source,feSentAt:at,feSentCurrent:previous}=select.dataset;
 const next=select.value,owner=actor.id;
 if(next===previous)return;
 const generated=source==='generated';
 const valid=generated?GENERATED_QUOTE_TRANSITIONS[previous]?.includes?.(next):SENT_QUOTE_EDITABLE.includes(next)&&SENT_QUOTE_EDITABLE.includes(previous);
 if(!valid){select.value=previous;return;}
 if(generated&&next==='ENVIADO'&&!root.confirm('Marca Enviado solo si ya entregaste el PDF al cliente. Esta acción no manda ningún mensaje. ¿Confirmas que ya lo enviaste?')){select.value=previous;return;}
 const feedback=(message)=>{const note=el('fe-compact-status-note');if(active==='enviados'&&actor?.id===owner&&note)note.textContent=message;};
 select.disabled=true;feedback('Guardando estado…');
 try{
  if(generated){
   const row=quotes.find(q=>q.source_key===key);
   if(!generatedQuoteState(row)||row.commercial_status!==previous)throw Error('Local commercial state did not match');
   const result=await database.rpc('set_commercial_quote_status',{p_source_key:key,p_expected:previous,p_next:next});
   if(actor?.id!==owner)return;
   const saved=result?.data?.[0];
   if(result?.error||saved?.commercial_status!==next||(next==='ENVIADO'&&
      (typeof saved.sent_at!=='string'||!Number.isFinite(Date.parse(saved.sent_at)))))throw Error('Commercial state not confirmed');
   row.commercial_status=saved.commercial_status;
   if(active==='enviados')render();
   feedback('Estado guardado: '+COMMERCIAL_QUOTE_LABELS[next]+'.');
   return;
  }
  const result=await database.rpc('set_sent_quote_panel_status',{p_source:source,p_key:key,p_expected_at:at||null,p_next:next});
  if(actor?.id!==owner)return;
  if(result?.error)throw result.error;
  const saved=result?.data?.[0],state=sentQuotePanelState(saved);
  if(!state||!state.at||state.status!==next){
   select.value=previous;
   feedback('El estado cambió en otra sesión o ya no está disponible. Recarga antes de volver a intentarlo.');
   return;
  }
  const row=source==='followup'?quotes.find(q=>q.source_key===key):manualCanvaRows.find(d=>d.id===key);
  if(row){row.panel_status=saved.panel_status;row.panel_status_changed_at=saved.panel_status_changed_at;}
  if(select.isConnected){select.dataset.feSentAt=state.at;select.dataset.feSentCurrent=next;select.value=next;}
  else if(active==='enviados')render();
  feedback('Estado guardado: '+COMMERCIAL_QUOTE_LABELS[next]+'.');
 }catch{
  select.value=previous;
  feedback('No se pudo verificar el cambio. Recarga para consultar el estado guardado.');
 }finally{if(select.isConnected)select.disabled=false;}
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
async function offerQuotePilot(form){
 const owner=quoteDraftOwner,button=form?.querySelector('[data-wiz-load-pilot]');
 if(!button||!owner||actor?.id!==owner||!database?.functions?.invoke||form.dataset.pilotChecked===owner)return;
 form.dataset.pilotChecked=owner;
 try{
  const result=await database.functions.invoke('quote-bridge',{body:{operation:'commercial_issue_capabilities'}});
  if(!currentIssueForm(form,owner))return;
  button.hidden=result.error||result.data?.enabled!==true||result.data?.pilot!==true;
 }catch{if(currentIssueForm(form,owner))delete form.dataset.pilotChecked;}
}
function render(){const host=el('fe-commercial-dashboard');if(!host)return;host.parentElement.dataset.feCommercialSection=active;if(active==='inicio')host.innerHTML=renderCalendar();if(active==='fechas')host.innerHTML=renderClosed();if(active==='presupuesto'){
 const open=host.querySelector('form[data-quote-wizard]');
 if(open){restoreQuoteDraft(open);drawQuoteIssue(open);void offerQuotePilot(open);return;} // Server refreshes must not rebuild the editor.
 if(host.querySelector('[data-quote-receipt]'))return;
 host.innerHTML=renderRequest(active);const form=host.querySelector('form[data-quote-wizard]');syncQuoteWizard(form);restoreQuoteDraft(form);drawQuoteIssue(form);void offerQuotePilot(form);
 }else if(active==='contrato'){host.innerHTML=renderRequest(active);}if(active==='enviados')host.innerHTML=renderSent();if(active==='clientes')host.innerHTML=renderClients();if(active==='bodas')host.innerHTML=renderBodas();if(active==='otras')host.innerHTML='<h2>Funciones adicionales</h2><p class="fe-muted">Acceso al sistema previo de solicitudes, mensajes, tareas, avisos, cambios solicitados y herramientas auxiliares. Este apartado mantiene los controles existentes.</p>';}
let quoteIssueController=null;
function getQuoteIssueController(){
 const lib=root.FECommercialQuoteIssue;if(!lib||!database?.functions?.invoke)return null;
 if(!quoteIssueController)quoteIssueController=lib.create(
  body=>database.functions.invoke('quote-bridge',{body}),
  (owner,id,phase)=>{
   const available=[];
   for(const name of ['localStorage','sessionStorage'])try{available.push(root[name]);}catch{}
   return lib.marker(available,owner,id,phase);
  });
 return quoteIssueController;
}
function currentIssueForm(form,owner){
 return active==='presupuesto'&&form?.isConnected&&owner===quoteDraftOwner&&owner===actor?.id&&form.dataset.quoteOwner===owner;
}
function quoteIssueMessage(state){
 if(state.phase==='awaiting_release')return 'Importe revisado. Este borrador todavía no está autorizado para emisión real. Volver a revisar no genera ni envía nada.';
 const out=state.receipt;
 if(state.phase==='reviewing')return 'Guardando el borrador y verificando el importe. Aún no se ha solicitado ningún PDF.';
 if(state.phase==='review_ready'&&state.pilot)return 'Prueba interna sin validez comercial. La confirmación crea un PDF marcado en Drive y manda una sola copia al grupo interno. No se envía al cliente.';
 if(state.phase==='review_ready')return 'El servidor ha verificado el importe. Confirma la creación del PDF en Drive y una única copia al grupo interno de WhatsApp. No se envía al cliente.';
 if(state.phase==='review_failed')return 'No se pudo verificar la revisión. El borrador se conserva y no se solicitó la generación del PDF.';
 if(state.phase==='issuing')return 'Generando el PDF y comprobando la copia interna. No repitas la confirmación.';
 if(state.phase==='checking_status')return 'Consultando el estado registrado sin generar ni reenviar nada…';
 if(state.phase==='status_only')return 'Este borrador ya entró en el flujo de revisión o confirmación. Consulta su estado antes de seguir.';
 if(state.phase==='status_failed'||state.phase==='uncertain')return 'No se pudo verificar el resultado. No se volverá a generar ni enviar automáticamente; consulta el estado.';
 if(!out)return '';
 const pdf=out.state==='ready'?'El PDF está guardado en Drive.':out.state==='pending'?'La operación sigue pendiente.':'La operación requiere revisión.';
 const wa=out.delivery==='accepted'?'WhatsApp aceptó la copia interna; no confirma que se haya entregado.':out.delivery==='uncertain'?'WhatsApp no confirmó la aceptación de la copia. No se reenviará automáticamente.':'No consta que se haya iniciado el envío a WhatsApp.';
 return pdf+' '+wa;
}
function drawQuoteIssue(form,forceFocus=false){
 const owner=quoteDraftOwner,id=form?.dataset.quoteId,controller=getQuoteIssueController();
 if(!form||!owner||form.dataset.quoteOwner!==owner||!controller||!QUOTE_UUID.test(id||''))return;
 const state=controller.recover(owner,id);if(!state)return;
 const host=form.closest('#fe-commercial-dashboard');if(!host)return;
 form.hidden=true;
 for(const jump of host.querySelectorAll('[data-quote-jump]')){jump.setAttribute('aria-disabled','true');jump.tabIndex=-1;}
 let pane=host.querySelector('[data-quote-issue-panel]');
 if(!pane){pane=root.document.createElement('section');pane.className='fe-card fe-quote-issue';pane.setAttribute('data-quote-issue-panel','');form.after(pane);}
 const statusOnly=['result','status_only','review_failed','status_failed','uncertain'].includes(state.phase);
 const approval=state.phase==='review_ready'&&state.quote;
 const retryReview=controller.canRetryReview?.(owner,id)===true;
 const complete=state.phase==='result'&&state.receipt?.state==='ready'&&state.receipt.delivery==='accepted';
 pane.innerHTML='<h3 tabindex="-1">'+(approval?(state.pilot?'Revisa el importe de la prueba interna':'Revisa el importe oficial del PDF'):(state.pilot||state.receipt?.pilot?'Estado de la prueba interna':'Estado del presupuesto'))+'</h3>'+
  ((approval||state.phase==='awaiting_release')&&state.quote?'<p><strong>'+safe(QUOTE_PRICE.format(state.quote.total/100))+'</strong></p>':'')+
  '<p role="status">'+safe(quoteIssueMessage(state))+'</p>'+
  (state.receipt?.url?docLink(state.receipt.url,'Abrir PDF en Drive'):'')+
  (approval?'<p><button type="button" data-quote-issue-confirm>'+(state.pilot?'Confirmar prueba interna':'Confirmar y enviar copia interna')+'</button></p>':'')+
  (retryReview?'<p><button type="button" data-quote-issue-retry>'+(state.pilot||state.receipt?.pilot||/^PRUEBA INTERNA/i.test(String(form.elements.namedItem('client_name')?.value||''))?'Volver a revisar esta prueba':'Volver a revisar este presupuesto')+'</button></p>':'')+
  (statusOnly&&!complete?'<p><button type="button" class="fe-alt" data-quote-issue-status>Consultar estado</button></p>':'');
 if(forceFocus)pane.querySelector('h3')?.focus();
 if(complete&&!quoteClosed(owner,id)){
  form.removeAttribute('data-dirty');quoteClosed(owner,id,true);clearQuoteDraft(owner,id);
 }
}
async function startQuoteIssue(form,record){
 const owner=quoteDraftOwner,controller=getQuoteIssueController();
 if(!controller)return {phase:'legacy',reason:'unavailable'};
 if(!currentIssueForm(form,owner))return {phase:'unavailable'};
 // Preserve the unsent browser draft before any privileged review or confirmation request.
 form.dataset.dirty='1';keepQuoteDraft(form,{touch:true});
 failQuoteStep(form,'Comprobando si se puede generar este presupuesto sin enviarlo aún…');
 const state=await controller.start({owner,id:record.id,row:record,active:()=>currentIssueForm(form,owner),onReviewing:()=>drawQuoteIssue(form,true)});
 if(!currentIssueForm(form,owner))return {phase:'unavailable'};
 if(state.phase==='invalid_form')failQuoteStep(form,'Revisa el cliente, la fecha y el servicio o acorta la descripción y las notas. El borrador se conserva y no se ha solicitado generar ningún PDF.');
 else if(state.phase==='unavailable')failQuoteStep(form,'No se pudo comprobar el flujo de generación. El borrador se conserva y no se ha solicitado crear ni enviar un PDF.');
 else if(state.phase!=='legacy')drawQuoteIssue(form,true);
 return state;
}
async function handleQuoteIssueClick(event){
 const target=event.target.closest('[data-quote-issue-confirm],[data-quote-issue-status],[data-quote-issue-retry]');if(!target)return;
 event.preventDefault();
 const form=target.closest('#fe-commercial-dashboard')?.querySelector('[data-quote-wizard]'),owner=quoteDraftOwner;
 if(!currentIssueForm(form,owner))return;
 const controller=getQuoteIssueController(),id=form.dataset.quoteId;
 if(!controller||!QUOTE_UUID.test(id||''))return;
 const action=target.hasAttribute('data-quote-issue-confirm')?'confirm':'readStatus';
 const active=()=>currentIssueForm(form,owner);
 let done;
 if(target.hasAttribute('data-quote-issue-retry')){
  if(!controller.canRetryReview?.(owner,id))return;
  const d=new FormData(form),services=collectRequestServices(d,form.dataset.feRequest);
  const row={client_name:String(d.get('client_name')||'').trim(),venue:String(d.get('venue')||'').trim(),
   event_date:d.get('event_date')||null,event_description:services.description,request_notes:requestNotes(d,services)};
  done=controller.retryReview({owner,id,row,active});
 }else done=controller[action](owner,id,active);
 drawQuoteIssue(form);
 await done;
 if(currentIssueForm(form,owner))drawQuoteIssue(form,true);
}
async function persistQuoteRequest(record,wizard){
 const table='commercial_document_requests';
 const result=await database.from(table).insert(record).select('*').single();
 if(!result.error)return result;
 if(!wizard||result.error.code!=='23505')throw result.error;
 const existing=await database.from(table).select('*').eq('id',record.id).eq('created_by',record.created_by).maybeSingle();
 if(existing.error||!existing.data||!['id','kind','client_name','venue','event_date','event_description','request_notes','created_by'].every(k=>(existing.data[k]??null)===(record[k]??null)))throw Error('Este borrador ya se confirmó con otros datos. No se ha registrado otro presupuesto.');
 return existing;
}
async function onSubmit(e){const form=e.target.closest('[data-fe-request],[data-fe-event],[data-fe-upload-event],[data-fe-upload-ledger],[data-fe-assign-event],[data-fe-assign-ledger],[data-fe-add-artist]');if(!form)return;e.preventDefault();
 if(form.hasAttribute('data-quote-wizard')){
  const i=Number(form.dataset.step);if(i!==QUOTE_LAST_STEP){if(validateQuoteStep(form,i))quoteWizardStep(form,i+1);return;}
  for(let k=0;k<QUOTE_STEPS.length;k++){const section=form.querySelector('[data-quote-step="'+k+'"]');const invalid=section.querySelector(':invalid:not(:disabled)');if(invalid){quoteWizardStep(form,k);invalid.reportValidity();return;}}
  for(let k=0;k<QUOTE_LAST_STEP;k++){if(!validateQuoteStep(form,k)){quoteWizardStep(form,k);return;}}
 }
 const button=form.querySelector('button[type=submit]');if(button.disabled)return;button.disabled=true;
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
if(form.dataset.feRequest){let fallbackReason='';const d=new FormData(form),services=collectRequestServices(d,form.dataset.feRequest);const record={kind:form.dataset.feRequest,client_name:String(d.get('client_name')||'').trim(),venue:String(d.get('venue')||'').trim(),event_date:d.get('event_date')||null,event_description:services.description,request_notes:requestNotes(d,services),created_by:actor.id};const wizard=form.hasAttribute('data-quote-wizard');if(wizard&&(!quoteDraftOwner||form.dataset.quoteOwner!==quoteDraftOwner||actor.id!==quoteDraftOwner))throw Error('Restablece la sesión del equipo antes de confirmar.');if(wizard){record.id=ensureQuoteDraftId(form);if(quoteClosed(quoteDraftOwner,record.id))throw Error('Este borrador ya se cerró en otra pestaña. No se ha registrado otro presupuesto.');const issue=await startQuoteIssue(form,record);if(issue.phase!=='legacy')return;fallbackReason=issue.reason;}const result=await persistQuoteRequest(record,wizard);if(wizard&&form.dataset.quoteOwner!==quoteDraftOwner)return;if(wizard){form.removeAttribute('data-dirty');quoteClosed(quoteDraftOwner,record.id,true);clearQuoteDraft(quoteDraftOwner,record.id);}requests=requests.filter(r=>r.id!==result.data.id);requests.unshift(result.data);if(wizard){openQuoteReceipt=result.data;el('fe-commercial-dashboard').innerHTML='<div class="fe-quote-head" data-quote-receipt><a href="#inicio">‹ Volver al Panel Comercial</a><h2>Presupuesto guardado</h2><p>Solo borrador. '+(fallbackReason==='pilot_only'?'Solo está disponible una prueba interna identificada como tal. ':fallbackReason==='unsupported'?'Este formato todavía no admite generación automática. ':'La generación automática no está disponible. ')+'No se ha generado ni enviado ningún PDF.</p></div>'+renderSavedRequest(result.data)+'<button type="button" data-wiz-new>Crear otro presupuesto</button>';el('fe-commercial-dashboard').querySelector('[data-wiz-new]').addEventListener('click',()=>{openQuoteReceipt=null;el('fe-commercial-dashboard').replaceChildren();render();},{once:true});return;}render();const n=el('fe-action-note');if(n)n.textContent=usesLegacyQuote(result.data||record)?'Solicitud guardada. Ningún documento se ha enviado automáticamente.':'Borrador guardado. Este formato se generará cuando esté lista la nueva plantilla; no se ha enviado nada.';return}
if(form.dataset.feEvent){const id=form.dataset.feEvent,ev=clientEvents.find(x=>x.id===id);if(!ev)return;const d=new FormData(form);const fields={};for(const k of ['repertoire','wardrobe','schedule_notes','onsite_contact'])fields[k]=String(d.get(k)||'').trim();const result=await database.from('events').update(fields).eq('id',id).select('id,repertoire,wardrobe,schedule_notes,onsite_contact').single();if(result.error)throw result.error;Object.assign(ev,result.data);render();const n=el('fe-update-feedback');if(n)n.textContent='Cambios guardados correctamente. Revisa los datos antes de comunicárselos al cliente.'}}
catch(error){const n=form.querySelector('.fe-artist-feedback')||form.querySelector('.fe-upload-feedback')||el('fe-update-feedback')||el('fe-action-note');if(n)n.textContent='Error al guardar: '+(error.message||'Error de conexión');else alert('No se pudo guardar: '+error.message)}
finally{button.disabled=false}
}
async function load(a,r,contacts=[]){clearAccountLinks();const lookup=lookupEpoch;actor=a;role=r;reviewContacts=contacts;if(!database||!a||!['admin','sales'].includes(r))return;const results=await Promise.all([
database.from('accounts_event_catalog').select('year,source_row,event_date,venue,client_label,schedule,quote_number,source_link,quotation_url,contract_url,account_values').in('year',[2026,2027]).limit(1000),
database.from('fe_quote_followups').select('source_key,quote_number,revision,commercial_status,pdf_url,is_test,panel_status,panel_status_changed_at,generated_at').order('synced_at',{ascending:false}).limit(1000),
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
database.from('accounts_year_catalog').select('year,source_url').in('year',[2026,2027]),
database.from('commercial_document_requests').select('id,kind,status,request_notes,panel_status,panel_status_changed_at').eq('kind','presupuesto').eq('status','Enviado manualmente').like('request_notes',MANUAL_CANVA_PREFIX+'%').order('created_at',{ascending:false}).limit(500)
]);if(lookup!==lookupEpoch)return;
for(const item of results[15].data||[]){const yr=Number(item.year),link=accountsSourceUrl(yr,item.source_url);if(link)accountSources.set(yr,link);}
const names=['fechas','presupuestos','clientes','solicitudes','tareas cliente','pagos cliente','contratos cliente','cambios cliente','mensajes cliente','documentos cliente','adjuntos comerciales','catálogo de artistas','asignaciones de artistas','costes individuales verificados','referencias de presupuestos','enlaces a las cuentas','histórico manual de Canva'];const errors=[];results.forEach((x,i)=>{if(x.error)errors.push(names[i]+': '+x.error.message)});
closed=results[0].data||[];quotes=results[1].data||[];clientEvents=results[2].data||[];requests=results[3].data||[];portalTasks=results[4].data||[];portalPayments=results[5].data||[];portalContracts=results[6].data||[];portalChanges=results[7].data||[];portalMessages=results[8].data||[];portalDocuments=results[9].data||[];attachments=results[10].data||[];artistRoster=results[11].data||[];artistAssignments=results[12].data||[];verifiedArtistFees=results[13].data||[];quoteTerms=results[14].data||[];manualCanvaRows=results[16].data||[];
const info=el('fe-commercial-alert');if(info)info.textContent=errors.length?'No se pudieron consultar algunos datos: '+errors.join(' | '):'';
render();
}
function openLedger(year,sourceRow){
 yearClosed=Number(year);active='fechas';visible('fechas');el('fe-commercial-dashboard').hidden=false;el('fe-old-extras').hidden=true;render();
 const form=[...document.querySelectorAll('[data-fe-assign-ledger]')].find(x=>x.dataset.feAssignLedger===year+'-'+sourceRow);
 if(form){const panel=form.closest('details');if(panel)panel.open=true;panel.scrollIntoView({behavior:'smooth',block:'center'});}
}
root.FECommercialDashboard={init,load,openLedger,clearAccountLinks,setQuoteOwner,suspendQuoteOwner,quoteEditorOpen,saveOpenQuoteDraft};
})(window);
