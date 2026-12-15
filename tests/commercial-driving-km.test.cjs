const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const crypto=require('node:crypto'),{stripTypeScriptTypes}=require('node:module');
const uuid='00000000-0000-4000-8000-000000000001',secret='s'.repeat(40);
const uuid='00000000-0000-4000-8000-000000000001';
test('edge validates staff before source calls, rejects spoofed actor, and allows only distance in response',async()=>{
 let handler,calls=0,result={status:'ok',km:165.46,secret:'never'};
 class Problem extends Error{constructor(status,message){super(message);this.status=status;}}
 const ctx=vm.createContext({Problem,Deno:{serve:h=>handler=h},route:h=>h,database:()=>({}),
 staff:async req=>{if(req.role!=='sales'&&req.role!=='admin')throw new Problem(403,'staff only');return {user:{id:uuid}}},
 body:async req=>req.body,runtime:async()=>true,
 scriptRead:async (op,b)=>{calls++;assert.equal(op,'commercial_driving_km');assert.equal(b.actor_id,uuid);assert.equal(b.origin,'Granada');return result;}});
 const src=fs.readFileSync('supabase/functions/quote-bridge/index.ts','utf8').replace(/^import.*\n/gm,'');
 vm.runInContext(stripTypeScriptTypes(src),ctx);
 const b={operation:'commercial_driving_km',origin:'  Granada ',destination:'Marbella'};
 await assert.rejects(handler({role:'client',body:b}),{status:403});
 await assert.rejects(handler({role:'sales',body:{...b,actor_id:uuid}}),{status:422});
 assert.equal(calls,0);
 assert.equal(JSON.stringify(await handler({role:'sales',body:b})),'{"km":165.46}');
 result={status:'rate_limited'};await assert.rejects(handler({role:'sales',body:b}),{status:429});
 result={status:'ok',km:190.123};await assert.rejects(handler({role:'admin',body:b}),{status:502});
});
