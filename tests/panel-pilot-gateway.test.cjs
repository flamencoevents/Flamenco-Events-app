const a=require('node:assert/strict'),{stripTypeScriptTypes}=require('node:module'),{createHmac,randomUUID}=require('node:crypto');
const source=require('node:fs').readFileSync(require('node:path').join(__dirname,'../supabase/functions/_shared/panel-issue.ts'),'utf8');
class Problem extends Error{constructor(status,message){super(message);this.status=status;}}
let flag='false',outs=0,readCalls=0,wireKind, signedResponse=true, pending=false;
globalThis.Deno={env:{get:()=>flag}};
const key='local synthetic HMAC key';
const mac=async(k,s)=>createHmac('sha256',k).update(s).digest('hex');
const verify=async(k,s,t)=>(await mac(k,s))===t;
const settings=()=>({secret:key});
const scriptUrl='https://script.google.com/macros/s/test/exec?fe_app_bridge=1';
const uuid=x=>typeof x==='string'&&/^[a-f0-9-]{36}$/.test(x);
const fakeId=randomUUID(),staff=randomUUID(),req=randomUUID(),hash='a'.repeat(64),foreign=randomUUID();
const row={draft_id:fakeId,staff_id:staff,request_id:req,state:'prepared',snapshot:{id:fakeId,created_by:staff}};
const db={rpc:async(_,q)=>{
 if(q.p_request!==req||q.p_staff!==staff)return {data:null};
 if(q.p_cmd==='prepare')row.snapshot={...q.p_data.form,id:fakeId,created_by:staff};
 if(q.p_cmd==='review')Object.assign(row,{state:'reviewed',review_hash:q.p_data.review_hash,reviewed_total_cents:q.p_data.approved_total_cents,review_expires_at:q.p_data.expires_at});
 if(q.p_cmd==='claim'){if(row.state!=='reviewed')return {data:null};row.state='issuing';}
 if(q.p_cmd==='finish'){row.state=q.p_data.state;row.receipt=q.p_data.receipt;}
 return {data:{...row}};
}};
const scriptRead=async(op,wire)=>{
 readCalls++;
 a.equal(wire.staff_id,staff);a.equal(wire.draft_id,fakeId);
 if(op==='commercial_issue_review')return {approved_total_cents:12345,review_hash:hash};
 if(op==='commercial_issue_status')return {state:'PDF_READY',file_id:'FixtureDoNotUse00000000001',delivery:'accepted'};
 throw Error('unexpected operation');
};
globalThis.fetch=async (url,options)=>{
 if(options.method==='POST'){
  outs++;wireKind=JSON.parse(JSON.parse(options.body).payload);
  a.equal(wireKind.confirm_action,'issue');a.equal(wireKind.draft_id,fakeId);a.equal(wireKind.request_id,req);
  a.equal(wireKind.review_hash,hash);a.equal(wireKind.internal_delivery_allowed,true);
  if(pending)throw Error('timeout after POST');
  return new Response(null,{status:303,headers:{location:'https://script.googleusercontent.com/mock'}});
 }
 a.equal(options.method,'GET');a.equal(url,'https://script.googleusercontent.com/mock');
 const timestamp=String(Math.floor(Date.now()/1000)),payload=JSON.stringify({request_id:wireKind.request_id,ok:true,data:{state:'PDF_READY',fileId:'FixtureDoNotUse00000000001',delivery:'accepted'}});
 return new Response(JSON.stringify({timestamp,payload,signature:signedResponse?await mac(key,'response:'+timestamp+'.'+payload):'0'.repeat(64)}));
};
const fn=stripTypeScriptTypes(source.replace(/^import .+$/m,'').replaceAll('export ',''));
const api=new Function('mac','verify','Problem','scriptRead','scriptUrl','settings','uuid',fn+'\nreturn {handlePanelIssue,signedPanelIssueOnce};')(mac,verify,Problem,scriptRead,scriptUrl,settings,uuid);
const spec={mode:'bundle',lines:[{code:'1.1',service:'Guitarra flamenca solista',detail:'',priceCents:null}],totalCents:null,
 plan:{transport:'Coche',flight:null,carRateCentsPerKm:16,technicalCrew:null,lodgingArtists:null,cars:[{origin:'Salida',km:370,mileageCents:11840}]},
 billing:{mode:'individual_reservation'},details:{}};
