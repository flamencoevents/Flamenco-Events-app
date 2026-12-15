"""Run with Python Playwright and Chromium. All network requests are intercepted."""
import argparse
import itertools
import mimetypes
import os
from pathlib import Path
import shutil
from urllib.parse import urlsplit, unquote
from playwright.sync_api import sync_playwright, expect

ROOT = Path(__file__).resolve().parents[1]
BASE = "https://gestion.flamencoevents.net/"  # Routed entirely to local files below.
PAGES = "https://flamencoevents.github.io/Flamenco-Events-app/"
AUTH = """
window.supabase={createClient(){
 if(location.hash==='#fixture-login'){
   localStorage.setItem('role','admin');
   history.replaceState(null,'',location.pathname);
 }
 const listeners=[];
 const role=()=>localStorage.getItem('role');
 const db={auth:{
 getUser:async()=>({data:{user:role()?{id:'fixture',email:'equipo@example.invalid'}:null}}),
 onAuthStateChange(fn){listeners.push(fn)},
 async signInWithOtp({options}){window.fixtureCallback=options.emailRedirectTo;return {}},
 async signOut(){localStorage.removeItem('role');listeners.forEach(fn=>fn());return {}}
 },rpc:async()=>({data:[],error:null}),from(table){
 const q=new Proxy({}, {get(_,key){
 if(key==='then')return (resolve)=>resolve({data:[],error:null});
 if(key==='single'||key==='maybeSingle')return async()=>({data:table==='profiles'?{role:role()}:null,error:null});
 return ()=>q;
 }});return q;
 }};return db;
}};
"""


def serve(route):
    url = urlsplit(route.request.url)
    if url.hostname == "cdn.jsdelivr.net" and "supabase" in url.path:
        route.fulfill(content_type="application/javascript", body=AUTH)
    elif url.hostname == urlsplit(BASE).hostname or (
        url.hostname == urlsplit(PAGES).hostname and url.path.startswith(urlsplit(PAGES).path)
    ):
        path = url.path.removeprefix(urlsplit(PAGES).path) if url.hostname == urlsplit(PAGES).hostname else url.path
        file = (ROOT / (unquote(path).lstrip("/") or "index.html")).resolve()
        if ROOT in file.parents and file.is_file():
            route.fulfill(content_type=(mimetypes.guess_type(str(file))[0] or "application/octet-stream")+"; charset=utf-8", body=file.read_bytes())
        else:
            route.fulfill(status=404)
    else:
        route.abort()


def geometry(page):
    boxes = page.locator('.management-map .map-node,.map-hub').evaluate_all(
        'els=>els.map(e=>{const r=e.getBoundingClientRect();return [r.left,r.top,r.right,r.bottom]})')
    assert page.evaluate("document.documentElement.scrollWidth <= innerWidth"), page.url
    for a,b in itertools.combinations(boxes,2):
        assert a[2]<=b[0]+1 or b[2]<=a[0]+1 or a[3]<=b[1]+1 or b[3]<=a[1]+1, (page.url,a,b)
    expect(page.locator('.management-map .map-branch')).to_have_count(len(boxes)-1)
    expect(page.locator('.management-map .map-arrow')).to_have_count(len(boxes)-1)


