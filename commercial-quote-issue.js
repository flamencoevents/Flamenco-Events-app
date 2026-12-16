/* Client controller for staff-only quote review and explicit issuance. No startup or background operations. */
(function(root){
'use strict';
const UUID=/^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i;
const PILOT_MARK='PRUEBA INTERNA · SIN VALIDEZ COMERCIAL';
const capsOp='commercial_issue_capabilities',reviewOp='commercial_issue_review',issueOp='commercial_issue_quote',statusOp='commercial_issue_status';
const keys=['client_name','venue','event_date','event_description','request_notes'];
const max=[160,200,10,5000,3000];
const cents=x=>Number.isSafeInteger(x)&&x>=1&&x<=999999999;
/* Keep this shape-only gate in sync with the private native review. It grants no issuance. */
function pilotForm(row){
 const prefix='FE_QUOTE_SPEC_V1 ';
 if(typeof row?.request_notes!=='string'||typeof row.event_description!=='string'||
    typeof row.client_name!=='string'||typeof row.venue!=='string'||
    row.client_name.length>65||row.venue.length>100||/[\x00-\x1f\x7f]/.test(row.client_name+row.venue))return false;
 const notes=row.request_notes.split('\n');
 if(!notes[0].startsWith(prefix)||notes.slice(1).some(l=>l.startsWith(prefix)))return false;
 let spec;try{spec=JSON.parse(notes[0].slice(prefix.length));}catch{return false;}
 const line=spec?.lines?.[0], services={"1.1":"Guitarra flamenca solista","1.2":"Dúo instrumental flamenco","1.3":"Trío instrumental flamenco","1.4":"Cuarteto instrumental flamenco","2.1":"Dúo Son del Alma","2.2":"Trío Son del Alma","2.3":"Grupo Son del Alma","2.4":"Banda Son del Alma","3.1":"Cuadro de baile Suite Flamenca I","3.2":"Cuadro de baile Suite Flamenca II","3.3":"Cuadro de baile Suite Flamenca III","3.4":"Cuadro de baile Suite Flamenca IV","4.1":"DJ para barra libre","4.2":"Sonorización"};
 const name=Object.prototype.hasOwnProperty.call(services,line?.code)?services[line.code]:'';
 const stage=typeof line?.code==='string'&&/^3\.[1-4]$/.test(line.code)?'Sí':'No';
 const plan=spec?.plan,d=spec?.details;
 if(spec?.mode!=='bundle'||!Array.isArray(spec.lines)||spec.lines.length!==1||!name||line.service!==name||
    line.detail!==''||line.priceCents!==null||spec.totalCents!==null||spec.billing?.mode!=='individual_reservation'||
    !d||typeof d!=='object'||Array.isArray(d)||Object.keys(d).some(k=>!['tolls','nights','hotel','meal_count','meals'].includes(k))||
    !plan||plan.transport!=='Coche'||plan.flight!==null||plan.carRateCentsPerKm!==16||
    (plan.technicalCrew!==null&&plan.technicalCrew!==0)||!Array.isArray(plan.cars)||!plan.cars.length||plan.cars.length>10)
  return false;
 for(const car of plan.cars){
  if(typeof car?.origin!=='string'||car.origin!==car.origin.trim()||!car.origin||car.origin.length>90||/[\x00-\x1f\x7f]/.test(car.origin)||
     typeof car.km!=='number'||car.km<0||car.km>9999||!/^\d{1,4}(?:\.\d{1,2})?$/.test(String(car.km))||
     car.mileageCents!==Math.round(Math.round(car.km*100)*32/100))return false;
 }
 for(const v of [d.tolls,d.hotel,d.meals])if(v!==undefined&&(!Number.isSafeInteger(v)||v<0||v>999999999))return false;
 for(const [v,max] of [[plan.lodgingArtists,40],[d.nights,99],[d.meal_count,99999]])
  if(v!=null&&(!Number.isSafeInteger(v)||v<0||v>max))return false;
 if((plan.lodgingArtists>0&&(!(d.nights>0)||d.hotel===undefined))||
    (!(plan.lodgingArtists>0)&&(d.nights>0||d.hotel>0))||
    (d.meal_count>0&&d.meals===undefined)||(d.meal_count===0&&d.meals>0))return false;
 if(notes[1]!=='Número de servicios: 1'||notes[2]!=='Presentación de precios: Un único total'||
    notes[3]!=='Tipo de cliente: Particular'||notes[4]!=='Modalidad fiscal: Particular · reserva con IVA'||
    !['Comisión: No','Comisión: Sí · 10%'].includes(notes[5])||
    notes[6]!=='Sonido: Sí'||notes[7]!=='Tarima: '+stage||notes[8]!=='Transporte: Coche'||
    notes[9]?.trimEnd()!=='Importe referencia:'||
    notes.slice(10).some(l=>!/^(?:Peajes \(€\)|Noches de hotel|Alojamiento \(€\)|Número de dietas|Dietas \(€\)):\s+[^\r\n]+$/.test(l)))
  return false;
 const heading='Servicio 1: '+name+'\nDetalles de formación, pases y duración: ';
 if(!row.event_description.startsWith(heading))return false;
 const serviceDetail=row.event_description.slice(heading.length);
 if(line.code==='4.1'||line.code==='4.2')return serviceDetail===(line.code==='4.1'?'4 horas':'1 ubicación');
 const m=/^(1|2|3|un|uno|dos|tres)\s+(pase|pases)\s+de\s+(\d{1,3})\s*(?:min\.?|minutos?)\.?$/i.exec(serviceDetail);
 return !!m&&+m[3]>=1&&+m[3]<=180&&(/^(?:1|un|uno)$/i.test(m[1]))===(m[2].toLowerCase()==='pase');
}
function freezeForm(row){
 if(!row||!keys.every(k=>typeof row[k]==='string'))return null;
 const form=Object.fromEntries(keys.map(k=>[k,row[k].trim()]));
 if(!keys.every((k,i)=>form[k].length<=max[i]&&!/[\x00-\x08\x0b\x0c\x0e-\x1f\x7f]/.test(form[k]))||
    !/^\d{4}-\d{2}-\d{2}$/.test(form.event_date)||form.client_name.length<2||form.venue.length<2||
    !form.event_description||!form.request_notes.startsWith('FE_QUOTE_SPEC_V1 ')||
    new TextEncoder().encode(JSON.stringify(form)).length>5400)return null;
 return Object.freeze(form);
}
function parseReview(data,id){
 if(data?.request_id!==id||data.currency!=='EUR'||!cents(data.reviewed_total_cents)||
    (data.pilot!==undefined&&data.pilot!==true)||(data.scoped_real!==undefined&&data.scoped_real!==true)||
    (!!data.pilot&&!!data.scoped_real))return null;
 if(data.awaiting_release===true)
  return data.scoped_real===true&&data.confirmation_ticket===undefined?{total:data.reviewed_total_cents,scopedReal:true,awaitingRelease:true}:null;
 if(typeof data.confirmation_ticket!=='string'||!/^[A-Za-z0-9_.-]{16,512}$/.test(data.confirmation_ticket))return null;
 return {total:data.reviewed_total_cents,ticket:data.confirmation_ticket,...(data.pilot?{pilot:true}:{}),...(data.scoped_real?{scopedReal:true}:{})};
}
function receipt(data,id){
 if(data?.request_id!==id||!['pending','ready','review'].includes(data.state)||!['not_started','accepted','uncertain'].includes(data.delivery))return null;
 let url='';
 if(typeof data.pdf_url==='string'&&/^https:\/\/drive\.google\.com\/file\/d\/[A-Za-z0-9_-]{20,100}\/view(?:\?resourcekey=[A-Za-z0-9_-]{1,160})?$/.test(data.pdf_url))url=data.pdf_url;
 if((data.state==='ready'&&!url)||(data.delivery==='accepted'&&!url)||(data.pdf_url&&!url))return null;
 if(data.pilot!==undefined&&data.pilot!==true)return null;
 return {state:data.state,delivery:data.delivery,url,...(data.pilot?{pilot:true}:{})};
}
function markerKey(owner,id){return 'flamenco-events:staff:quote-issue-state:v1:'+owner+':'+id;}
function marker(stores,owner,id,value){
 if(typeof owner!=='string'||!owner||!UUID.test(id||''))return false;
 const k=markerKey(owner,id);
 let previous=false;
 for(const store of stores)try{const x=store?.getItem(k);if(x==='issued'){previous='issued';break;}if(x==='review')previous='review';}catch{}
 if(!value)return previous;
 if(value==='review'&&previous==='issued')return false;
 let saved=false;
 for(const store of stores)try{store?.setItem(k,value);if(store?.getItem(k)===value)saved=true;}catch{}
 return saved;
}
function create(invoke,remember){
 const current=new Map();
 const key=(owner,id)=>owner+':'+id;
 const find=(owner,id)=>current.get(key(owner,id));
 function forget(owner){for(const [k,s] of current)if(s.owner===owner)current.delete(k);}
 function recover(owner,id){
  const found=find(owner,id);if(found)return found;
  if(!remember(owner,id))return null;
  const s={owner,id,phase:'status_only'};current.set(key(owner,id),s);return s;
 }
 async function start({owner,id,row,active,onReviewing}){
  if(typeof owner!=='string'||!owner||!UUID.test(id||'')||!active())return {phase:'unavailable'};
  const previous=recover(owner,id);if(previous)return previous;
  let source=freezeForm(row);if(!source)return {phase:'invalid_form'};
  if(!pilotForm(source))return {phase:'legacy',reason:'unsupported'};
  let capability;
  try{capability=await invoke({operation:capsOp});}catch{return {phase:'unavailable'};}
  if(!active())return {phase:'unavailable'};
  const code=capability?.error?.context?.status;
  // Known legacy route responses cannot have launched generation. Unknown network/auth errors do not save or issue.
  if((capability?.data?.version===1&&capability?.data?.enabled===false)||[404,422,501].includes(code))return {phase:'legacy',reason:'unavailable'};
  if(capability?.error||capability?.data?.version!==1||capability?.data?.enabled!==true)return {phase:'unavailable'};
  const pilot=capability?.data?.pilot===true,scopedReal=capability?.data?.scoped_real===true;
  if(pilot&&scopedReal)return {phase:'unavailable'};
  if(pilot){
   if(source.client_name.toUpperCase().replace(/\s*·\s*/g,' ').replace(/\s+/g,' ').trim()!=='PRUEBA INTERNA SIN VALIDEZ COMERCIAL')return {phase:'legacy',reason:'pilot_only'};
   source=Object.freeze({...source,client_name:PILOT_MARK});
  }
  const concurrent=recover(owner,id);if(concurrent)return concurrent;
  if(!remember(owner,id,'review'))return {phase:'unavailable'};
  const s={owner,id,phase:'reviewing',source,...(pilot?{pilot:true}:{}),...(scopedReal?{scopedReal:true}:{})};current.set(key(owner,id),s);onReviewing?.(s);
  try{
   const reply=await invoke({operation:reviewOp,request_id:id,form:source});
   const parsed=!reply?.error&&parseReview(reply?.data,id);
   if(!parsed||!!parsed.pilot!==pilot||!!parsed.scopedReal!==scopedReal){s.phase='review_failed';return s;}
   s.quote=parsed;s.phase=parsed.awaitingRelease?'awaiting_release':'review_ready';
  }catch{s.phase='review_failed';}
  return s;
 }
 async function confirm(owner,id,active){
  const s=find(owner,id);
  if(!s||s.phase!=='review_ready'||!s.quote||!active())return s;
  if(remember(owner,id)==='issued'){s.phase='status_only';delete s.quote;return s;}
  if(!remember(owner,id,'issued')){s.phase='review_failed';return s;}
  s.phase='issuing';
  const review=s.quote;delete s.quote;
  try{
   const reply=await invoke({operation:issueOp,request_id:id,authorize:true,authorize_internal_copy:true,reviewed_total_cents:review.total,confirmation_ticket:review.ticket});
   const parsed=!reply?.error&&receipt(reply?.data,id);
   if(!parsed){s.phase='uncertain';return s;}
   s.phase='result';s.receipt=parsed;
  }catch{s.phase='uncertain';}
  return s;
 }
 async function readStatus(owner,id,active){
  const s=recover(owner,id);
  if(!s||!['result','uncertain','status_only','review_failed','status_failed'].includes(s.phase)||!active())return s;
  s.phase='checking_status';
  try{
   const reply=await invoke({operation:statusOp,request_id:id});
   const parsed=!reply?.error&&receipt(reply?.data,id);
   if(!parsed){s.phase='status_failed';return s;}
   s.phase='result';s.receipt=parsed;
  }catch{s.phase='status_failed';}
  return s;
 }
 function canRetryReview(owner,id){
  const s=find(owner,id);
  return !!s&&remember(owner,id)==='review'&&['review_failed','status_only','status_failed','result','awaiting_release'].includes(s.phase)&&
    !s.receipt?.url&&s.receipt?.delivery!=='accepted';
 }
 async function retryReview({owner,id,row,active}){
  const s=find(owner,id);
  if(!s||!canRetryReview(owner,id)||!active())return s;
  const source=freezeForm(s.source||row);
  if(!source||!pilotForm(source))return s;
  const pilot=source.client_name.toUpperCase().replace(/\s*·\s*/g,' ').replace(/\s+/g,' ').trim()==='PRUEBA INTERNA SIN VALIDEZ COMERCIAL';
  s.source=Object.freeze({...source,...(pilot?{client_name:PILOT_MARK}:{})});
  if(pilot)s.pilot=true;
  s.phase='reviewing';delete s.receipt;delete s.quote;
  try{
   const reply=await invoke({operation:reviewOp,request_id:id,form:s.source});
   const parsed=!reply?.error&&parseReview(reply?.data,id);
   if(!parsed||(pilot?!parsed.pilot:!parsed.scopedReal)||remember(owner,id)!=='review'||!active()){s.phase='review_failed';return s;}
   s.scopedReal=parsed.scopedReal===true;
   s.quote=parsed;s.phase=parsed.awaitingRelease?'awaiting_release':'review_ready';
  }catch{s.phase='review_failed';}
  return s;
 }
 return {start,confirm,readStatus,recover,forget,find,canRetryReview,retryReview};
}
root.FECommercialQuoteIssue={create,pilotForm,freezeForm,parseReview,receipt,marker};
})(window);
