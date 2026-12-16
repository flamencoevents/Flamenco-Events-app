const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const src=fs.readFileSync('commercial-dashboard-v2.js','utf8');
const cost=src.slice(src.indexOf('function quoteCostPreview('),src.indexOf('function quoteEconomicBreakdown('));
const fn=new Function(cost+'\nreturn {cost:quoteCostPreview,numbers:quoteReviewNumbers};')();
test('a known hotel price without nights is partial, not a fiscal total',()=>{
 const plan={lodgingArtists:2,cars:[{mileageCents:6400}]};
 const missing=fn.cost({plan,details:{hotel:18000}});
 assert.deepEqual(missing.pending,['Noches de alojamiento']);
 assert.equal(missing.knownCents,24400);
 assert.equal(fn.numbers([89700],missing,true,'individual_reservation',false).taxes,null);
 const complete=fn.cost({plan,details:{hotel:18000,nights:2}});
 assert.deepEqual(complete.pending,[]);
 assert.ok(fn.numbers([89700],complete,true,'individual_reservation',false).taxes.total>0);
});
test('a manual alternative is an indicated amount, not the emitted final price',()=>{
 assert.doesNotMatch(src,/Precio final opción/);
 assert.match(src,/Importe indicado de la opción '.+pendiente de revisión/);
 assert.match(src,/const financialDifference=title&&!costs\.pending\.length/);
});