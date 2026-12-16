export async function runExpiry(deps) {
 const stats={claimed:0,accepted:0,review:0};
 if(await deps.testMode()!==false)return stats;
 if(!await deps.groupVerified())throw Error('Grupo interno no verificado');
 const keys=await deps.candidates();
 if(!Array.isArray(keys)||keys.length>8)throw Error('Lote de caducidad inválido');
 for(const key of new Set(keys)){
  if(typeof key!=='string'||!/^\d{5,7}-v[1-9]\d?$/.test(key))continue;
  const id=deps.uuid();
  if(!await deps.claim(key,id))continue;
  stats.claimed++;
  let provider=null;
  try {
   if(await deps.testMode()===false && await deps.check(key,id)===true) {
    const value=await deps.send('Presupuesto '+key+' fuera de validez. Han transcurrido 15 días naturales desde su emisión.');
    if(typeof value==='string'&&/^[A-Za-z0-9_-]{1,200}$/.test(value))provider=value;
   }
  } catch { /* An uncertain external request is never retried. */ }
  // An uncertain acknowledgement leaves ENVIANDO, which is deliberately not eligible for retry.
  const final=await deps.finish(key,id,provider?'ACEPTADO_WHATSAPP':'REVISAR_ENVIO',provider);
  if(final!==true)throw Error('Seguimiento del aviso pendiente de conciliación');
  if(provider)stats.accepted++;else stats.review++;
 }
 return stats;
}
