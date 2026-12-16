import {database,route,runtime,settings} from '../_shared/bridge.ts';
import {signedRegistryCallback} from '../_shared/panel-registry.ts';

// Runtime and independent feature gate fail closed. Native HMAC proves a
// verified private Drive PDF for one already consumed internal permit.
Deno.serve(route(request=>signedRegistryCallback(request,{
 enabled:Deno.env.get('FE_PANEL_PILOT_ENABLED')==='true',
 folderId:Deno.env.get('FE_PANEL_DRIVE_FOLDER_ID')||'',
 pilotGroup:Deno.env.get('FE_PANEL_WHATSAPP_GROUP_ID')||'',
 secret:settings().secret,
},()=>{const db=database();return {db,testMode:()=>runtime(db)};})));
