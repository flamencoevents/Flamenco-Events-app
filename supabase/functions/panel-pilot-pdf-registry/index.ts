import {database,route,runtime,settings} from '../_shared/bridge.ts';
import {signedRegistryCallback} from '../_shared/panel-registry.ts';

// Read-only pin lookup happens only after the native HMAC is verified.
Deno.serve(route(request=>signedRegistryCallback(request,{
 enabled:true,folderId:'',secret:settings().secret,
},()=>{const db=database();return {db,testMode:()=>runtime(db)};},Date.now,async()=>{
 const x=await database().rpc('panel_quote_pilot_window',{p_staff:null});
 if(x.error||!x.data)return null;
 return {folderId:x.data.folder_id,groupId:x.data.group_id};
})));
