const test=require('node:test');
const assert=require('node:assert/strict');

test('only one eligible message, with status rechecked; ambiguous delivery is never resent',async()=>{
 const {runExpiry}=await import('../supabase/functions/panel-quote-expiry/worker.mjs');
 for(const outcome of ['accepted','cancelled','ambiguous']){
  let consumed=false;
  const seen=[];
  const deps={
   testMode:async()=>false,groupVerified:async()=>true,
   candidates:async()=>['15626-v1','X26-P000123','15626-v1'],
   uuid:()=> 'db-generated-test-uuid',
   claim:async()=>{if(consumed)return false;consumed=true;seen.push('claim');return true;},
   check:async()=>{seen.push('check');return outcome!=='cancelled';},
   send:async text=>{assert.match(text,/15626-v1 fuera de validez/);seen.push('send');if(outcome==='ambiguous')throw Error('timeout');return 'ack-id';},
   finish:async(_,__,result)=>{seen.push(result);return true;}
  };
  assert.deepEqual(await runExpiry(deps),{claimed:1,accepted:Number(outcome==='accepted'),review:Number(outcome!=='accepted')});
  assert.deepEqual(await runExpiry(deps),{claimed:0,accepted:0,review:0});
  assert.deepEqual(seen,['claim','check',...(outcome==='cancelled'?[]:['send']),outcome==='accepted'?'ACEPTADO_WHATSAPP':'REVISAR_ENVIO']);
 }
});

test('test mode and a group mismatch do not claim or send',async()=>{
 const {runExpiry}=await import('../supabase/functions/panel-quote-expiry/worker.mjs');
 const trap=()=>{throw Error('unexpected write');};
 assert.deepEqual(await runExpiry({testMode:async()=>true,groupVerified:trap}),{claimed:0,accepted:0,review:0});
 await assert.rejects(runExpiry({testMode:async()=>false,groupVerified:async()=>false,candidates:trap}),/Grupo interno/);
});
