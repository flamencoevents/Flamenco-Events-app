import {database,route,runtime,settings} from '../_shared/bridge.ts';
import {signedRegistryCallback} from '../_shared/panel-registry.ts';

// Private service-to-service protocol: no browser credentials or public key
// provide authority. Draft only; runtime and independent feature gate fail closed.
Deno.serve(route(request=>signedRegistryCallback(request,{
 enabled:Deno.env.get('FE_PANEL_PDF_REGISTRY_ENABLED')==='true'&&Deno.env.get('FE_PANEL_ISSUE_ENABLED')==='true',
 folderId:Deno.env.get('FE_PANEL_DRIVE_FOLDER_ID')||'',
 secret:settings().secret,
},()=>{const db=database();return {db,testMode:()=>runtime(db)};})));
