import {route,body,database,staff,runtime,selection,accepted,scriptRead,quotation,hash,settings,mac,Problem,uuid} from '../_shared/bridge.ts';
import {catalogSelection,catalogPage,detailSelection,sourceDetail} from '../_shared/source-catalog.ts';
Deno.serve(route(async request=>{
 const db=database(),actor=await staff(request,db),b=await body(request),testMode=await runtime(db);
 if(b.operation==='commercial_services'){
  const source=await scriptRead('commercial_services',{test_mode:testMode});
  if(!Array.isArray(source?.services)||source.services.length<1||source.services.length>100)throw new Problem(502,'Catálogo no disponible');
  const codes=new Set<string>();
  return {services:source.services.map((x:any)=>{
   if(typeof x?.code!=='string'||!/^[1-4]\.\d{1,2}$/.test(x.code)||codes.has(x.code)||
      typeof x.label!=='string'||!x.label.trim()||x.label.length>160||typeof x.formation!=='string'||x.formation.length>400||
      typeof x.base_eur!=='number'||!Number.isFinite(x.base_eur)||x.base_eur<0||x.base_eur>9999999)throw new Problem(502,'Servicio de catálogo no válido');
   codes.add(x.code);
   return {code:x.code,label:x.label,formation:x.formation,base_eur:x.base_eur};
  })};
 }
 if(b.operation==='commercial_preview'||b.operation==='commercial_create'){
  if(!uuid(b.document_id)||b.operation==='commercial_create'&&!uuid(b.ticket))throw new Problem(422,'Selecciona una solicitud y su revisión');
  const saved=await db.from('commercial_document_requests').select('id,kind,direct_pdf,client_name,event_date,venue,event_description,request_notes,service_codes').eq('id',b.document_id).single();
  if(saved.error||saved.data?.kind!=='presupuesto'||saved.data.direct_pdf!==true)throw new Problem(409,'Selecciona una solicitud directa de presupuesto');
  const row=saved.data;
  if(testMode&&!/^PRUEBA(?:\s|$)/i.test(row.client_name))throw new Problem(409,'Utiliza una solicitud ficticia identificada como PRUEBA');
  if(!row.event_date||!row.venue||!row.event_description)throw new Problem(422,'Completa los datos del evento');
  const codes=row.service_codes??[];
  if(!Array.isArray(codes)||codes.length>2||codes.some((c:unknown)=>typeof c!=='string'||!/^[1-4]\.\d{1,2}$/.test(c)))throw new Problem(422,'Revisa el código de los servicios elegidos');
  const text=['Códigos seleccionados: '+codes.join(' + '),'Cliente: '+row.client_name,'Fecha: '+row.event_date,'Lugar: '+row.venue,'Servicios: '+row.event_description,row.request_notes].join('\n');
  if(text.length>6000)throw new Problem(422,'Reduce el texto de la solicitud');
  const result=await scriptRead(b.operation,{document_id:row.id,text,input_hash:await hash(text),test_mode:testMode,ticket:b.ticket,service_codes:codes});
  if(result?.state==='registered'&&typeof result.quote_number==='string'&&/^(?:\d{5,7}|X\d{2}-P\d{6})$/.test(result.quote_number)&&result.version===1&&result.source_key===result.quote_number+'-v1'&&result.quote_number.startsWith('X')===testMode)return {state:'registered',quote_number:result.quote_number,version:1,source_key:result.source_key};
  if(b.operation==='commercial_preview'&&result?.state==='preview'&&uuid(result.ticket)&&Number.isFinite(result.total)&&result.total>=0&&['client','venue','date','service','description','terms'].every(k=>typeof result[k]==='string'))return result;
  throw new Problem(502,'La cola no confirmó la operación');
 }
 if(b.operation==='commercial_pdf'){
  const choice=detailSelection(b,testMode,actor.role);
  if(choice.source_sheet!=='FE_Cola')throw new Problem(422,'Selecciona una revisión de la cola de presupuestos');
  const result=await scriptRead('commercial_pdf',choice);
  if(result?.source_key!==choice.source_key)throw new Problem(502,'Revisión de PDF inesperada');
  if(result.state==='pending')return {source_key:choice.source_key,state:'pending'};
  if(result.state!=='ready'||typeof result.file_id!=='string'||!/^[A-Za-z0-9_-]{1,160}$/.test(result.file_id))throw new Problem(502,'Referencia de PDF no válida');
  if(result.followup){
   const p=result.followup;
   if(p.source_key!==choice.source_key||p.is_test!==testMode||p.pdf_url.split('/')[5]!==result.file_id||!p.issued_terms)throw new Problem(502,'El registro de origen no coincide con el documento');
   const {url,secret}=settings(),raw=JSON.stringify(p),timestamp=String(Math.floor(Date.now()/1000));
   const saved=await fetch(url+'/functions/v1/ingest-quote-followup',{method:'POST',headers:{'Content-Type':'application/json','x-fe-timestamp':timestamp,'x-fe-signature':await mac(secret,timestamp+'.'+raw)},body:raw,signal:AbortSignal.timeout(15000)});
   if(!saved.ok)throw new Problem(409,'PDF guardado. Pulsa Comprobar PDF para completar su registro en el panel.');
  }
  return {source_key:choice.source_key,state:'ready',file_id:result.file_id};
 }
 if(b.operation==='source_detail'){
  const choice=detailSelection(b,testMode,actor.role);
  return sourceDetail(await scriptRead('source_detail',choice),choice);
 }
 if(b.operation==='source_catalog'){
  const choice=catalogSelection(b,testMode);
  return catalogPage(await scriptRead('source_catalog',choice),choice);
 }
 if(b.operation==='preview'){
  const choice=selection(b);await accepted(db,choice.enquiry_id,testMode);
  if(!testMode&&choice.source_sheet==='FE_App_Pruebas')throw new Problem(409,'Origen reservado a pruebas');
  const p=quotation(await scriptRead('preview',choice),choice);
  if(testMode&&!p.is_test)throw new Problem(409,'La copia no está marcada como ficticia');
  const saved=await db.from('quote_bridge_previews').insert({enquiry_id:choice.enquiry_id,requested_by:actor.user.id,payload:p,payload_hash:await hash(JSON.stringify(p))}).select('id,payload,expires_at,state').single();
  if(saved.error)throw new Problem(500,'No se pudo guardar la revisión');return saved.data;
 }
 if(b.operation!=='approve'||!uuid(b.preview_id)||b.authorize!==true)throw new Problem(422,'Se requiere autorización expresa de una revisión');
 const lookup=await db.from('quote_bridge_previews').select('*').eq('id',b.preview_id).single();const preview=lookup.data;
 if(lookup.error||!preview||preview.requested_by!==actor.user.id)throw new Problem(403,'La revisión pertenece a otra sesión de equipo');
 await accepted(db,preview.enquiry_id,testMode);
 if(preview.state==='imported')return{state:'already_recorded',terms_id:preview.terms_id};
 if(preview.state!=='preview'||Date.parse(preview.expires_at)<Date.now())throw new Problem(409,'La revisión ha caducado o ya se está procesando');
 const p=quotation(preview.payload),choice=selection({...p,source_key:p.quote_number+'-v'+p.version});
 const current=quotation(await scriptRead('preview',choice),choice);
 if(await hash(JSON.stringify(current))!==preview.payload_hash)throw new Problem(409,'La copia de Sheets ha cambiado. Obtén una nueva revisión antes de autorizar');
 const claim=await db.from('quote_bridge_previews').update({state:'processing',approved_by:actor.user.id,approved_at:new Date().toISOString()}).eq('id',preview.id).eq('state','preview').select('id').single();
 if(claim.error)throw new Problem(409,'Otra operación está procesando esa revisión');
 try{
  const {url,secret}=settings(),raw=JSON.stringify(current),timestamp=String(Math.floor(Date.now()/1000));
  const sent=await fetch(url+'/functions/v1/ingest-accepted-quote',{method:'POST',headers:{'Content-Type':'application/json','x-fe-timestamp':timestamp,'x-fe-signature':await mac(secret,timestamp+'.'+raw)},body:raw,signal:AbortSignal.timeout(25000)});
  if(!sent.ok)throw new Problem(409,'Supabase no confirmó la importación. Revisa el estado antes de repetir');
  const result=await sent.json();if(!['recorded','already_recorded'].includes(result.state))throw new Problem(502,'Respuesta de importación no válida');
  const terms=await db.from('accepted_quote_terms').select('id').eq('enquiry_id',current.enquiry_id).eq('quote_number',current.quote_number).eq('version',current.version).single();
  if(terms.error)throw new Problem(500,'Falta comprobar el registro importado');
  const done=await db.from('quote_bridge_previews').update({state:'imported',terms_id:terms.data.id}).eq('id',preview.id);
  if(done.error)throw new Problem(500,'Importación registrada, seguimiento pendiente');
  return{state:result.state,terms_id:terms.data.id};
 }catch(e){await db.from('quote_bridge_previews').update({state:'failed',error_code:'IMPORT_NOT_CONFIRMED'}).eq('id',preview.id);throw e;}
}));
