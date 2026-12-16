import {Problem,hash,mac,verify,uuid} from './bridge.ts';

const hex=/^[a-f0-9]{64}$/;
const driveId=/^[A-Za-z0-9_-]{20,100}$/;
const stamp=/^\d{10}$/;
const maxBytes=4096;
const requestDomain='fe-panel-pdf-registry-v1.request:';
const replyDomain='fe-panel-pdf-registry-v1.response:';
const officialKeys=['cmd','staff_id','draft_id','request_id','review_hash','total_cents','quote_number','file_id','sha256','created_at','folder_id','test_mode'];

export async function signedRegistryCallback(
 request:Request,
 pin:{enabled:boolean;folderId:string;secret:string;pilotGroup?:string;scopedReal?:boolean},
 open:()=>{db:any;testMode:()=>Promise<unknown>},
 now:()=>number=Date.now,
 loadPilotPins?:()=>Promise<{folderId:string;groupId:string}|null>,
){
 const pilot=typeof pin.pilotGroup==='string'||!!loadPilotPins;
 const scoped=pin.scopedReal===true;
 if(scoped&&pilot)throw new Problem(503,'Registro real acotado no configurado');
 const keys=(pilot?[...officialKeys,'permit_id','group_id']:scoped?[...officialKeys,'real_release_id','group_id']:officialKeys).slice().sort().join(',');
 const reqPrefix=pilot?'fe-panel-pilot-pdf-registry-v1.request:':scoped?'fe-panel-scoped-real-pdf-registry-v1.request:':requestDomain;
 const replyPrefix=pilot?'fe-panel-pilot-pdf-registry-v1.response:':scoped?'fe-panel-scoped-real-pdf-registry-v1.response:':replyDomain;
 if(pilot&&!loadPilotPins&&!/^[0-9]+(?:-[0-9]+)?@g[.]us$/.test(pin.pilotGroup!))throw new Problem(503,'Registro de pruebas no configurado');
 if(request.method!=='POST')throw new Problem(405,'Método no admitido');
 if(!pin.enabled||(!scoped&&!loadPilotPins&&!driveId.test(pin.folderId))||pin.secret.length<32)throw new Problem(503,'Registro no activado');
 const time=request.headers.get('x-fe-timestamp')||'',signature=request.headers.get('x-fe-signature')||'';
 if(!stamp.test(time)||Math.abs(Math.floor(now()/1000)-Number(time))>90||!hex.test(signature))
  throw new Problem(401,'Firma de registro no válida');
 if(!/^application\/json(?:\s*;|$)/i.test(request.headers.get('content-type')||''))throw new Problem(415,'Tipo de contenido no admitido');
 const reader=request.body?.getReader();
 if(!reader)throw new Problem(400,'Petición vacía');
 const buffer=new Uint8Array(maxBytes);
 let length=0;
 try{
  for(;;){
   const {value,done}=await reader.read();
   if(done)break;
   if(length+value.length>maxBytes){void reader.cancel().catch(()=>{});throw new Problem(413,'Petición demasiado larga');}
   buffer.set(value,length);length+=value.length;
  }
 }finally{reader.releaseLock();}
 let raw:string;
 try{raw=new TextDecoder('utf-8',{fatal:true,ignoreBOM:true}).decode(buffer.subarray(0,length));}
 catch{throw new Problem(400,'Codificación no válida');}
 if(!await verify(pin.secret,reqPrefix+time+'.'+raw,signature))throw new Problem(401,'Firma de registro no válida');
 let folder=pin.folderId,group=pin.pilotGroup;
 if(loadPilotPins){const checked=await loadPilotPins();if(!checked||!driveId.test(checked.folderId)||
  !(/^[0-9]+(?:-[0-9]+)?@g[.]us$/.test(checked.groupId)))throw new Problem(503,'Registro de pruebas no configurado');
  folder=checked.folderId;group=checked.groupId;
 }
 let b:any;try{b=JSON.parse(raw);}catch{throw new Problem(400,'JSON no válido');}
 const created=typeof b?.created_at==='string'?Date.parse(b.created_at):NaN;
 if(!b||Array.isArray(b)||Object.keys(b).sort().join(',')!==keys||
    !['register','read'].includes(b.cmd)||b.test_mode!==pilot||(!scoped&&b.folder_id!==folder)||
    (pilot&&(!uuid(b.permit_id)||b.group_id!==group))||
    (scoped&&(!uuid(b.real_release_id)||!driveId.test(b.folder_id)||!/^[0-9]+(?:-[0-9]+)?@g[.]us$/.test(b.group_id)))||
    ![b.staff_id,b.draft_id,b.request_id].every(x=>typeof x==='string'&&uuid(x)&&x===x.toLowerCase())||
    typeof b.review_hash!=='string'||!hex.test(b.review_hash)||typeof b.sha256!=='string'||!hex.test(b.sha256)||
    !Number.isSafeInteger(b.total_cents)||b.total_cents<1||b.total_cents>999999999||
    typeof b.quote_number!=='string'||!(pilot?/^X\d{2}-P\d{6}$/:/^\d{5,7}$/).test(b.quote_number)||
    typeof b.file_id!=='string'||!driveId.test(b.file_id)||
    !Number.isFinite(created)||created>now()||new Date(created).toISOString()!==b.created_at)
  throw new Problem(422,'Prueba de PDF no válida');
 const {db,testMode}=open();
 if(await testMode()!==(pilot||scoped))throw new Problem(409,'Registro bloqueado en modo prueba');
 const bound={p_cmd:b.cmd,p_staff:b.staff_id,p_draft:b.draft_id,p_request:b.request_id,p_review:b.review_hash,
  p_total:b.total_cents,p_file:b.file_id,p_sha:b.sha256,p_created:b.created_at};
 const {data,error}=pilot?await db.rpc('panel_quote_pilot_pdf_receipt',{
  ...bound,p_permit:b.permit_id,p_folder:b.folder_id,p_group:b.group_id,p_test_number:b.quote_number,
 }):scoped?await db.rpc('panel_real_release_registry',{...bound,p_number:b.quote_number,
  p_release:b.real_release_id,p_folder:b.folder_id,p_group:b.group_id,
 }):await db.rpc('panel_pdf_registry',{...bound,p_number:b.quote_number});
 if(error)throw new Problem(409,'El registro no ha confirmado la prueba de PDF');
 let receipt=null;
 if(data!==null||b.cmd!=='read'){
  if(data?.listed!==true||data.fileId!==b.file_id||data.reviewHash!==b.review_hash||
     data.sourceKey!==b.quote_number+'-v1'||typeof data.copyAllowed!=='boolean')throw new Problem(502,'Recibo de registro no válido');
  receipt={listed:true,fileId:data.fileId,reviewHash:data.reviewHash,sourceKey:data.sourceKey,copyAllowed:data.copyAllowed};
 }
 // Native must check this signature and the digest of its exact outbound body.
 const payload=JSON.stringify({request_digest:await hash(raw),receipt});
 const timestamp=String(Math.floor(now()/1000));
 return {timestamp,payload,signature:await mac(pin.secret,replyPrefix+timestamp+'.'+payload)};
}
