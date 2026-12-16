import {database,route,runtime,settings} from '../_shared/bridge.ts';
import {signedRegistryCallback} from '../_shared/panel-registry.ts';
// SQL requires the exact, consumed, signed release and its privately verified
// PDF/destination. This endpoint neither issues a document nor sends a message.
Deno.serve(route(request=>signedRegistryCallback(request,{
 enabled:true,folderId:'',scopedReal:true,secret:settings().secret,
},()=>{const db=database();return {db,testMode:()=>runtime(db)};})));
