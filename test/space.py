"""Optional integration check: serve the production bundle only inside a nested space."""
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from threading import Thread
from functools import partial
from playwright.sync_api import sync_playwright

dist = Path(__file__).resolve().parents[1] / 'dist'
prefix = '/spaces/room/'
assert (dist / 'index.html').exists(), 'Run npm run build first'

class Host(SimpleHTTPRequestHandler):
    def log_message(self, *args):
        pass

    def do_GET(self):
        if self.path == '/':
            self.send_response(200)
            self.send_header('Content-Type', 'text/html; charset=utf-8')
            self.end_headers()
            self.wfile.write(b'<!doctype html><link rel="icon" href="data:,"><iframe style="position:fixed;inset:0;width:100%;height:100%;border:0" src="/spaces/room/"></iframe>')
        elif self.path.startswith(prefix):
            self.path = self.path[len(prefix)-1:]
            super().do_GET()
        else:
            self.send_error(404)

with ThreadingHTTPServer(('127.0.0.1',0),partial(Host,directory=str(dist))) as server, sync_playwright() as pw:
    Thread(target=server.serve_forever,daemon=True).start()
    origin = 'http://127.0.0.1:%s' % server.server_port
    browser = pw.chromium.launch(channel='chromium', headless=True, args=['--enable-webgl','--enable-unsafe-swiftshader'])
    for width,height in [(1440,900),(412,855)]:
        page=browser.new_page(viewport={'width':width,'height':height})
        errors=[]
        loaded=set()
        page.on('pageerror',lambda e: errors.append(str(e)))
        page.on('requestfailed',lambda r: errors.append(r.url))
        page.on('response',lambda r: loaded.add(r.url) if r.ok else errors.append((r.url,r.status)))
        page.on('console',lambda m: errors.append(m.text[:512]) if m.type in ('error','warning') else None)
        page.goto(origin+'/')
        frame=page.frame_locator('iframe')
        frame.locator('#stage').wait_for()
        frame.locator('#loading').wait_for(state='hidden',timeout=90000)
        frame.locator('#wander').click()
        assert frame.locator('#wander').get_attribute('aria-pressed')=='false'
        if width<720:
            frame.locator('summary').click()
        for name in ['length','drop']:
            slider=frame.locator('#'+name)
            initial=slider.input_value()
            slider.press('ArrowLeft')
            assert slider.input_value()!=initial
            slider.press('ArrowRight')
        frame.locator('#reset').click()
        assert frame.locator('#wander').get_attribute('aria-pressed')=='true'
        page.keyboard.down('w')
        page.wait_for_timeout(800)
        page.keyboard.up('w')
        assert frame.locator('#wander').get_attribute('aria-pressed')=='false'
        frame.locator('#reset').click()
        page.mouse.move(width*.3,height*.45)
        page.mouse.down()
        page.mouse.move(width*.3+height*.48,height*.47,steps=10)
        page.mouse.up()
        page.wait_for_timeout(750)
        expected={origin+prefix+f.relative_to(dist).as_posix() for d in ('models','textures') for f in (dist/d).iterdir()}
        assert not expected-loaded,expected-loaded
        assert not errors,errors
        print(width,height,'OK',len(expected),'asset responses',flush=True)
        page.close()
    browser.close()
    server.shutdown()
