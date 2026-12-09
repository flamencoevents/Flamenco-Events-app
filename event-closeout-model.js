/* Synthetic-only exercise. No network, persistence, billing or messaging. */
(function(root){
'use strict';
const fixtures = () => ({
 events:[
  {id:'TEST-SPS',brand:'SPS',title:'Banda para boda',date:'2027-01-16',sale:'accepted',contract:'signed',call:'17:00',soundcheck:'17:30',start:'18:00',end:'22:00',venue:'Finca ficticia A',requirements:['Música en directo','Sonido'],revenue:320000, planned:190000, real:null,crew:[{person:'a',slot:'Sonido'}],payments:[{id:'p1',label:'Reserva',due:'2027-01-03',cents:100000},{id:'p2',label:'Saldo',due:'2027-01-16',cents:287200}]},
  {id:'TEST-FE',brand:'FE',title:'Suite flamenca',date:'2027-01-16',sale:'accepted',contract:'signed',call:'19:30',soundcheck:'19:45',start:'20:00',end:'23:00',venue:'Finca ficticia B',requirements:['Guitarra','Cante','Baile'],revenue:200000,planned:110000,real:126000,crew:[{person:'b',slot:'Guitarra'},{person:'c',slot:'Cante'},{person:'d',slot:'Baile'}],payments:[{id:'p3',label:'Reserva',due:'2027-01-03',cents:72600},{id:'p4',label:'Saldo',due:'2027-01-16',cents:169400}]},
  {id:'TEST-DF',brand:'DF',title:'Taller formativo',date:'2027-01-20',sale:'quoted',contract:'not_started',call:'10:30',soundcheck:'10:45',start:'11:00',end:'13:00',venue:'Centro ficticio',requirements:['Formación'],revenue:256000,planned:45000,real:null,crew:[],payments:[]}
 ],
 people:[{id:'a',name:'Técnica A'},{id:'b',name:'Artista B'},{id:'c',name:'Artista C'},{id:'d',name:'Artista D'},{id:'e',name:'Artista E'}],
 entries:[{id:'m1',date:'2027-01-02',label:'TEST-FE reserva',cents:72600,kind:'bank'},{id:'m2',date:'2027-01-04',label:'Ingreso sin referencia',cents:47000,kind:'bank'},{id:'m3',date:'2027-01-04',label:'Traspaso interno simulado',cents:25000,kind:'transfer'},{id:'m4',date:'2027-01-09',label:'TEST-FE saldo en efectivo',cents:169400,kind:'cash'},{id:'m5',date:'2027-01-08',label:'TEST-SPS anticipo',cents:100000,kind:'bank'}],
 matches:{m1:'p3'},today:'2027-01-10'
});
function paymentStatus(s,p){return Object.values(s.matches).includes(p.id)?'Cobrado':p.due<s.today?'Vencido':'Previsto';}
function candidates(s,m){if(m.kind==='transfer'||s.matches[m.id])return [];return s.events.filter(e=>e.sale==='accepted').flatMap(e=>e.payments.filter(p=>p.cents===m.cents&&paymentStatus(s,p)!=='Cobrado').map(p=>({p,e,exact:m.label.includes(e.id)}))).sort((a,b)=>Number(b.exact)-Number(a.exact));}
function link(s,role,entryId,paymentId){if(role!=='admin')return false;const m=s.entries.find(x=>x.id===entryId);if(!m||!candidates(s,m).some(x=>x.p.id===paymentId))return false;s.matches[m.id]=paymentId;return true;}
function unlink(s,role,id){if(role!=='admin'||!s.matches[id])return false;delete s.matches[id];return true;}
function conflict(s,e,person){return s.events.some(x=>x.id!==e.id&&x.date===e.date&&x.call<e.end&&e.call<x.end&&x.crew.some(c=>c.person===person));}
function assign(s,e,person,slot,role){if(!['admin','sales'].includes(role)||e.contract!=='signed'||!s.people.some(x=>x.id===person)||!e.requirements.includes(slot)||e.crew.some(c=>c.person===person||c.slot===slot)||conflict(s,e,person))return false;e.crew.push({person,slot});return true;}
function margin(e){return e.sale!=='accepted'?null:{planned:e.revenue-e.planned,actual:e.real===null?null:e.revenue-e.real};}
function projection(s,e,area,role){if(!['admin','sales'].includes(role))return null;if(area==='admin'&&role!=='admin')return null;const item={id:e.id,brand:e.brand,title:e.title,date:e.date,sale:e.sale,contract:e.contract};if(area==='rrhh')return {...item,start:e.start,end:e.end,venue:e.venue,call:e.call,soundcheck:e.soundcheck,requirements:e.requirements,crew:e.crew};if(area==='sales')return {...item,paymentSummary:e.payments.map(p=>({label:p.label,status:paymentStatus(s,p)})),crewReady:e.crew.length>=e.requirements.length};if(area==='admin')return {...item,payments:e.payments.map(p=>({...p,status:paymentStatus(s,p)})),margin:margin(e)};return null;}
const api={fixtures,paymentStatus,candidates,link,unlink,conflict,assign,margin,projection};
if(typeof module!=='undefined'&&module.exports)module.exports=api;else root.FEEventTrial=api;
})(globalThis);
