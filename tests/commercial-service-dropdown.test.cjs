const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const vm=require('node:vm');
const source=fs.readFileSync('commercial-dashboard-v2.js','utf8');
const staff=fs.readFileSync('staff.html','utf8');
const ctx={window:{},URL};
vm.runInNewContext(source.replace('})(window);','root.check={renderRequest,renderSent,fixtureSent:(official,history)=>{quotes=official;manualCanvaRows=history},internalPilotPdf,renderInternalPilotPdfs,collectRequestServices,formatRequest,requestNotes,quoteSpecRecord,usesLegacyQuote,renderSavedRequest,quoteSummary,quoteCostPreview,setRates:(owner,prices)=>{quoteDraftOwner=owner;quoteRates={owner,status:"ready",items:new Map(prices)}},persistQuoteRequest,mockDb:db=>{database=db}};})(window);'),ctx);
const api=ctx.window.check;
const form=(data)=>new URLSearchParams(data);
const saved=(data)=>{
 const d=form(data);if(d.get('quote_wizard')==='1'){if(!d.has('client_type'))d.set('client_type','Particular');if(!d.has('quote_fiscal_mode'))d.set('quote_fiscal_mode','individual_reservation');}const s=api.collectRequestServices(d,'presupuesto');
 return {id:'ficticio',kind:'presupuesto',status:'draft',client_name:'Prueba',venue:'Ensayo',created_at:'2026-12-15T12:00:00Z',event_description:s.description,request_notes:api.requestNotes(d,s)};
};
test('quote shows three service/option slots, 14 labels, and separate logistics controls',()=>{
 const html=api.renderRequest('presupuesto');
 const first=html.match(/<select name="quote_product_0" required>([\s\S]*?)<\/select>/)[1];
 assert.equal((first.match(/<option value="\d">/g)||[]).length,4);
 assert.match(first,/Son del Alma/);
 assert.doesNotMatch(first,/Dúo Son del Alma|€|https:\/\/|@/);
 assert.match(html,/data-quote-subproduct="0" hidden/);
 assert.match(html,/<select name="catalog_service" disabled>/);
 for(const name of ['quote_mode','catalog_third','quote_amount_2','car_origin_0','car_km_0','flight_from','flight_to','flight_quote','quote_tolls','quote_nights','quote_hotel','quote_meals','quote_extras','quote_vat','quote_fiscal_mode','quote_invoice_details','quote_conditions']){
  assert.match(html,new RegExp('name="'+name+'"'));
 }
 assert.equal((html.match(/name="transport"/g)||[]).length,1);
 assert.equal((html.match(/name="commission"/g)||[]).length,1);
 assert.doesNotMatch(html,/Número de presupuesto anterior/);
 assert.match(staff,/commercial-dashboard-v2\.js\?v=[a-z0-9-]+/);
 assert.doesNotMatch(html,/car_rate_|car_fuel_|name="quote_fuel"|Geoportal/);
 assert.match(html,/0,16 €\/km/);
});
test('three services keep one total and are not passed to the incompatible bot',()=>{
 const row=saved({quote_mode:'bundle',catalog_service:'Dúo Son del Alma',catalog_second:'DJ para barra libre',catalog_third:'Sonorización',price:'1850,25',event_description:'Dos pases'});
 const s=api.quoteSpecRecord(row);
 assert.equal(s.totalCents,185025);
 assert.equal(s.lines.length,3);
 assert.equal(s.lines[0].code,'2.1');assert.equal(s.lines[2].code,'4.2');
 assert.ok(s.lines.every(l=>l.priceCents===null));
 assert.match(row.event_description,/Servicio 3: Sonorización/);
 assert.equal(api.formatRequest(row),'');
 const card=api.renderSavedRequest(row);
 assert.match(card,/Importe indicado<\/dt><dd>1850,25/);
 assert.doesNotMatch(card,/wa\.me|data-fe-copy/);
});
test('alternatives each retain their exact amount and are never summed',()=>{
 const row=saved({quote_mode:'alternatives',catalog_service:'Dúo Son del Alma',catalog_second:'DJ para barra libre',catalog_third:'custom',quote_detail_2:'Dúo y DJ con sonido',quote_amount_0:'1250,50',quote_amount_1:'750.09',quote_amount_2:'1500',price:'9999'});
 const s=api.quoteSpecRecord(row);
 assert.equal(s.totalCents,null);
 assert.deepEqual(Array.from(s.lines,l=>l.priceCents),[125050,75009,150000]);
 assert.match(row.event_description,/Opción 3: Dúo y DJ con sonido · Precio final:/);
 assert.match(row.request_notes,/no se suman/);
 assert.doesNotMatch(row.request_notes,/9999/);
 assert.equal(api.formatRequest(row),'');
 assert.doesNotMatch(api.renderSavedRequest(row),/Total conjunto|data-fe-copy/);
});
test('with two alternatives a third price is unnecessary; missing required data is rejected',()=>{
 const base={quote_mode:'alternatives',catalog_service:'Sonorización',catalog_second:'DJ para barra libre',quote_amount_0:'350',quote_amount_1:'600'};
 assert.equal(api.quoteSpecRecord(saved(base)).lines.length,2);
 assert.throws(()=>saved({...base,catalog_second:''}),/segunda opción/);
 assert.throws(()=>saved({...base,quote_amount_1:''}),/Opción 2/);
 assert.throws(()=>saved({...base,quote_amount_1:'12.45.0'}),/Opción 2/);
 assert.throws(()=>saved({catalog_service:'Sonorización',catalog_third:'DJ para barra libre'}),/sin saltar/);
 assert.throws(()=>saved({...base,catalog_second:'custom'}),/formación a medida/);
});
test('one or two services keep the legacy message without its structured metadata',()=>{
 for(const data of [{catalog_service:'Sonorización'},{catalog_service:'custom',quote_detail_0:'Guitarra y violín',catalog_second:'DJ para barra libre',event_description:'Dos pases'}]){
  const row=saved(data),legacy=api.formatRequest(row);
  assert.match(legacy,/^\/presupuesto\nNúmero de servicios: [12]/);
  assert.doesNotMatch(legacy,/FE_QUOTE_SPEC_V1/);
  assert.equal(legacy.match(/Servicio 1:/g).length,1);
 }
 const original={kind:'presupuesto',client_name:'Ficticio',venue:'Ensayo',request_notes:'Número de servicios: 1',event_description:'Dúo'};
 assert.match(api.formatRequest(original),/Servicio 1: Dúo/);
 assert.equal(api.formatRequest({...original,request_notes:'FE_QUOTE_SPEC_V1 corrupto'}),'');
});
test('logistics are stored separately and amounts are not added to quote totals',()=>{
 const row=saved({catalog_service:'Sonorización',price:'500',quote_distance_km:'240',quote_vehicles:'2',quote_fuel:'74,05',quote_flight:'0',quote_tolls:'12,30',quote_nights:'1',quote_hotel:'49',quote_meal_count:'3',quote_meals:'32,50',quote_extras_text:'Micrófono adicional',quote_extras:'15',quote_vat:'review',quote_irpf:'review',quote_invoice_details:'Factura a organizador',quote_conditions:'Montaje previo a las 16:00'});
 const s=api.quoteSpecRecord(row);
 assert.equal(s.totalCents,50000);assert.equal(s.details.distance_km,240);assert.equal(s.details.vehicles,2);
 assert.equal(s.details.fuel,7405);assert.equal(s.details.flight,0);assert.equal(s.details.meals,3250);
 assert.equal(s.details.vat,'review');assert.equal(s.details.irpf,'review');assert.equal(s.details.invoice_details,'Factura a organizador');
 assert.match(api.formatRequest(row),/Distancia total \(km\): 240/);
 assert.throws(()=>saved({catalog_service:'Sonorización',quote_distance_km:'-2'}),/entero/);
});
test('contracts keep their legacy form and notes',()=>{
 const html=api.renderRequest('contrato');
 assert.doesNotMatch(html,/catalog_service|quote_mode|quote_distance_km/);
 assert.match(html,/Número de presupuesto anterior/);
 assert.equal(api.collectRequestServices(form({event_description:'  texto previo ',service_count:'3'}),'contrato').description,'texto previo');
});
test('wizard plan saves car estimates, flight data and hotel separately, with no legacy sender',()=>{
 const row=saved({quote_wizard:'1',quote_mode:'alternatives',catalog_service:'Dúo Son del Alma',catalog_second:'Sonorización',transport:'Mixto',car_count:'2',car_origin_0:'Jerez',car_km_0:'100',car_rate_0:'7',car_fuel_0:'1,60',car_origin_1:'Sevilla',car_km_1:'48',flight_from:'SVQ',flight_to:'BCN',flight_out:'2027-06-22',flight_back:'2027-06-24',event_date:'2027-06-23',flight_pax:'3',flight_quote:'420,75',lodging_artists:'2',quote_nights:'1',wizard_tech:'1'});
 const spec=api.quoteSpecRecord(row);
 assert.deepEqual(Array.from(spec.plan.artistCounts),[2,0]);
 assert.equal(spec.plan.carRateCentsPerKm,16);
 assert.equal(spec.plan.cars[0].mileageCents,3200);assert.equal(spec.plan.cars[1].mileageCents,1536);
 assert.ok(!('consumption' in spec.plan.cars[0])&&!('eurPerL' in spec.plan.cars[0]));
 assert.equal(spec.plan.flight.secondFareCents,42075);assert.equal(spec.plan.flight.pax,3);
 assert.equal(spec.plan.lodgingArtists,2);assert.equal(spec.plan.technicalCrew,1);
 assert.equal(spec.totalCents,null);assert.equal(spec.lines[0].priceCents,null);
 assert.match(row.event_description,/Precio final por calcular/);assert.equal(api.formatRequest(row),'');
 const plain=saved({quote_wizard:'1',catalog_service:'Dúo Son del Alma',transport:'Por determinar'});
 assert.equal(api.formatRequest(plain),'');
 assert.throws(()=>saved({quote_wizard:'1',catalog_service:'Sonorización',transport:'Avión',flight_from:'OVD',flight_to:'OVD'}),/aeropuertos diferentes/);
});

