import {mac,verify,Problem,scriptRead,scriptUrl,settings,uuid} from './bridge.ts';

const digest=(x:unknown):x is string=>typeof x==='string'&&/^[a-f0-9]{64}$/.test(x);
const price=(x:unknown):x is number=>typeof x==='number'&&Number.isSafeInteger(x)&&x>=1&&x<=999999999;
const field=(x:unknown,min:number,max:number):x is string=>typeof x==='string'&&x.trim()===x&&x.length>=min&&x.length<=max&&!/[\x00-\x08\x0b\x0c\x0e-\x1f\x7f]/.test(x);
const out=new TextEncoder();
const exactFormKeys=['client_name','event_date','event_description','request_notes','venue'];
const nowSeconds=()=>Math.floor(Date.now()/1000);
const routeV1='fe-panel-issue-v1';
const PILOT_MARK='PRUEBA INTERNA · SIN VALIDEZ COMERCIAL';
const ID=/^[A-Za-z0-9_-]{20,100}$/;
const GROUP=/^[0-9]+(?:-[0-9]+)?@g[.]us$/;
type PilotConfig={folder:string;group:string;until:string;active:boolean;limit:number};
async function pilotConfig(db:any,staff:string,mode:unknown):Promise<PilotConfig|null>{
 if(mode!==true)return null;
 const {data,error}=await db.rpc('panel_quote_pilot_window',{p_staff:staff});
 if(error||!data||data.staff_id!==staff)return null;
 const folder=data.folder_id,group=data.group_id,limit=Date.parse(data.expires_at),now=Date.now();
 if(typeof folder!=='string'||typeof group!=='string'||!ID.test(folder)||!GROUP.test(group)||!Number.isFinite(limit)||limit>now+1800000)
  return null;
 return {folder,group,until:new Date(limit).toISOString(),active:limit>now,limit};
}
async function pilotOffer(db:any,p:PilotConfig,cmd:'prepare'|'read',staff:string,key:string,current:any){
 const {data,error}=await db.rpc('panel_quote_pilot_offer',{
  p_cmd:cmd,p_staff:staff,p_request:key,p_draft:current.draft_id,p_review:current.review_hash,p_total:current.reviewed_total_cents,
  p_folder:p.folder,p_group:p.group,p_until:p.until,
 });
 if(error)throw new Problem(503,'No se pudo consultar el permiso de prueba interna');
 if(!data)return null;
 if(!uuid(data.permit_id)||data.folder_id!==p.folder||data.group_id!==p.group||
    !Number.isFinite(Date.parse(data.expires_at))||Date.parse(data.expires_at)>p.limit||typeof data.consumed!=='boolean')
  throw new Problem(409,'El permiso no corresponde a esta prueba interna');
 return data;
}


function validateIssueWire(choice:any){
 const payload=JSON.stringify({...choice,operation:choice.test_mode===true?'commercial_issue_pilot_confirmed':'commercial_issue_confirmed',request_id:'00000000-0000-4000-8000-000000000001'});
 const size=out.encode(JSON.stringify({kind:'fe_app_bridge',timestamp:'0000000000',payload,signature:'0'.repeat(64)})).length;
 if(size>8192)throw new Problem(422,'Acorta la descripción: los datos no caben en la solicitud de emisión');
 return choice;
}
function makeIssueChoice(staffId:string,draftId:string,reviewHash:string,total:number,snapshot:any){
 return validateIssueWire({test_mode:false,staff_id:staffId,draft_id:draftId,review_hash:reviewHash,approved_total_cents:total,
  snapshot,confirm_action:'issue',internal_delivery_allowed:true});
}

