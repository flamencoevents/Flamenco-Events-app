import {database,runtime,verify,Problem,route} from '../_shared/bridge.ts';
import {runExpiry} from './worker.mjs';

// Dormant: mount only after migrations and the verified existing scheduler are integrated.
Deno.serve(route(async request=>{
 if(Deno.env.get('FE_PANEL_EXPIRY_ENABLED')!=='true')throw new Problem(503,'Avisos desactivados');
 const secret=Deno.env.get('FE_PANEL_EXPIRY_SCHEDULER_SECRET')||'';
 const timestamp=request.headers.get('x-fe-timestamp')||'';
 if(request.method!=='POST'||secret.length<32||!/^\d{10}$/.test(timestamp)||
    Math.abs(Math.floor(Date.now()/1000)-Number(timestamp))>45||
    !await verify(secret,'fe-panel-expiry-scheduler-v1:'+timestamp,request.headers.get('x-fe-signature')))
  throw new Problem(401,'Programador no autorizado');
 const host=Deno.env.get('FE_EXPIRY_GREEN_ORIGIN')||'',id=Deno.env.get('FE_EXPIRY_GREEN_INSTANCE')||'';
 const token=Deno.env.get('FE_EXPIRY_GREEN_TOKEN')||'',group=Deno.env.get('FE_EXPIRY_GREEN_GROUP')||'';
 if(!/^https:\/\/(?:[0-9]+\.)?api\.green-api\.com$/.test(host)||!/^\d{5,20}$/.test(id)||
    !/^[A-Za-z0-9_-]{16,160}$/.test(token)||!/^\d+(?:-\d+)?@g\.us$/.test(group))
  throw new Problem(503,'Destino interno no configurado');
 const db=database();
 async function green(method:'getGroupData'|'sendMessage',value:object){
  try{
   const r=await fetch(host+'/waInstance'+id+'/'+method+'/'+token,{
    method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(value),
    redirect:'error',signal:AbortSignal.timeout(6000),
   });
   if(!r.ok)return null;
   return await r.json();
  }catch{return null;}
 }
 async function rpc(fn:string,p_source_key:string,p_claim_id:string,more={}){
  const r=await db.rpc(fn,{p_source_key,p_claim_id,...more});
  if(r.error)throw new Problem(409,'No se pudo verificar el aviso');
  return r.data===true;
 }
 return runExpiry({
  uuid:()=>crypto.randomUUID(),testMode:()=>runtime(db),
  async groupVerified(){
   const data=await green('getGroupData',{groupId:group});
   return data?.groupId===group&&data?.subject==='PRES Y CONT AUTOM'&&data?.isCommunityAnnounce!==true;
  },
  async candidates(){
   const r=await db.from('fe_quote_followups').select('source_key').eq('brand','FLAMENCO_EVENTS')
    .eq('commercial_status','ENVIADO').eq('is_test',false).eq('reminder_status','PENDIENTE')
    .is('contract_requested_at',null).is('reminder_claim_id',null).not('generated_at','is',null)
    .lte('expires_at',new Date().toISOString()).order('expires_at').order('source_key').limit(8);
   if(r.error)throw new Problem(503,'No se pudo consultar la caducidad');
   return r.data.map((x:{source_key:string})=>x.source_key);
  },
  claim:(key:string,claim:string)=>rpc('claim_commercial_quote_expiry',key,claim),
  check:(key:string,claim:string)=>rpc('check_commercial_quote_expiry_claim',key,claim),
  finish:(key:string,claim:string,result:string,provider:string|null)=>rpc('finish_commercial_quote_expiry_claim',key,claim,{p_result:result,p_provider_id:provider}),
  async send(message:string){return (await green('sendMessage',{chatId:group,message}))?.idMessage??null;},
 });
}));
