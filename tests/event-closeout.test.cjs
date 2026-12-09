'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const m=require('../event-closeout-model.js');
test('SPS signed but still unpaid; FE advance paid; DF not sold',()=>{
 const s=m.fixtures(),[sps,fe,df]=s.events;
 assert.equal(sps.contract,'signed');
 assert.deepEqual(sps.payments.map(p=>m.paymentStatus(s,p)),['Vencido','Previsto']);
 assert.equal(m.paymentStatus(s,fe.payments[0]),'Cobrado');
 assert.equal(df.sale,'quoted');assert.equal(m.margin(df),null);
});
test('reconciliation is reversible; transfers and duplicates are excluded',()=>{
 const s=m.fixtures();assert.equal(m.link(s,'sales','m5','p1'),false);
 assert.equal(m.candidates(s,s.entries[1]).length,0);
 assert.equal(m.candidates(s,s.entries[2]).length,0);
 assert.equal(m.link(s,'admin','m5','p1'),true);
 assert.equal(m.link(s,'admin','m5','p1'),false);
 assert.equal(m.paymentStatus(s,s.events[0].payments[0]),'Cobrado');
 assert.equal(m.unlink(s,'admin','m5'),true);
 assert.equal(m.paymentStatus(s,s.events[0].payments[0]),'Vencido');
 assert.equal(m.link(s,'admin','m4','p4'),true);
});
test('call-time overlap and unsigned event block crew assignments; role changes are limited',()=>{
 const s=m.fixtures(),[sps,fe,df]=s.events;
 assert.equal(m.conflict(s,sps,'b'),true);
 assert.equal(m.assign(s,sps,'b','Música en directo','sales'),false);
 assert.equal(m.assign(s,sps,'e','Música en directo','client'),false);
 assert.equal(m.assign(s,sps,'e','Música en directo','sales'),true);
 assert.equal(m.assign(s,sps,'b','Música en directo','admin'),false);
 assert.equal(m.assign(s,df,'a','Formación','admin'),false);
 assert.equal(m.projection(s,sps,'sales','sales').crewReady,true);
});
test('role views do not send bank movement or margin to sales or HR',()=>{
 const s=m.fixtures(),e=s.events[1];
 assert.equal(m.projection(s,e,'admin','sales'),null);
 assert.equal(m.projection(s,e,'rrhh','client'),null);
 assert.equal(m.projection(s,e,'rrhh','admin').margin,undefined);
 assert.equal(m.projection(s,e,'sales','sales').payments,undefined);
 assert.deepEqual(m.projection(s,e,'admin','admin').margin,{planned:90000,actual:74000});
 assert.equal(m.margin(s.events[0]).actual,null);
});
