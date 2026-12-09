/* Read-only adapter for the existing RLS-protected tables. */
(function(root){
'use strict';
const staff=r=>r==='admin'||r==='sales';
function catalogKey(year,row){return 'catalog:'+year+':'+row;}
function pick(r,names){return Object.fromEntries(names.map(k=>[k,r?.[k]??null]));}
function project(portal,catalog){
 const events=portal.filter(x=>x.is_test===false).map(x=>({...pick(x,['title','venue','event_date','status','quote_terms_id','performance','schedule_notes']),key:'portal:'+x.id,eventId:x.id,origin:'portal'}));
 return events.concat(catalog.map(x=>({...pick(x,['year','source_row','event_date','schedule','venue','quote_number']),hasDocument:Boolean(x.contract_url),key:catalogKey(x.year,x.source_row),origin:'catalog'}))).sort((a,b)=>(a.event_date||'').localeCompare(b.event_date||'')||a.key.localeCompare(b.key));
}
function details(event,quote,contracts,payments,assignments,roster,role,area){
 if(!staff(role)||(area==='admin'&&role!=='admin'))return null;
 const latest=contracts.find(c=>c.state==='signed'&&c.signed_at)??contracts[0];
 const common={origin:event.origin,date:event.event_date,status:event.status,quote:quote?.quote_number??event.quote_number,version:quote?.version??null,contract:latest?.state==='signed'&&!latest.signed_at?null:latest?.state??null,hasDocument:event.hasDocument};
 if(area==='rrhh'){
  const names=new Map(roster.map(p=>[p.id,p]));
  const crew=assignments.map(a=>({name:names.get(a.artist_id)?.display_name??'Colaborador no disponible',slot:a.role_in_event}));
  return {...common,venue:event.venue,schedule:event.schedule_notes||event.schedule,performance:event.performance,crew,activeRosterCount:roster.filter(x=>x.active).length};
 }
 const ps=payments.map(p=>area==='admin'?pick(p,['label','status','due_on','amount_eur']):pick(p,['label','status','due_on']));
 return {...common,payments:ps,contracted:area==='admin'?quote?.total_payable_eur??null:null};
}
async function result(q){
 const r=await q;if(r.error||!Array.isArray(r.data))throw Error('No se pudo consultar la fuente.');
 return r.data;
}
async function list(db,role,year){
 if(!staff(role)||!/^(20[0-9]{2})$/.test(String(year)))throw Error('Consulta no disponible.');
 const [portal,catalog]=await Promise.all([
  result(db.from('events').select('id,title,venue,event_date,status,quote_terms_id,performance,schedule_notes,is_test').eq('is_test',false).gte('event_date',year+'-01-01').lte('event_date',year+'-12-31').order('event_date').order('id').limit(1000)),
  result(db.from('accounts_event_catalog').select('year,source_row,event_date,schedule,venue,quote_number,contract_url').eq('year',year).order('event_date').order('source_row').limit(1000))
 ]);
 return project(portal,catalog);
}
async function readDetails(db,role,area,e){
 if(!staff(role)||(area==='admin'&&role!=='admin')||!['admin','sales','rrhh'].includes(area))throw Error('Perfil no autorizado.');
 const portal=e.origin==='portal';
 const qs=area==='admin'?'quote_number,version,total_payable_eur':'quote_number,version';
 const ps=area==='admin'?'label,status,due_on,amount_eur':'label,status,due_on';
 const q=portal&&e.quote_terms_id?result(db.from('accepted_quote_terms').select(qs).eq('id',e.quote_terms_id).limit(1)):Promise.resolve([]);
 const c=portal?result(db.from('event_contracts').select('state,signed_at').eq('event_id',e.eventId).order('updated_at',{ascending:false})):Promise.resolve([]);
 const p=portal&&area!=='rrhh'?result(db.from('event_payment_schedule').select(ps).eq('event_id',e.eventId).order('due_on')):Promise.resolve([]);
 let a=Promise.resolve([]),r=Promise.resolve([]);
 if(area==='rrhh'){
  const keyed=db.from('fe_artist_assignments').select('artist_id,role_in_event');
  a=result(portal?keyed.eq('event_id',e.eventId):keyed.eq('catalog_year',e.year).eq('catalog_source_row',e.source_row));
  r=result(db.from('fe_artist_roster').select('id,display_name,active').order('display_name').limit(1000));
 }
 const [quote,contracts,payments,crew,roster]=await Promise.all([q,c,p,a,r]);
 return details(e,quote[0],contracts,payments,crew,roster,role,area);
}
const api={catalogKey,project,details,list,readDetails};
if(typeof module!=='undefined'&&module.exports)module.exports=api;else root.FEEventData=api;
})(globalThis);
