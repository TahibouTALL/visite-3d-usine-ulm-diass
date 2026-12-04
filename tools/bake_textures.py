"""Pré-calcul des textures procédurales coûteuses (sol du hall, tôles, béton, tissus…) en images WebP.

La visite génère ces textures dans le navigateur ; cet outil les génère une fois, dans Edge ou Chrome sans interface,
et les enregistre dans assets/tex/ avec un manifeste. La visite lit ensuite ces images au lieu de les recalculer
(si une image manque, la texture est de nouveau générée). À relancer après toute modification de textures.js,
textures_details.js ou du plan masse (assets/data/zones.json), puis relancer tools/build_sw.py.

Usage :  python tools/bake_textures.py          (nécessite le module playwright)
"""
import asyncio, base64, functools, http.server, json, os, shutil, threading

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT = os.path.join(ROOT, 'assets', 'tex')


class Server(http.server.ThreadingHTTPServer):
    request_queue_size = 256
    daemon_threads = True


class Handler(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *a):
        pass


Handler.extensions_map['.js'] = 'text/javascript'


async def bake(port):
    from playwright.async_api import async_playwright
    async with async_playwright() as p:
        try:
            b = await p.chromium.launch(channel='msedge', headless=True)
        except Exception:
            b = await p.chromium.launch(headless=True)
        ctx = await b.new_context(service_workers='block', viewport={'width': 1280, 'height': 720})
        page = await ctx.new_page()
        await page.goto(f'http://127.0.0.1:{port}/?bake=1&nogov=1', wait_until='commit')
        await page.wait_for_function('window.__fzReady === true && !!window.__fzBake', timeout=300000, polling=250)
        items = await page.evaluate('window.__fzBake()')
        await b.close()
    return items


def main():
    srv = Server(('127.0.0.1', 0), functools.partial(Handler, directory=ROOT))
    threading.Thread(target=srv.serve_forever, daemon=True).start()
    try:
        items = asyncio.run(bake(srv.server_address[1]))
    finally:
        srv.shutdown()
    if os.path.isdir(OUT):
        shutil.rmtree(OUT)
    os.makedirs(OUT)
    man, total = {}, 0
    for it in items:
        man[it['key']] = it['entry']
        for name, b64 in it['files'].items():
            data = base64.b64decode(b64)
            total += len(data)
            with open(os.path.join(OUT, name), 'wb') as f:
                f.write(data)
    with open(os.path.join(OUT, 'manifest.json'), 'w', encoding='utf-8', newline='\n') as f:
        json.dump({'version': 1, 'textures': man}, f, ensure_ascii=False, indent=0)
    print(f'{len(man)} textures, {sum(len(i["files"]) for i in items)} images, {total / 1e6:.2f} Mo -> {OUT}')


if __name__ == '__main__':
    main()