def run(output):
    with sync_playwright() as pw:
        browser=pw.chromium.launch(executable_path=os.environ.get('CHROMIUM_PATH') or shutil.which('chromium'),args=['--no-sandbox'])
        for width,height in [(1341,634),(390,844),(320,640)]:
            ctx=browser.new_context(viewport={'width':width,'height':height},locale='es-ES')
            ctx.route('**/*',serve)
            page=ctx.new_page()
            page.set_default_timeout(6000)
            page.goto(BASE);page.wait_for_url(BASE+'portal.html');expect(page.locator('.management-map')).to_have_count(0)
            page.locator('input[name=email]').fill('equipo@example.invalid');page.locator('form button').click()
            callback=page.evaluate("window.fixtureCallback")
            assert callback==PAGES+'portal.html'
            page.goto(callback+'#fixture-login')
            expect(page.locator('.map-hub')).to_have_text('Gestión');geometry(page)
            # Each focus or hover must highlight the connector for that exact node.
            first = page.get_by_role('link', name='Administración', exact=True)
            branch = page.locator('.management-map svg g').first
            normal_width = branch.locator('.map-branch').evaluate('el => getComputedStyle(el).strokeWidth')
            first.focus()
            expect(branch).to_have_class('focused')
            expect(branch.locator('.map-branch')).to_have_css('stroke-width', '2px')
            assert normal_width != '2px'
            page.locator('.map-hub').focus()
            expect(branch).not_to_have_class('focused')
            if width == 1341:
                first.hover()
                expect(branch).to_have_class('pointed')
                page.locator('.map-hub').hover()
                expect(branch).not_to_have_class('pointed')
                page.emulate_media(reduced_motion='reduce')
                expect(page.locator('.management-map')).to_have_css('animation-name','none')
                expect(branch).to_have_css('transition-duration','0s')
                page.emulate_media(reduced_motion='no-preference')
                expect(page.locator('.management-map')).to_have_css('animation-name','map-appear')
            if output and width!=320: page.screenshot(path=output/f'gestion-{width}.png',full_page=True,animations='disabled')
            for dept,label in [('administracion','Administración'),('marketing','Marketing'),('comercial','Comercial'),('rrhh','RR. HH.')]:
                a=page.get_by_role('link',name=label,exact=True);a.focus();a.press('Enter')
                expect(page.locator('.map-hub')).to_have_text(label);geometry(page)
                for href in page.locator('.map-node a').evaluate_all("els=>els.map(a=>a.getAttribute('href'))"):
                    url=urlsplit(href);target=ROOT/url.path
                    assert target.is_file(),href
                    if url.fragment and url.path not in ('./rrhh.html','./staff.html'):
                        assert 'id="'+url.fragment+'"' in target.read_text() or 'id="'+url.fragment+'"' in (ROOT/'workflow.js').read_text(),href
                if output and width!=320:page.screenshot(path=output/f'{dept}-{width}.png',full_page=True,animations='disabled')
                page.go_back();expect(page.locator('.map-hub')).to_have_text('Gestión')
                page.go_forward();expect(page.locator('.map-hub')).to_have_text(label)
                page.get_by_role('link',name='Volver a Gestión',exact=False).click()
            for dept,link,selector in [('comercial','Nuevo presupuesto','form[data-fe-request=presupuesto]'),('rrhh','Percusionistas','[data-category=Percusionistas][aria-pressed=true]'),('rrhh','Alta de artista','#editor:not(.hidden)'),('marketing','Sectores','#sectores'),('administracion','Nueva solicitud de prueba','#test-enquiry'),('administracion','Calendario de eventos','#fe-events-calendar [role=dialog]')]:
                page.goto(callback+'#gestion/'+dept);page.get_by_role('link',name=link,exact=True).click()
                expect(page.locator(selector)).to_be_visible()
                if link=='Alta de artista':
                    page.locator('#cancel').click()
                    expect(page.locator('#editor')).to_be_hidden()
                    assert not page.url.endswith('#alta')
                page.go_back();expect(page.locator('.map-hub')).to_be_visible()
            page.locator('#signout').click();expect(page.locator('.management-map')).to_have_count(0)
            for role in ['sales','client']:
                page.evaluate("(r)=>localStorage.setItem('role',r)",role);page.goto(callback+'#gestion/administracion');page.reload()
                if role=='sales':
                    expect(page.locator('.map-node a')).to_have_count(3)
                    expect(page.get_by_role('link',name='Administración',exact=True)).to_have_count(0)
                    page.goto(PAGES+'admin.html');page.wait_for_url(PAGES+'staff.html')
                else:
                    expect(page.locator('.management-map')).to_have_count(0)
                    expect(page.get_by_text('Aún no tienes eventos',exact=False)).to_be_visible()
                    page.goto(PAGES+'admin.html');page.wait_for_url(callback)
                    expect(page.locator('.management-map')).to_have_count(0)
            page.evaluate("localStorage.removeItem('role')")
            page.goto(callback+'#gestion/comercial');page.reload();expect(page.locator('input[name=email]')).to_be_visible()
            expect(page.locator('.management-map')).to_have_count(0)
            ctx.close()
            print(f'{width}×{height}: access, four maps, geometry, keyboard, history, deep links and logout OK')
        browser.close()


if __name__=='__main__':
    parser=argparse.ArgumentParser();parser.add_argument('--screenshots',type=Path);args=parser.parse_args()
    if args.screenshots:args.screenshots.mkdir(parents=True,exist_ok=True)
    run(args.screenshots)