/* Keep this shape-only gate in sync with the private native review. It grants no issuance. */
function pilotForm(row:any){
 const prefix='FE_QUOTE_SPEC_V1 ';
 if(typeof row?.request_notes!=='string'||typeof row.event_description!=='string'||
    typeof row.client_name!=='string'||typeof row.venue!=='string'||
    row.client_name.length>65||row.venue.length>100||/[\x00-\x1f\x7f]/.test(row.client_name+row.venue))return false;
 const notes=row.request_notes.split('\n');
 if(!notes[0].startsWith(prefix)||notes.slice(1).some((l:string)=>l.startsWith(prefix)))return false;
 let spec;try{spec=JSON.parse(notes[0].slice(prefix.length));}catch{return false;}
 const line=spec?.lines?.[0],name=line?.code==='1.1'?'Guitarra flamenca solista':line?.code==='2.1'?'Dúo Son del Alma':'';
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
 for(const [v,max] of [[plan.lodgingArtists,40],[d.nights,99],[d.meal_count,99999]] as [any,number][])
  if(v!=null&&(!Number.isSafeInteger(v)||v<0||v>max))return false;
 if((plan.lodgingArtists>0&&(!(d.nights>0)||d.hotel===undefined))||
    (!(plan.lodgingArtists>0)&&(d.nights>0||d.hotel>0))||
    (d.meal_count>0&&d.meals===undefined)||(d.meal_count===0&&d.meals>0))return false;
 if(notes[1]!=='Número de servicios: 1'||notes[2]!=='Presentación de precios: Un único total'||
    notes[3]!=='Tipo de cliente: Particular'||notes[4]!=='Modalidad fiscal: Particular · reserva con IVA'||
    !['Comisión: No','Comisión: Sí · 10%'].includes(notes[5])||
    notes[6]!=='Sonido: Sí'||notes[7]!=='Tarima: No'||notes[8]!=='Transporte: Coche'||
    notes[9]?.trimEnd()!=='Importe referencia:'||
    notes.slice(10).some((l:string)=>!/^(?:Peajes \(€\)|Noches de hotel|Alojamiento \(€\)|Número de dietas|Dietas \(€\)):\s+[^\r\n]+$/.test(l)))
  return false;
 const heading='Servicio 1: '+name+'\nDetalles de formación, pases y duración: ';
 if(!row.event_description.startsWith(heading))return false;
 const m=/^(1|2|3|un|uno|dos|tres)\s+(pase|pases)\s+de\s+(\d{1,3})\s*(?:min\.?|minutos?)\.?$/i.exec(row.event_description.slice(heading.length));
 return !!m&&+m[3]>=1&&+m[3]<=180&&(/^(?:1|un|uno)$/i.test(m[1]))===(m[2].toLowerCase()==='pase');
}

export function normalizePanelForm(f:any){
 if(!f||Array.isArray(f)||typeof f!=='object'||Object.keys(f).sort().join(',')!==exactFormKeys.join(',')||
    !field(f.client_name,2,160)||!field(f.venue,2,200)||!field(f.event_description,1,5000)||
    !field(f.request_notes,18,3000)||typeof f.event_date!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(f.event_date)||
    !Number.isFinite(Date.parse(f.event_date+'T00:00:00Z'))||
    new Date(f.event_date+'T00:00:00Z').toISOString().slice(0,10)!==f.event_date)
  throw new Problem(422,'Revisa el cliente, el evento y los datos del presupuesto');
 if(!pilotForm(f))throw new Problem(422,'Este formato requiere revisión antes de generar el PDF');
 const result={client_name:f.client_name,venue:f.venue,event_date:f.event_date,event_description:f.event_description,request_notes:f.request_notes};
 if(out.encode(JSON.stringify(result)).length>5400)throw new Problem(422,'Acorta la descripción antes de confirmar');
 return result;
}

async function command(db:any,staffId:string,key:string,cmd:string,data:Record<string,unknown>={}){
 const x=await db.rpc('panel_quote_issue_command',{p_cmd:cmd,p_staff:staffId,p_request:key,p_data:data});
 if(x.error)throw new Problem(x.error.code==='22023'?409:503,x.error.code==='22023'?'La solicitud ya tiene otros datos; no se ha emitido nada':'No se pudo verificar el registro de emisión');
 return x.data;
}

