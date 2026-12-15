/* Review-only contract for a future signed Panel confirmation route. Not imported by live handlers. */
import {Problem,hash,mac,uuid,verify} from './bridge.ts';

type Draft = {
 id:string; created_by:string; kind:string; status:string; client_name:string; venue:string;
 event_date:string; event_description:string; request_notes:string; created_at:string; updated_at:string;
};
type ProvenanceReceipt = {
 origin:'COMMERCIAL_PANEL'; schema:'SERVER_ORIGIN_V1'; draftId:string; staffId:string; sealedPayloadHash:string; testMode:false;
};
type ReadProvenance = (draftId:string)=>Promise<ProvenanceReceipt|null>; // signed server read of existing write-once FE_Cola journal, never request JSON
type Pricing = { totalCents:number; rendererDigest:string };
type Calculates = (draft:Readonly<Draft>) => Promise<Pricing>; // trusted server only, never HTTP request data
type Review = { draftId:string; staffId:string; snapshotHash:string; rendererDigest:string; totalCents:number; internalDelivery:true; testMode:false };
const contract='fe-panel-quote-review-v1';
const prefix='FE_QUOTE_SPEC_V1 ';
const lifetime=5*60;
const digest=(x:unknown):x is string=>typeof x==='string'&&/^[0-9a-f]{64}$/.test(x);
const price=(x:unknown):x is number=>typeof x==='number'&&Number.isSafeInteger(x)&&x>=1&&x<=999999999;

export async function readOwnedPanelDraft(db:any, staffId:string, draftId:unknown):Promise<Draft> {
 if(!uuid(staffId)||!uuid(draftId))throw new Problem(422,'Identificador de borrador no válido');
 const lookup=await db.from('commercial_document_requests')
  .select('id,created_by,kind,status,client_name,venue,event_date,event_description,request_notes,created_at,updated_at')
  .eq('id',draftId).eq('created_by',staffId).eq('kind','presupuesto').maybeSingle();
 if(lookup.error)throw new Problem(503,'No se pudo comprobar el borrador');
 if(!lookup.data)throw new Problem(404,'No se encontró un borrador propio');
 return lookup.data;
}

// The server-origin flow seals this value before inserting the draft. Team bookkeeping may
// change separately, but staff cannot adopt or modify any of the sealed issuance inputs.
export async function sealPanelOrigin(draft:Readonly<Draft>){
 return hash(contract+':origin:'+JSON.stringify([
  draft.id,draft.created_by,draft.kind,draft.created_at,draft.client_name,draft.venue,
  draft.event_date,draft.event_description,draft.request_notes
 ]));
}

