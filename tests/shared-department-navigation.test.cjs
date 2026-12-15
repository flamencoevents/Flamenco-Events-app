const assert=require('node:assert/strict');
const source=require('node:fs').readFileSync(require('node:path').join(__dirname,'../departments-nav.js'),'utf8');
const run=async(role,pathname,hash)=>{
 const calls=new Map(),loc={pathname:'/Flamenco-Events-app/'+pathname,hash,href:'https://test.invalid/Flamenco-Events-app/'+pathname+hash};
 class Element{constructor(tag){this.tagName=tag;this.children=[];this.attrs={};this.handlers={};this.className='';this.classes=new Set();this.classList={add:x=>this.classes.add(x),remove:x=>this.classes.delete(x)};this.hidden=false;}append(...xs){for(const x of xs){x.parent=this;this.children.push(x)}}replaceChildren(...xs){this.children=[];this.append(...xs)}setAttribute(k,v){this.attrs[k]=v}getAttribute(k){return this.attrs[k]}removeAttribute(k){delete this.attrs[k]}addEventListener(k,f){this.handlers[k]=f}emit(k,x={}){this.handlers[k]?.({target:this,preventDefault(){},...x})}contains(node){return this===node||this.children.some(c=>c.contains(node))}querySelectorAll(q){return this.children.flatMap(c=>[...(c.tagName===q?[c]:[]),...c.querySelectorAll(q)])}querySelector(q){return this.querySelectorAll(q)[0]}set href(h){this._href=new URL(h,loc.href).href}get href(){return this._href}focus(){doc.activeElement=this;this.parent?.emit('focusin',{target:this})}}
 const root=new Element('nav');const doc={getElementById:()=>root,createElement:t=>new Element(t),addEventListener:(k,f)=>calls.set('doc'+k,f)};
 const db={auth:{getUser:async()=>({data:{user:{id:'test'}}}),onAuthStateChange(){}},from(){const q={select:()=>q,eq:()=>q,maybeSingle:async()=>({data:{role}})};return q;}};
 const win={FE_PORTAL_CONFIG:{url:'x',anonKey:'x'},supabase:{createClient:()=>db},addEventListener:(k,f)=>calls.set(k,f)};
 new Function('document','window','location',source)(doc,win,loc);await new Promise(r=>setImmediate(r));
 const content=root.children[1],main=content?.children[0],sub=content?.children[1]; return {main,sub,content,doc,loc,calls,root};
};
(async()=>{
 const {main,sub,content,loc,calls,doc}=await run('admin','staff.html','#presupuesto/paso-2');
 assert.equal(main.children.length,4);assert.equal(sub.hidden,true);
 const [admin,mkt,commercial,hr]=main.children;commercial.emit('pointerenter',{pointerType:'mouse'});assert.equal(sub.hidden,false);assert.equal(sub.children.length,8);
 assert.equal(sub.children[2].attrs['aria-current'],'page');assert.equal(commercial.children[1].attrs['aria-expanded'],'true');
 content.emit('pointerleave',{pointerType:'mouse'});assert.equal(sub.hidden,true);
 commercial.children[1].emit('click',{detail:0});assert.equal(doc.activeElement,sub.children[0]);assert.equal(sub.hidden,false);
 content.emit('keydown',{key:'Escape'});assert.equal(doc.activeElement,commercial.children[1]);assert.equal(sub.hidden,true);assert.equal(commercial.children[1].attrs['aria-expanded'],'false');
 hr.emit('pointerenter',{pointerType:'touch'});assert.equal(sub.hidden,true);hr.children[1].emit('click',{detail:1});assert.equal(sub.children.length,2);
 hr.children[1].emit('click',{detail:1});assert.equal(sub.hidden,true);
 admin.emit('pointerenter',{pointerType:'mouse'});assert.ok(sub.children.some(x=>x.href.endsWith('balances.html')));assert.ok(sub.children.some(x=>x.href.endsWith('admin.html#facturacion')));
 mkt.emit('pointerenter',{pointerType:'mouse'});assert.ok(sub.children.some(x=>x.href.endsWith('marketing-planners.html')));
 commercial.emit('pointerenter',{pointerType:'mouse'});loc.hash='#enviados';calls.get('hashchange')();assert.equal(sub.children[4].attrs['aria-current'],'page');
 const sale=await run('sales','marketing-task.html','');assert.equal(sale.main.children.length,3);assert.equal(sale.main.children[1].children[0].attrs['aria-current'],'page');
 const metrics=await run('sales','marketing-metrics.html','');assert.equal(metrics.main.children[1].children[0].attrs['aria-current'],'page');
 const balanced=await run('admin','balances.html','');assert.equal(balanced.main.children[0].children[0].attrs['aria-current'],'page');
 const denied=await run('client','staff.html','');assert.equal(denied.root.hidden,true);
 console.log('PASS shared submenu: role isolation, admin/marketing/commercial/HR routes, desktop hover + leave, keyboard focus/Escape, touch toggle, hash and balances');
})().catch(e=>{console.error(e);process.exitCode=1;});