const ticketBody=(staffId:string,key:string,cents:number,hash:string,ex:number)=>[routeV1,staffId,key,cents,hash,ex].join(':');
async function makeTicket(staffId:string,key:string,cents:number,hash:string,ex:number){
 return [ex,hash,await mac(settings().secret,ticketBody(staffId,key,cents,hash,ex))].join('.');
}
async function ticketMatches(staffId:string,key:string,cents:number,value:any,row:any){
 if(typeof value!=='string'||value.length>145||!price(cents))return false;
 const [e,h,t,...rest]=value.split('.');const ex=Number(e);
 return !rest.length&&/^\d{10}$/.test(e)&&ex>nowSeconds()&&ex===row.review_expires_at&&h===row.review_hash&&cents===row.reviewed_total_cents&&digest(h)&&digest(t)&&
   await verify(settings().secret,ticketBody(staffId,key,cents,h,ex),t);
}

function safeReceipt(data:any,key:string){
 const stage=String(data?.state||'').toUpperCase();
 if(data?.file_id!=null&&data?.fileId!=null&&data.file_id!==data.fileId)
  return {request_id:key,state:'review',delivery:'uncertain'};
 const candidate=data?.file_id??data?.fileId;
 const file=typeof candidate==='string'&&/^[A-Za-z0-9_-]{20,100}$/.test(candidate)?candidate:null;
 const stated=data?.delivery;
 const accepted=!!file&&['accepted','delivered'].includes(stated);
 const uncertain=['uncertain','review_required'].includes(stated);
 const state=stage==='REVIEW'||stage==='FAILED'?'review':file?'ready':
  ['PENDING','READY','CANVA_PENDING','CANVA_READY','EXPORT_PENDING','CONTINUATION_REQUIRED'].includes(stage)?'pending':'review';
 return {request_id:key,state,...(file?{pdf_url:'https://drive.google.com/file/d/'+file+'/view'}:{}),delivery:accepted?'accepted':uncertain?'uncertain':'not_started'};
}

export function exactScopedRealChoice(choice:any,permit:any,now=Date.now()){
 const expected=['draft_id','expires_at','folder_id','group_id','number_floor','release_id','request_id','review_hash','staff_id','total_cents'].join(',');
 if(!choice||choice.test_mode!==false||choice.confirm_action!=='issue'||choice.internal_delivery_allowed!==true||
    choice.pilot_permit!==undefined||choice.real_release!==undefined||
    typeof choice.snapshot?.client_name!=='string'||/^PRUEBA INTERNA/i.test(choice.snapshot.client_name.trim())||
    !permit||Object.keys(permit).sort().join(',')!==expected||
    ![permit.release_id,permit.staff_id,permit.request_id,permit.draft_id].every(uuid)||
    permit.staff_id!==choice.staff_id||permit.draft_id!==choice.draft_id||permit.review_hash!==choice.review_hash||
    permit.total_cents!==choice.approved_total_cents||!price(permit.total_cents)||!digest(permit.review_hash)||
    !ID.test(permit.folder_id||'')||!GROUP.test(permit.group_id||'')||
    typeof permit.expires_at!=='string'||!(Date.parse(permit.expires_at)>now&&Date.parse(permit.expires_at)<=now+600000))
  throw new Problem(409,'No hay un permiso real exacto para esta revisión');
 const floor=permit.number_floor;
 if(!floor||Object.keys(floor).sort().join(',')!=='correlativo,year'||!/^\d{2}$/.test(floor.year)||
    !Number.isSafeInteger(floor.correlativo)||floor.correlativo<0||floor.correlativo>99998)
  throw new Problem(409,'La numeración comercial no se pudo verificar');
 return {...choice,real_release:permit};
}