const notesTail='\nNúmero de servicios: 1\nPresentación de precios: Un único total\nTipo de cliente: Particular\nModalidad fiscal: Particular · reserva con IVA\nComisión: No\nSonido: Sí\nTarima: No\nTransporte: Coche\nImporte referencia:';
const formNotes=s=>'FE_QUOTE_SPEC_V1 '+JSON.stringify(s)+notesTail;
const details='Servicio 1: Guitarra flamenca solista\nDetalles de formación, pases y duración: Dos pases de 30 min.';
const form={client_name:'Prueba',venue:'Lugar',event_date:'2027-01-20',event_description:details,request_notes:formNotes(spec)};
const cap={operation:'commercial_issue_capabilities'};
const review={operation:'commercial_issue_review',request_id:req,form};

(async()=>{
 const pid=randomUUID(),folder='valid-fixture-private-folder01',group='123456@g.us',expires=new Date(Date.now()+600000).toISOString();
 const edgeEnv={FE_PANEL_PILOT_ENABLED:'true',FE_PANEL_PILOT_OWNER:staff,FE_PANEL_DRIVE_FOLDER_ID:folder,
  FE_PANEL_WHATSAPP_GROUP_ID:group,FE_PANEL_PILOT_UNTIL:expires};
 globalThis.Deno={env:{get:k=>edgeEnv[k]}};
 let used=false,offer=false,wire,posts=0;
 const rpc=db.rpc;
 db.rpc=async(name,q)=>{
  if(name==='panel_quote_pilot_window')return {data:q.p_staff===staff?{staff_id:staff,folder_id:folder,group_id:group,expires_at:expires}:null};
  if(name==='panel_quote_pilot_offer'){
   a.equal(q.p_staff,staff);a.equal(q.p_request,req);a.equal(q.p_folder,folder);a.equal(q.p_group,group);
   if(q.p_cmd==='prepare')offer=true;
   return {data:offer?{permit_id:pid,folder_id:folder,group_id:group,expires_at:expires,consumed:used}:null};
  }
  if(name==='consume_panel_quote_pilot'){
   a.equal(q.p_permit,pid);a.equal(q.p_authorized,true);a.equal(q.p_total,12345);
   if(used)return {data:null};
   used=true;row.state='issuing';return {data:{permit_id:pid,folder_id:folder,group_id:group,expires_at:expires}};
  }
  return rpc(name,q);
 };
 globalThis.fetch=async (url,opt)=>{
  posts++;wire=JSON.parse(JSON.parse(opt.body).payload);
  a.equal(wire.operation,'commercial_issue_pilot_confirmed');a.equal(wire.test_mode,true);
  a.deepEqual(wire.pilot_permit,{permit_id:pid,folder_id:folder,group_id:group,expires_at:expires});
  const timestamp=String(Math.floor(Date.now()/1000)),payload=JSON.stringify({request_id:req,ok:true,data:{state:'PDF_READY',fileId:'FixtureDoNotUse00000000001',delivery:'accepted'}});
  return new Response(JSON.stringify({timestamp,payload,signature:await mac(key,'response:'+timestamp+'.'+payload)}));
 };
 a.equal((await api.handlePanelIssue(db,foreign,cap,true)).enabled,false);
 a.equal((await api.handlePanelIssue(db,staff,cap,false)).enabled,false);
 a.equal((await api.handlePanelIssue(db,staff,cap,true)).pilot,true);
 await a.rejects(()=>api.handlePanelIssue(db,staff,review,true),/prueba interna/);
 const rec=await api.handlePanelIssue(db,staff,{...review,form:{...form,client_name:'PRUEBA INTERNA · SIN VALIDEZ COMERCIAL'}},true);
 a.equal(rec.pilot,true);a.equal(posts,0);
 const confirm={operation:'commercial_issue_quote',request_id:req,reviewed_total_cents:rec.reviewed_total_cents,confirmation_ticket:rec.confirmation_ticket,authorize:true,authorize_internal_copy:true};
 const x=await api.handlePanelIssue(db,staff,confirm,true);
 a.equal(x.delivery,'accepted');a.equal(posts,1);
 await a.rejects(()=>api.handlePanelIssue(db,staff,confirm,true));a.equal(posts,1);
 console.log('PASS explicit marked pilot, bound owner and exact one-shot confirmation while global test mode stays on');
})().catch(err=>{console.error(err);process.exit(1);});
