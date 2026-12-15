/* Client controller for staff-only quote review and explicit issuance. No startup or background operations. */
(function(root){
'use strict';
const UUID=/^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i;
const capsOp='commercial_issue_capabilities',reviewOp='commercial_issue_review',issueOp='commercial_issue_quote',statusOp='commercial_issue_status';
const keys=['client_name','venue','event_date','event_description','request_notes'];
const max=[160,200,10,5000,3000];
const cents=x=>Number.isSafeInteger(x)&&x>=1&&x<=999999999;
function eligible(spec){
 return spec?.mode==='bundle'&&Array.isArray(spec.lines)&&spec.lines.length>=1&&spec.lines.length<=2&&spec.plan?.transport==='Coche';
}
function freezeForm(row){
 if(!row||!keys.every(k=>typeof row[k]==='string'))return null;
 const form=Object.fromEntries(keys.map(k=>[k,row[k].trim()]));
 if(!keys.every((k,i)=>form[k].length<=max[i]&&!/[\x00-\x08\x0b\x0c\x0e-\x1f\x7f]/.test(form[k]))||
    !/^\d{4}-\d{2}-\d{2}$/.test(form.event_date)||form.client_name.length<2||form.venue.length<2||
    !form.event_description||!form.request_notes.startsWith('FE_QUOTE_SPEC_V1 ')||
    new TextEncoder().encode(JSON.stringify(form)).length>5400)return null;
 return Object.freeze(form);
}
function parseReview(data,id){
 if(data?.request_id!==id||data.currency!=='EUR'||!cents(data.reviewed_total_cents)||typeof data.confirmation_ticket!=='string'||
    !/^[A-Za-z0-9_.-]{16,512}$/.test(data.confirmation_ticket))return null;
 return {total:data.reviewed_total_cents,ticket:data.confirmation_ticket};
}
function receipt(data,id){
 if(data?.request_id!==id||!['pending','ready','review'].includes(data.state)||!['not_started','accepted','uncertain'].includes(data.delivery))return null;
 let url='';
 if(typeof data.pdf_url==='string'&&/^https:\/\/drive\.google\.com\/file\/d\/[A-Za-z0-9_-]{20,100}\/view(?:\?resourcekey=[A-Za-z0-9_-]{1,160})?$/.test(data.pdf_url))url=data.pdf_url;
 if((data.state==='ready'&&!url)||(data.delivery==='accepted'&&!url)||(data.pdf_url&&!url))return null;
 return {state:data.state,delivery:data.delivery,url};
}
function markerKey(owner,id){return 'flamenco-events:staff:quote-issue-state:v1:'+owner+':'+id;}
function marker(stores,owner,id,value){
 if(typeof owner!=='string'||!owner||!UUID.test(id||''))return false;
 const k=markerKey(owner,id);
 let previous=false;
 for(const store of stores)try{const x=store?.getItem(k);if(x==='issued'){previous='issued';break;}if(x==='review')previous='review';}catch{}
 if(!value)return previous;
 if(value==='review'&&previous==='issued')return false;
 let saved=false;
 for(const store of stores)try{store?.setItem(k,value);if(store?.getItem(k)===value)saved=true;}catch{}
 return saved;
}
function create(invoke,remember){
 const current=new Map();
 const key=(owner,id)=>owner+':'+id;
 const find=(owner,id)=>current.get(key(owner,id));
 function forget(owner){for(const [k,s] of current)if(s.owner===owner)current.delete(k);}
 function recover(owner,id){
  const found=find(owner,id);if(found)return found;
  if(!remember(owner,id))return null;
  const s={owner,id,phase:'status_only'};current.set(key(owner,id),s);return s;
 }
 async function start({owner,id,row,spec,active,onReviewing}){
  if(typeof owner!=='string'||!owner||!UUID.test(id||'')||!active())return {phase:'unavailable'};
  const previous=recover(owner,id);if(previous)return previous;
  if(!eligible(spec))return {phase:'legacy',reason:'unsupported'};
  const source=freezeForm(row);if(!source)return {phase:'invalid_form'};
  let capability;
  try{capability=await invoke({operation:capsOp});}catch{return {phase:'unavailable'};}
  if(!active())return {phase:'unavailable'};
  const code=capability?.error?.context?.status;
  // Known legacy route responses cannot have launched generation. Unknown network/auth errors do not save or issue.
  if((capability?.data?.version===1&&capability?.data?.enabled===false)||[404,422,501].includes(code))return {phase:'legacy',reason:'unavailable'};
  if(capability?.error||capability?.data?.version!==1||capability?.data?.enabled!==true)return {phase:'unavailable'};
  const concurrent=recover(owner,id);if(concurrent)return concurrent;
  if(!remember(owner,id,'review'))return {phase:'unavailable'};
  const s={owner,id,phase:'reviewing',source};current.set(key(owner,id),s);onReviewing?.(s);
  try{
   const reply=await invoke({operation:reviewOp,request_id:id,form:source});
   const parsed=!reply?.error&&parseReview(reply?.data,id);
   if(!parsed){s.phase='review_failed';return s;}
   s.quote=parsed;s.phase='review_ready';
  }catch{s.phase='review_failed';}
  return s;
 }
 async function confirm(owner,id,active){
  const s=find(owner,id);
  if(!s||s.phase!=='review_ready'||!s.quote||!active())return s;
  if(remember(owner,id)==='issued'){s.phase='status_only';delete s.quote;return s;}
  if(!remember(owner,id,'issued')){s.phase='review_failed';return s;}
  s.phase='issuing';
  const review=s.quote;delete s.quote;
  try{
   const reply=await invoke({operation:issueOp,request_id:id,authorize:true,authorize_internal_copy:true,reviewed_total_cents:review.total,confirmation_ticket:review.ticket});
   const parsed=!reply?.error&&receipt(reply?.data,id);
   if(!parsed){s.phase='uncertain';return s;}
   s.phase='result';s.receipt=parsed;
  }catch{s.phase='uncertain';}
  return s;
 }
 async function readStatus(owner,id,active){
  const s=recover(owner,id);
  if(!s||!['result','uncertain','status_only','review_failed','status_failed'].includes(s.phase)||!active())return s;
  s.phase='checking_status';
  try{
   const reply=await invoke({operation:statusOp,request_id:id});
   const parsed=!reply?.error&&receipt(reply?.data,id);
   if(!parsed){s.phase='status_failed';return s;}
   s.phase='result';s.receipt=parsed;
  }catch{s.phase='status_failed';}
  return s;
 }
 return {start,confirm,readStatus,recover,forget,find};
}
root.FECommercialQuoteIssue={create,eligible,freezeForm,parseReview,receipt,marker};
})(window);