test('step seven shows known expenses separately from the independently quoted options',()=>{
 const d=form({quote_wizard:'1',client_type:'Particular',quote_fiscal_mode:'individual_reservation',quote_mode:'alternatives',catalog_service:'Dúo Son del Alma',catalog_second:'Sonorización',quote_amount_0:'1250,50',quote_amount_1:'800',transport:'Coche',car_count:'2',car_origin_0:'Jerez',car_km_0:'100',car_rate_0:'7',car_fuel_0:'1,60',car_origin_1:'Cádiz',lodging_artists:'2',quote_hotel:'49',quote_meals:'32,50',quote_extras:'15',quote_vat:'review',client_name:'<nombre>',venue:'Lugar ficticio',event_date:'2027-06-10'});
 const spec=api.collectRequestServices(d,'presupuesto').spec,info=api.quoteCostPreview(spec);
 assert.equal(info.knownCents,12850);
 assert.ok(info.pending.includes('Kilometraje · vehículo 2'));
 const summary=api.quoteSummary(d);
 assert.match(summary,/128,50/);assert.match(summary,/1250,50/);assert.match(summary,/800,00/);
 assert.doesNotMatch(summary,/2050,50|Total conjunto|<nombre>/);
 assert.match(summary,/&lt;nombre&gt;/);
 assert.match(summary,/Los precios no se suman/);
 const single=form({quote_wizard:'1',client_type:'Particular',quote_fiscal_mode:'individual_reservation',catalog_service:'Sonorización',price:'900',lodging_artists:'0',quote_extras:'25'});
 assert.doesNotMatch(api.quoteSummary(single),/Precio final conjunto|900,00/);
 assert.doesNotMatch(api.quoteSummary(single),/925,00/);
});
test('diet allowances belong to page 4; extras and tax appear only on page 6',()=>{
 const html=api.renderRequest('presupuesto');
 const screen=n=>html.match(new RegExp('data-quote-step="'+(n-1)+'"[\\s\\S]*?<\\/section>'))[0];
 assert.match(screen(4),/Alojamiento y dietas/);
 assert.match(screen(4),/name="quote_meal_count"/);
 assert.match(screen(4),/name="quote_meals"/);
 assert.doesNotMatch(screen(4),/name="quote_extras"|name="quote_vat"/);
 assert.match(screen(5),/name="quote_fiscal_mode"/);
 assert.match(screen(5),/name="price"/);
 assert.match(screen(6),/name="quote_extras"/);
 assert.match(screen(6),/name="quote_vat"/);
 assert.match(screen(7),/data-wiz-recap/);
 assert.match(html,/<button type="submit" hidden>Confirmar<\/button>/);
 assert.doesNotMatch(html,/Confirmar guarda un borrador revisado/);
});
test('the three billing modes preserve user-entered prices and do not infer tax exemption',()=>{
 const base={quote_wizard:'1',catalog_service:'Dúo Son del Alma',price:'1000'};
 const cash=api.quoteSpecRecord(saved({...base,quote_fiscal_mode:'individual_full_invoice'}));
 assert.equal(cash.billing.paymentMethod,'cash');assert.equal(cash.billing.cashReview,'general_limit_reached');
 assert.equal(cash.billing.vatTreatment,'review_applicable');assert.equal(cash.totalCents,100000);
 const below=api.quoteSpecRecord(saved({...base,price:'999,99',quote_fiscal_mode:'individual_full_invoice'}));
 assert.equal(below.billing.cashReview,'check_full_transaction');
 const booking=api.quoteSpecRecord(saved({...base,quote_fiscal_mode:'individual_reservation'}));
 assert.equal(booking.billing.mode,'individual_reservation');assert.equal(booking.billing.vatTreatment,'review_advance_and_balance');
 const company=api.quoteSpecRecord(saved({...base,client_type:'Empresa',quote_fiscal_mode:'individual_full_invoice'}));
 assert.equal(company.billing.mode,'business_full_invoice');assert.equal(company.billing.invoicePercent,100);assert.equal(company.billing.indicativeProfessionalWithholdingPercent,15);
 assert.equal(company.billing.withholdingReview,'required');assert.equal(company.totalCents,100000);
 assert.throws(()=>saved({...base,quote_fiscal_mode:''}),/tipo de cliente/);
});
test('step five offers exactly three client modes; step six has no second selector',()=>{
 const html=api.renderRequest('presupuesto');
 const select=html.match(/<select name="quote_fiscal_mode" required>([\s\S]*?)<\/select>/)[1];
 assert.deepEqual(Array.from(select.matchAll(/<option value="([^"]+)"/g),m=>m[1]),['individual_full_invoice','individual_reservation','business_full_invoice']);
 assert.equal((html.match(/name="quote_fiscal_mode"/g)||[]).length,1);
 const company=api.quoteSpecRecord(saved({quote_wizard:'1',catalog_service:'Dúo Son del Alma',quote_fiscal_mode:'business_full_invoice'}));
 assert.equal(company.billing.mode,'business_full_invoice');
});
test('step markers are seven real links',()=>{
 const html=api.renderRequest('presupuesto');
 assert.equal((html.match(/<a href="#presupuesto\/paso-[1-7]" data-quote-jump="\d"/g)||[]).length,7);
});
test('authenticated price references stay separate from the final total',()=>{
 api.setRates('fictional-admin',[['2.1',74035],['4.1',51022]]);
 const opt=form({quote_wizard:'1',quote_mode:'alternatives',catalog_service:'Dúo Son del Alma',catalog_second:'DJ para barra libre',quote_amount_0:'1250',quote_amount_1:'800',quote_fiscal_mode:'individual_reservation'});
 const o=api.quoteSummary(opt);assert.match(o,/740,35/);assert.match(o,/510,22/);assert.doesNotMatch(o,/1250,57/);
 const combined=form({quote_wizard:'1',catalog_service:'Dúo Son del Alma',catalog_second:'DJ para barra libre',price:'1560,25',quote_fiscal_mode:'individual_reservation'});
 const c=api.quoteSummary(combined);assert.match(c,/Subtotal conocido antes de ajustes e impuestos[\s\S]*1250,57/);assert.doesNotMatch(c,/Precio final conjunto|1560,25/);
});
test('retry of the same draft confirms exactly one matching row for its owner',async()=>{
 const record={id:'fixture',kind:'presupuesto',client_name:'Prueba',venue:'Ensayo',event_date:'2027-01-02',event_description:'Dúo',request_notes:'Detalle',created_by:'verified-fixture'};
 let queries=[];
 api.mockDb({from:()=>({insert:()=>({select:()=>({single:async()=>({error:{code:'23505'}})})}),select:()=>({eq:(name,v)=>{queries.push([name,v]);return {eq:(n,w)=>{queries.push([n,w]);return {maybeSingle:async()=>({data:record})};}};}})})});
 assert.equal((await api.persistQuoteRequest(record,true)).data.id,'fixture');
 assert.deepEqual(queries,[['id','fixture'],['created_by','verified-fixture']]);
 await assert.rejects(api.persistQuoteRequest({...record,venue:'Otro'},true),/ya se confirmó/);
});
test('the chosen leaf belongs to its product and is the price key',()=>{
 const row=saved({quote_product_0:'2',catalog_service:'Dúo Son del Alma',quote_product_1:'4',catalog_second:'Sonorización'});
 const spec=api.quoteSpecRecord(row);
 assert.deepEqual(Array.from(spec.lines,l=>[l.productFamily,l.code]),[['2','2.1'],['4','4.2']]);
 assert.throws(()=>saved({quote_product_0:'2',catalog_service:'Sonorización'}),/subproducto/);
 assert.throws(()=>saved({quote_product_0:'2'}),/subproducto/);
 const custom=api.quoteSpecRecord(saved({quote_product_0:'custom',catalog_service:'custom',quote_detail_0:'Adaptación ficticia'}));
 assert.equal(custom.lines[0].productFamily,'custom');assert.equal(custom.lines[0].code,null);
});
test('formation is a separate polite region below the editable field',()=>{
 const html=api.renderRequest('presupuesto');
 assert.match(html,/<textarea name="event_description"[\s\S]*?<\/textarea><\/label><div class="fe-muted" data-quote-formation aria-live="polite" hidden>/);
});

test('kilometraje distingue 0 km de pendiente y redondea una vez por vehículo',()=>{
 const data={quote_wizard:'1',catalog_service:'Dúo Son del Alma',transport:'Coche',car_count:'2',car_origin_0:'Jerez',car_origin_1:'Cádiz',car_km_0:'12,34',car_km_1:'0'};
 const row=api.quoteSpecRecord(saved(data));
 assert.equal(row.plan.cars[0].mileageCents,395);
 assert.equal(row.plan.cars[1].mileageCents,0);
 assert.equal(api.quoteCostPreview(row).knownCents,395);
 assert.equal(api.quoteSpecRecord(saved({...data,car_km_1:''})).plan.cars[1].mileageCents,null);
 for(const km of ['-2','3.111','9999.01','10 000','1e3'])assert.throws(()=>saved({...data,car_km_1:km}),/kilómetros/);
 assert.equal(api.quoteCostPreview({plan:{cars:[{fuelCents:4321}]}}).knownCents,4321);
});

test('itemized summary reconciles each alternative or the single confirmed total without double-counting',()=>{
 api.setRates('fictional-admin',[['3.2',146280],['2.1',89700]]);
 const common={quote_wizard:'1',catalog_service:'Cuadro de baile Suite Flamenca II',transport:'Coche',car_count:'1',car_origin_0:'Belicena, Granada',car_km_0:'370',quote_tolls:'4,20',quote_extras:'15',quote_vat:'review',quote_fiscal_mode:'individual_reservation'};
 const text=api.quoteSummary(form({...common,price:'1600'}));
 assert.match(text,/1462,80/);
 assert.match(text,/Kilometraje · vehículo 1<\/dt><dd>118,40/);
 assert.match(text,/Peajes<\/dt><dd>4,20/);
 assert.match(text,/Extras<\/dt><dd>15,00/);
 assert.match(text,/Subtotal conocido antes de ajustes e impuestos<\/dt><dd>1600,40/);
 assert.doesNotMatch(text,/Diferencia entre el subtotal/);
 assert.doesNotMatch(text,/Precio final conjunto/);
 const blank=api.quoteSummary(form(common));
 assert.doesNotMatch(blank,/Precio final conjunto/);
 assert.doesNotMatch(blank,/Diferencia entre el subtotal/);
 const opts=api.quoteSummary(form({...common,quote_mode:'alternatives',catalog_second:'Dúo Son del Alma',quote_amount_0:'1700',quote_amount_1:'1040'}));
 assert.equal((opts.match(/Kilometraje · vehículo 1/g)||[]).length,2);
 assert.match(opts,/Importe indicado de la opción 1 \(pendiente de revisión\)<\/dt><dd>1700,00/);
 assert.match(opts,/Importe indicado de la opción 2 \(pendiente de revisión\)<\/dt><dd>1040,00/);
 assert.doesNotMatch(opts,/2740,00|Precio final (?:conjunto|opción [12])/);
});

test('wedding commission is 10% of known catalogue plus expenses and remains pending when expenses are missing',()=>{
 api.setRates('fictional-admin',[['3.2',146280]]);
 const source={quote_wizard:'1',catalog_service:'Cuadro de baile Suite Flamenca II',transport:'Coche',car_count:'1',car_origin_0:'Belicena, Granada',car_km_0:'370',commission:'Sí · 10%',quote_fiscal_mode:'individual_reservation'};
 const out=api.quoteSummary(form(source));
 assert.match(out,/Comisión wedding \(10 %\)<\/dt><dd>158,12/);
 assert.match(out,/Subtotal conocido antes de ajustes e impuestos<\/dt><dd>1739,32/);
 const missing=api.quoteSummary(form({...source,car_km_0:''}));
 assert.match(missing,/Comisión wedding \(10 %\)<\/dt><dd>Por calcular/);
});

test('VAT estimate distinguishes the three fiscal modes, with review and unresolved expenses safeguards',()=>{
 api.setRates('fictional-admin',[['3.2',100000]]);
 const base={quote_wizard:'1',catalog_service:'Cuadro de baile Suite Flamenca II'};
 const cash=api.quoteSummary(form({...base,quote_fiscal_mode:'individual_full_invoice'}));
 assert.match(cash,/IVA \(21 % orientativo\)<\/dt><dd>210,00/);
 assert.match(cash,/Total del presupuesto \(orientativo\)<\/dt><dd>1210,00/);
 const reservation=api.quoteSummary(form({...base,quote_fiscal_mode:'individual_reservation'}));
 assert.match(reservation,/IVA de la reserva \(21 % orientativo\)<\/dt><dd>54,93/);
 assert.match(reservation,/IVA del resto del servicio<\/dt><dd>Pendiente de revisión/);
 const business=api.quoteSummary(form({...base,quote_fiscal_mode:'business_full_invoice'}));
 assert.match(business,/IVA \(21 % orientativo\)<\/dt><dd>247,06/);
 assert.match(business,/Retención IRPF orientativa \(15 %, si procede\)<\/dt><dd>-176,47/);
 assert.match(business,/Datos del evento[\s\S]*Datos económicos/);
 const review=api.quoteSummary(form({...base,quote_fiscal_mode:'business_full_invoice',quote_vat:'review'}));
 assert.doesNotMatch(review,/247,06/);
 assert.match(review,/IVA<\/dt><dd>Revisar antes de emitir/);
});

test('saved receipt shows the same indicative total from preserved inputs, never the placeholder',()=>{
 api.setRates('fictional-admin',[['3.2',100000],['2.1',89700]]);
 const single=saved({quote_wizard:'1',catalog_service:'Cuadro de baile Suite Flamenca II',commission:'Sí · 10%',quote_fiscal_mode:'individual_full_invoice'});
 assert.match(api.renderSavedRequest(single),/Total del presupuesto \(orientativo\)<\/dt><dd>1331,00/);
 assert.doesNotMatch(api.renderSavedRequest(single),/Total conjunto pendiente de calcular/);
 assert.match(single.request_notes,/Comisión: Sí · 10%/);
 const unknown=saved({quote_wizard:'1',catalog_service:'custom',quote_detail_0:'Ensayo'});
 assert.doesNotMatch(api.renderSavedRequest(unknown),/Total conjunto pendiente de calcular|Total del presupuesto \(orientativo\)/);
 assert.match(api.renderSavedRequest(unknown),/No disponible con los datos actuales/);
 const alternatives=saved({quote_wizard:'1',quote_mode:'alternatives',catalog_service:'Cuadro de baile Suite Flamenca II',catalog_second:'Dúo Son del Alma',quote_fiscal_mode:'individual_reservation'});
 assert.match(api.renderSavedRequest(alternatives),/<h5>Opción 1<\/h5>[\s\S]*?Total del presupuesto/);
 assert.match(api.renderSavedRequest(alternatives),/<h5>Opción 2<\/h5>[\s\S]*?Total del presupuesto/);
});

test('verified pilot annotation shows the same private PDF in a separate section only',()=>{
 const r=saved({quote_wizard:'1',catalog_service:'Trío Son del Alma',quote_fiscal_mode:'individual_reservation'});r.client_name='Prueba de interfaz';
 r.id='11111111-1111-4111-8111-111111111111';
 const marker={draft_id:r.id,file_id:'FixtureDoNotUse00000000001',sha256:'a'.repeat(64),internal_delivery:'received',total_cents:147257};
 const withMarker=x=>({...r,request_notes:r.request_notes+'\nFE_INTERNAL_PILOT_PDF_V1 '+JSON.stringify(x)});
 const row=withMarker(marker);
 const view=api.renderInternalPilotPdfs([row,row]);
 assert.match(view,/Pruebas internas/);
 assert.match(view,/Copia interna recibida/);
 assert.doesNotMatch(view,/1472,57|Prueba de interfaz/);
 assert.equal((view.match(/<li class="fe-compact-quote-row">/g)||[]).length,1);
 assert.match(view,/https:\/\/drive\.google\.com\/file\/d\/FixtureDoNotUse00000000001\/view/);
 assert.equal(api.internalPilotPdf({...row,client_name:'Cliente real'}),null);
 assert.equal(api.internalPilotPdf(withMarker({...marker,draft_id:'otro'})),null);
 assert.equal(api.internalPilotPdf(withMarker({...marker,file_id:'javascript:alert(1)'})),null);
 assert.equal(api.internalPilotPdf({...row,request_notes:row.request_notes+'\nFE_INTERNAL_PILOT_PDF_V1 {}'}),null);
 assert.equal(api.renderInternalPilotPdfs([r]),'');
});

test('compact historical quote references deduplicate and sort by quote year then sequence',()=>{
 const official=(n,rev=1)=>({quote_number:n,source_key:n+'-v'+rev,revision:rev,commercial_status:'CERRADO',is_test:false,pdf_url:'',client_label:'NO MOSTRAR'});
 const historical=(number,id,extra={})=>({kind:'presupuesto',status:'Enviado manualmente',request_notes:'FE_MANUAL_CANVA_IMPORT_V1 '+JSON.stringify({number,canva_id:'DAabcdefgh'+id,canva_created_at:'2026-03-08T12:34:56.000Z',source:'owner_number_order',...extra})});
 const manual=[historical('15526','1'),historical('11026','2'),historical('15426','3'),historical('90025','2'),historical('99926','4',{source:'unverified'})];
 api.fixtureSent([official('11027'),official('15426'),official('15426',2),official('X27-P000109')],manual);
 const page=api.renderSent();const refs=[...page.matchAll(/fe-compact-quote-number">([^<]+)<\/span>/g)].map(m=>m[1]);
 assert.deepEqual(refs,['11027','X27-P000109','15526','15426','11026']);
 assert.equal((page.match(/selected>Contrato solicitado/g)||[]).length,3);
 assert.equal((page.match(/selected>Enviado/g)||[]).length,2);
 assert.doesNotMatch(page,/NO MOSTRAR|2026-03-08|DAabcd|canva\.com|<article/);
 assert.equal(api.usesLegacyQuote(manual[0]),false);
});

test('sent quote states save using the latest version and reject stale edits',async()=>{
 const note={textContent:''},testCtx={window:{},document:{getElementById:()=>note},URL};
 const row={source_key:'15526-v1',quote_number:'15526',revision:1,commercial_status:'ENVIADO',is_test:false,panel_status:null,panel_status_changed_at:null};
 const callList=[],version='2026-12-15T22:32:00Z';
 const db={async rpc(name,args){callList.push([name,JSON.parse(JSON.stringify(args))]);return {data:callList.length===1?[{panel_status:'CONFIRMADO',panel_status_changed_at:version}]:[]};}};
 vm.runInNewContext(source.replace('})(window);','root.check={renderSent,saveSentQuoteStatus,setup:(db,row)=>{active="enviados";actor={id:"staff"};role="sales";database=db;quotes=[row]}};})(window);'),testCtx);
 const ui=testCtx.window.check;ui.setup(db,row);
 assert.match(ui.renderSent(),/data-fe-sent-key="15526-v1"/);
 const control={dataset:{feSentKey:'15526-v1',feSentSource:'followup',feSentAt:'',feSentCurrent:'ENVIADO'},disabled:false,value:'CONFIRMADO',isConnected:true,closest(){return this;}};
 await ui.saveSentQuoteStatus({target:control});
 assert.match(ui.renderSent(),/value="CONFIRMADO" selected/);
 assert.equal(row.commercial_status,'ENVIADO');
 assert.deepEqual(callList[0],['set_sent_quote_panel_status',{p_source:'followup',p_key:'15526-v1',p_expected_at:null,p_next:'CONFIRMADO'}]);
 control.value='CANCELADO';
 await ui.saveSentQuoteStatus({target:control});
 assert.equal(callList[1][1].p_expected_at,version);
 assert.equal(control.value,'CONFIRMADO');
 assert.match(note.textContent,/Recarga/);
});

test('saved Suite Flamenca I quote keeps the same transport, commission, IVA and total as step seven',()=>{
 const fields={quote_wizard:'1',quote_product_0:'3',catalog_service:'Cuadro de baile Suite Flamenca I',
  transport:'Coche',car_count:'1',car_origin_0:'Granada',car_km_0:'125',lodging_artists:'0',
  commission:'Sí · 10%',quote_fiscal_mode:'individual_reservation'};
 const row=saved(fields);
 api.setRates('fictional-admin',[]);
 assert.match(api.renderSavedRequest(row),/data-quote-retry-rates/);
 assert.doesNotMatch(api.renderSavedRequest(row),/Total del presupuesto \(orientativo\)/);
 api.setRates('fictional-admin',[['3.1',100000]]);
 const receipt=api.renderSavedRequest(row),preview=api.quoteSummary(form(fields));
 for(const label of [/Kilometraje · vehículo 1<\/dt><dd>40,00/,/Comisión wedding \(10 %\)<\/dt><dd>104,00/,/IVA de la reserva/]) {
  assert.match(receipt,label);assert.match(preview,label);
 }
 const total=html=>html.match(/Total del presupuesto \(orientativo\)<\/dt><dd>([^<]+)/)?.[1];
 assert.ok(total(preview));assert.equal(total(receipt),total(preview));
 assert.equal(api.quoteSpecRecord(row).totalCents,null);
});