export async function signedPanelIssueOnce(operation:string,choice:any,requestId:string){
 const test=operation==='commercial_issue_pilot_confirmed';
 const scoped=operation==='commercial_issue_scoped_real_confirmed';
 if(!uuid(requestId)||!['commercial_issue_confirmed','commercial_issue_pilot_confirmed','commercial_issue_scoped_real_confirmed'].includes(operation)||
    (test?(choice.test_mode!==true||!choice.pilot_permit):(choice.test_mode===true||!!choice.pilot_permit))||
    (scoped?choice.real_release?.request_id!==requestId:choice.real_release!==undefined))
  throw new Error('Unsupported write');
 if(scoped){
  const {real_release,...wire}=choice;
  exactScopedRealChoice(wire,real_release);
 }
 const {secret}=settings(),timestamp=String(nowSeconds());
 const payload=JSON.stringify({...choice,operation,request_id:requestId});
 const envelope=JSON.stringify({kind:'fe_app_bridge',timestamp,payload,signature:await mac(secret,'request:'+timestamp+'.'+payload)});
 if(out.encode(envelope).length>8192)throw new Error('Issue envelope too large');
 // A lost response after this POST might mean the provider acted. Do not retry.
 let response=await fetch(scriptUrl,{method:'POST',headers:{'Content-Type':'application/json'},body:envelope,redirect:'manual',signal:AbortSignal.timeout(24000)});
 for(let n=0;n<3&&[301,302,303,307,308].includes(response.status);n++){
  const location=response.headers.get('location');
  if(!location)throw new Error('Missing receipt redirect');
  const next=new URL(location,response.url||scriptUrl);
  if(next.protocol!=='https:'||!['script.google.com','script.googleusercontent.com'].includes(next.hostname)||next.username||next.password)
    throw new Error('Invalid receipt host');
  await response.body?.cancel();
  response=await fetch(next.href,{method:'GET',redirect:'manual',signal:AbortSignal.timeout(12000)});
 }
 if(!response.ok)throw new Error('Receipt unavailable');
 const raw=await response.text();
 if(out.encode(raw).length>32000)throw new Error('Invalid receipt size');
 const answer=JSON.parse(raw);
 if(typeof answer?.payload!=='string'||!/^\d{10}$/.test(answer.timestamp)||Math.abs(nowSeconds()-Number(answer.timestamp))>300||
    !await verify(secret,'response:'+answer.timestamp+'.'+answer.payload,answer.signature))throw new Error('Unverified receipt');
 const decoded=JSON.parse(answer.payload);
 if(decoded.request_id!==requestId||decoded.ok!==true)throw new Error('Issue receipt not verified');
 return decoded.data;
}

async function realReleaseOffer(db:any,staffId:string,key:string){
 const r=await db.rpc('panel_real_release_offer',{p_staff:staffId,p_request:key});
 if(r.error)throw new Problem(503,'No se pudo consultar la autorización real');
 return r.data??null;
}
async function scopedRealReviewEnabled(db:any,staffId:string,testMode:unknown){
 if(testMode!==true||!uuid(staffId))return false;
 const r=await db.rpc('panel_real_review_enabled',{p_staff:staffId});
 if(r.error)throw new Problem(503,'No se pudo consultar la ventana de revisión comercial');
 return r.data===true;
}
function realReleaseMatches(offer:any,current:any){
 return !!offer?.approved&&uuid(offer.release_id)&&offer.draft_id===current?.draft_id&&
  offer.review_hash===current?.review_hash&&offer.total_cents===current?.reviewed_total_cents;
}

export const panelOperations=new Set(['commercial_issue_capabilities','commercial_issue_review','commercial_issue_quote','commercial_issue_status']);