async function prepare(draft:Draft,staffId:string,testMode:unknown,calculate:Calculates,readProvenance:ReadProvenance){
 if(testMode!==false)throw new Problem(409,'La confirmación con copia real está deshabilitada en modo prueba');
 if(!uuid(draft?.id)||!uuid(staffId)||draft.created_by!==staffId||draft.kind!=='presupuesto')
  throw new Problem(404,'No se encontró un borrador propio');
 // Draft status is editable by staff; it may veto issuance, never prove issuance or authenticate it.
 if(!['Pendiente de envío a WhatsApp','En revisión'].includes(draft.status))
  throw new Problem(409,'El borrador no admite nueva confirmación');
 if(typeof draft.request_notes!=='string'||draft.request_notes.length>3000||!/^\d{4}-\d{2}-\d{2}$/.test(draft.event_date)||
    !Number.isFinite(Date.parse(draft.created_at))||!Number.isFinite(Date.parse(draft.updated_at)))
  throw new Problem(422,'El borrador no tiene una revisión completa');
 const snapshot=Object.freeze({
  id:draft.id,created_by:draft.created_by,kind:draft.kind,status:draft.status,client_name:draft.client_name,
  venue:draft.venue,event_date:draft.event_date,event_description:draft.event_description,
  request_notes:draft.request_notes,created_at:draft.created_at,updated_at:draft.updated_at
 });
 if(typeof readProvenance!=='function')throw new Problem(503,'No se puede comprobar el origen de la solicitud');
 const source=await readProvenance(snapshot.id);
 const sealed=await sealPanelOrigin(snapshot);
 if(!source||source.origin!=='COMMERCIAL_PANEL'||source.schema!=='SERVER_ORIGIN_V1'||source.testMode!==false||
    source.draftId!==snapshot.id||source.staffId!==staffId||!digest(source.sealedPayloadHash)||source.sealedPayloadHash!==sealed)
  throw new Problem(409,'Solo se puede emitir un borrador creado y verificado por el Panel');
 const notes=snapshot.request_notes.split('\n');
 if(!notes[0].startsWith(prefix)||notes.slice(1).some(l=>l.startsWith(prefix)))throw new Problem(422,'Especificación del Panel no válida');
 let spec;try{spec=JSON.parse(notes[0].slice(prefix.length));}catch{throw new Problem(422,'Especificación del Panel no válida');}
 if(spec?.mode!=='bundle'||!Array.isArray(spec.lines)||spec.lines.length<1||spec.lines.length>2||spec.plan?.transport!=='Coche')
  throw new Problem(422,'Este tipo de presupuesto aún no admite generación automática');
 if(spec.totalCents!==null&&!price(spec.totalCents))throw new Problem(422,'El importe indicado no es válido');
 const trusted=await calculate(snapshot); // validates approved catalog, allowed renderer, fiscal and extras using server inputs
 if(!price(trusted?.totalCents)||!digest(trusted?.rendererDigest))throw new Problem(409,'No se obtuvo una valoración comercial verificada');
 if(spec.totalCents!==null&&spec.totalCents!==trusted.totalCents)
  throw new Problem(409,'El importe manual no coincide con el cálculo comercial');
 const value:Review={draftId:draft.id,staffId,snapshotHash:await hash(JSON.stringify(snapshot)),
  rendererDigest:trusted.rendererDigest,totalCents:trusted.totalCents,internalDelivery:true,testMode:false};
 return {snapshot,value,canonical:JSON.stringify(value)};
}

export async function makePanelReview(
 args:{draft:Draft;staffId:string;testMode:unknown;calculate:Calculates;readProvenance:ReadProvenance;secret:string;now:number}
){
 const {value,canonical}=await prepare(args.draft,args.staffId,args.testMode,args.calculate,args.readProvenance);
 const reviewHash=await hash(contract+':'+canonical),expiresAt=args.now+lifetime;
 const ticket=[contract,expiresAt,reviewHash,await mac(args.secret,contract+':ticket:'+expiresAt+':'+reviewHash)].join('.');
 return {draftId:value.draftId,totalCents:value.totalCents,ticket,expiresAt,deliveryScope:'internal_pdf_copy_only'};
}

export async function authorizePanelReview(
 args:{draft:Draft;staffId:string;testMode:unknown;calculate:Calculates;readProvenance:ReadProvenance;secret:string;now:number;
  ticket:unknown; reviewedCents:unknown;authorize:unknown;authorizeInternalCopy:unknown}
){
 // These booleans attest a deliberate click; they do not enable deployment or accept a recipient from the client.
 if(args.authorize!==true||args.authorizeInternalCopy!==true||!price(args.reviewedCents)||typeof args.ticket!=='string'||args.ticket.length>180)
  throw new Problem(422,'Confirma el importe y la copia interna de este presupuesto');
 const [version,expiry,reviewHash,tag,...extra]=args.ticket.split('.');
 if(version!==contract||!/^[0-9]{10}$/.test(expiry||'')||!digest(reviewHash)||!digest(tag)||extra.length||
    Number(expiry)<=args.now||Number(expiry)>args.now+lifetime||
    !await verify(args.secret,contract+':ticket:'+expiry+':'+reviewHash,tag))
  throw new Problem(409,'La revisión no es válida o ha caducado');
 const current=await prepare(args.draft,args.staffId,args.testMode,args.calculate,args.readProvenance);
 if(await hash(contract+':'+current.canonical)!==reviewHash||current.value.totalCents!==args.reviewedCents)
  throw new Problem(409,'Han cambiado el borrador o el cálculo comercial. Revisa antes de confirmar');
 return {origin:'COMMERCIAL_PANEL',draftId:current.value.draftId,staffId:current.value.staffId,reviewHash,
  approved:true,approvedTotalCents:current.value.totalCents,rendererDigest:current.value.rendererDigest,
  snapshot:current.snapshot,internalDeliveryAllowed:true,testMode:false};
}
