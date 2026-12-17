import json, os, sys
D = os.path.dirname(os.path.abspath(__file__))
core_css = open(f'{D}/core.css').read()
core_js = open(f'{D}/icons.js').read() + '\n' + open(f'{D}/core.js').read()

def build(app):
    A = f'{D}/src/{app}'
    meta = json.load(open(f'{A}/meta.json'))
    css = open(f'{A}/app.css').read() if os.path.exists(f'{A}/app.css') else ''
    body = open(f'{A}/body.html').read()
    js = open(f'{A}/app.js').read()
    sample = json.load(open(f'{A}/sample.json')) if os.path.exists(f'{A}/sample.json') else {}
    sample_js = 'const SAMPLE=' + json.dumps(sample, ensure_ascii=False).replace('<', '\\u003c') + ';\n'
    html = f'''<!DOCTYPE html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>{meta['title']}</title>
<meta name="claude:search" content="{meta['search']}">
<script type="application/json" id="claude-artifacts-manifest">{{"permissions": ["full-access"]}}</script>
<style>
{core_css}
{css}
</style></head><body>
<header class="top"><div class="row"><div class="ttl"><canvas id="hicon" width="112" height="112" aria-hidden="true"></canvas><div><h1>{meta['h1']}</h1><div class="sub">{meta['sub']}</div></div></div>
<div class="vault">Vault: <code id="vpath">…</code><button id="vchange" class="ghost">Change</button></div></div>
<form id="vform" class="row" hidden style="margin-top:10px;gap:8px;flex-wrap:nowrap"><input id="vinput" aria-label="Vault folder path"><button class="pri">Use</button></form></header>
<div id="banner" hidden><div class="row"><span id="bmsg"></span><button id="bbtn" class="pri" hidden></button></div></div>
<main>
{body}
</main>
<div id="toast" hidden role="status"></div>
<script>
{sample_js}{core_js}
{js}
</script>
</body></html>
'''
    os.makedirs(f'{D}/out', exist_ok=True)
    open(f'{D}/out/{app}.html', 'w').write(html)
    print(app, len(html))

for a in sys.argv[1:]:
    build(a)