export async function handlePanelIssue(db:any,staffId:string,body:any,testMode:unknown){
 const production=testMode===false&&Deno.env.get('FE_PANEL_ISSUE_ENABLED')==='true';
 const op=body.operation;
 const scoped=await scopedRealReviewEnabled(db,staffId,testMode);
 const pilot=scoped?null:await pilotConfig(db,staffId,testMode);
 if(op==='commercial_issue_capabilities')return {enabled:production||scoped||pilot?.active===true,version:1,...(pilot?.active?{pilot:true}:{}),...(scoped?{scoped_real:true}:{})};
 if(!uuid(body.request_id)||!uuid(staffId))throw new Problem(422,'Solicitud de emisión no válida');
 const key=body.request_id;
 const previousReal=op==='commercial_issue_status'&&testMode===true&&!production&&!scoped?
  await realReleaseOffer(db,staffId,key):null;
 if(!production&&!scoped&&!pilot?.active&&!(op==='commercial_issue_status'&&(pilot||previousReal?.consumed)))
  throw new Problem(409,'La generación y la copia interna aún no están activadas para este entorno');
 if(op==='commercial_issue_review'){
  const form=normalizePanelForm(body.form);
  if(pilot&&form.client_name!==PILOT_MARK)throw new Problem(422,'Este entorno solo admite una prueba interna identificada como «'+PILOT_MARK+'».');
  if(scoped&&/^PRUEBA INTERNA/i.test(form.client_name))throw new Problem(422,'Los datos de prueba no pueden consumir una autorización real.');
  const placeholder='00000000-0000-4000-8000-000000000001';
  makeIssueChoice(staffId,placeholder,'0'.repeat(64),999999999,{...form,id:placeholder,kind:'presupuesto',created_by:staffId,created_at:'2026-12-15T00:00:00.000000+00:00'});
  const draft=await command(db,staffId,key,'prepare',{form});
  if(!draft||!['prepared','reviewed'].includes(draft.state)||!uuid(draft.draft_id))throw new Problem(409,'La solicitud ya está en emisión o revisión');
  makeIssueChoice(staffId,draft.draft_id,'0'.repeat(64),999999999,draft.snapshot);
  const review=await scriptRead('commercial_issue_review',{test_mode:!!pilot||scoped,staff_id:staffId,draft_id:draft.draft_id,snapshot:draft.snapshot});
  if(!price(review?.approved_total_cents)||!digest(review?.review_hash))throw new Problem(409,'No se obtuvo una valoración comercial verificada');
  const ex=nowSeconds()+300;
  const stored=await command(db,staffId,key,'review',{approved_total_cents:review.approved_total_cents,review_hash:review.review_hash,expires_at:ex});
  if(!stored)throw new Problem(409,'La solicitud cambió; vuelve a revisar');
  if(pilot&&!await pilotOffer(db,pilot,'prepare',staffId,key,stored))
   throw new Problem(409,'La única prueba interna disponible ya está vinculada o ha caducado');
  if(scoped){
   const r=await db.rpc('panel_prepare_real_release',{p_staff:staffId,p_request:key,p_draft:stored.draft_id,
    p_review:review.review_hash,p_total:review.approved_total_cents});
   if(r.error)throw new Problem(503,'No se pudo preparar la única autorización real');
   const offer=r.data;
   if(!realReleaseMatches(offer,stored)||offer.consumed||Date.parse(offer.expires_at)<=Date.now())
    return {request_id:key,reviewed_total_cents:review.approved_total_cents,awaiting_release:true,scoped_real:true,currency:'EUR'};
  }
  return {request_id:key,reviewed_total_cents:review.approved_total_cents,confirmation_ticket:await makeTicket(staffId,key,review.approved_total_cents,review.review_hash,ex),currency:'EUR',
   ...(pilot?{pilot:true}:{}),...(scoped?{scoped_real:true}:{})};
 }
 const current=await command(db,staffId,key,'read');
 if(!current)throw new Problem(404,'No se encontró una solicitud propia');
 if(op==='commercial_issue_status'){
  const none={request_id:key,state:current.state==='issuing'?'pending':'review',delivery:current.state==='issuing'?'uncertain':'not_started'};
  // A registered PDF can be ready before the independent WhatsApp copy.
  // Read only from the original signed operation; this never resumes a write.
  const awaitingCopy=current.state==='ready'&&current.receipt?.delivery!=='accepted';
  if((!['issuing','pending','review'].includes(current.state)&&!awaitingCopy)||!current.review_hash)return current.receipt??none;
  try {
   const real=previousReal??(scoped?await realReleaseOffer(db,staffId,key):null);
   if((scoped||previousReal)&&!realReleaseMatches(real,current))return current.receipt??none;
   if(real&&!real.consumed)return current.receipt??none;
   if(!real&&pilot&&!((await pilotOffer(db,pilot,'read',staffId,key,current))?.consumed))return current.receipt??none;
   const read=await scriptRead(real?'commercial_issue_scoped_real_status':pilot?'commercial_issue_pilot_status':'commercial_issue_status',
    {test_mode:!real&&!!pilot,staff_id:staffId,draft_id:current.draft_id,review_hash:current.review_hash});
   if(!read)return current.receipt??none;
   const latest=safeReceipt(read,key);
   if(awaitingCopy&&current.receipt?.pdf_url){
    if(latest.pdf_url!==current.receipt.pdf_url)return current.receipt;
   }
   return {...latest,...(pilot?{pilot:true}:{})};
  }catch{return current.receipt??none;}
 }
 if(body.authorize!==true||body.authorize_internal_copy!==true)throw new Problem(422,'Confirma la generación y la copia interna');
 if(!await ticketMatches(staffId,key,body.reviewed_total_cents,body.confirmation_ticket,current))
  throw new Problem(409,'La revisión ha cambiado o ha caducado');
 let choice=makeIssueChoice(staffId,current.draft_id,current.review_hash,current.reviewed_total_cents,current.snapshot);
 if(pilot){
  if(current.snapshot?.client_name!==PILOT_MARK)throw new Problem(409,'La solicitud no está marcada para uso interno');
  const offer=await pilotOffer(db,pilot,'read',staffId,key,current);
  if(!offer||offer.consumed||Date.parse(offer.expires_at)<=Date.now())throw new Problem(409,'Prueba interna ya utilizada o caducada');
  const pin={permit_id:offer.permit_id,folder_id:offer.folder_id,group_id:offer.group_id,expires_at:offer.expires_at};
  choice=validateIssueWire({...choice,test_mode:true,pilot_permit:pin});
  const r=await db.rpc('consume_panel_quote_pilot',{
   p_permit:pin.permit_id,p_staff:staffId,p_request:key,p_draft:current.draft_id,p_review:current.review_hash,p_total:current.reviewed_total_cents,
   p_folder:pin.folder_id,p_group:pin.group_id,p_authorized:true,
  });
  const granted=r?.data;
  if(r.error||!granted||granted.permit_id!==pin.permit_id||granted.folder_id!==pin.folder_id||granted.group_id!==pin.group_id||
     Date.parse(granted.expires_at)!==Date.parse(pin.expires_at))throw new Problem(409,'No se confirmó el permiso de prueba interna');
 }else if(scoped){
  const permit=await realReleaseOffer(db,staffId,key);
  if(!realReleaseMatches(permit,current)||permit.consumed||Date.parse(permit.expires_at)<=Date.now())
   throw new Problem(409,'Solo se puede generar el presupuesto real autorizado.');
  const r=await db.rpc('consume_panel_real_release',{p_release:permit.release_id,p_staff:staffId,p_request:key,p_draft:current.draft_id,
   p_review:current.review_hash,p_total:current.reviewed_total_cents,p_authorized:true,p_internal_copy_only:true});
  if(r.error||!r.data||r.data.release_id!==permit.release_id||r.data.request_id!==key)
   throw new Problem(409,'No se confirmó la autorización única; no se solicitó el PDF.');
  choice=exactScopedRealChoice(choice,r.data);
 }else{
  const claim=await command(db,staffId,key,'claim',{review_hash:current.review_hash,approved_total_cents:body.reviewed_total_cents});
  if(!claim)throw new Problem(409,'La solicitud ya ha iniciado la emisión; consulta su estado');
 }
 let receipt;
 try{
  receipt=safeReceipt(await signedPanelIssueOnce(scoped?'commercial_issue_scoped_real_confirmed':pilot?'commercial_issue_pilot_confirmed':'commercial_issue_confirmed',choice,key),key);
 }catch{receipt={request_id:key,state:'review',delivery:'uncertain'};}
 if(pilot)receipt={...receipt,pilot:true};
 await command(db,staffId,key,'finish',{state:receipt.state,receipt});
 return receipt;
}
