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
 a.equal((await api.handlePanelIssue(db,staff,cap,false)).enabled,false);
 flag='true';a.equal((await api.handlePanelIssue(db,staff,cap,true)).enabled,false);
 await a.rejects(()=>api.handlePanelIssue(db,staff,review,true),/no están activadas/);
 const noisy={...review,form:{...form,event_description:String.fromCharCode(92).repeat(2400)}};
 await a.rejects(()=>api.handlePanelIssue(db,staff,noisy,false),/requiere revisión/);
 for(const change of [{...spec,lines:[...spec.lines,...spec.lines]}, {...spec,details:{conditions:'otra cláusula'}},{...spec,billing:{mode:'business_full_invoice'}},
   {...spec,plan:{...spec.plan,cars:[{origin:'Salida',km:370,mileageCents:0}]}}])
  await a.rejects(()=>api.handlePanelIssue(db,staff,{...review,form:{...form,request_notes:formNotes(change)}},false),/requiere revisión/);
 a.equal(outs,0);a.equal(readCalls,0);a.equal(row.state,'prepared');
 const rec=await api.handlePanelIssue(db,staff,review,false);a.equal(rec.reviewed_total_cents,12345);a.equal(outs,0);
 const confirm={operation:'commercial_issue_quote',request_id:req,reviewed_total_cents:12345,confirmation_ticket:rec.confirmation_ticket,authorize:true,authorize_internal_copy:true};
 await a.rejects(()=>api.handlePanelIssue(db,foreign,confirm,false),/propia/);
 await a.rejects(()=>api.handlePanelIssue(db,staff,{...confirm,reviewed_total_cents:1},false),/cambiado/);
 await a.rejects(()=>api.handlePanelIssue(db,staff,{...confirm,authorize_internal_copy:false},false),/copia interna/);
 a.equal(outs,0);const issued=await api.handlePanelIssue(db,staff,confirm,false);a.equal(issued.delivery,'accepted');a.equal(issued.pdf_url,'https://drive.google.com/file/d/FixtureDoNotUse00000000001/view');a.equal(outs,1);
 await a.rejects(()=>api.handlePanelIssue(db,staff,confirm,false),/ya ha iniciado/);a.equal(outs,1);
 a.equal((await api.handlePanelIssue(db,staff,{operation:'commercial_issue_status',request_id:req},false)).state,'ready');a.equal(outs,1);
 row.state='prepared';const rec2=await api.handlePanelIssue(db,staff,review,false);pending=true;const uncertain=await api.handlePanelIssue(db,staff,{...confirm,confirmation_ticket:rec2.confirmation_ticket},false);
 a.equal(uncertain.delivery,'uncertain');a.equal(outs,2);
 await a.rejects(()=>api.handlePanelIssue(db,staff,{...confirm,confirmation_ticket:rec2.confirmation_ticket},false),/ya ha iniciado/);a.equal(outs,2);
 pending=false;signedResponse=false;await a.rejects(()=>api.signedPanelIssueOnce('commercial_issue_confirmed',{confirm_action:'issue',draft_id:fakeId,review_hash:hash,internal_delivery_allowed:true},req),/Unverified receipt/);a.equal(outs,3);
 console.log('PASS: test mode, ownership, price binding, explicit consent, replay, timeout and invalid signature');
})().catch(err=>{console.error(err);process.exit(1);});
