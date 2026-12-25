# Builds out/browser.html: the Browser tab for Symbiote Hypha's Apps panel.
# The Symbiote Orbweaver package (../, without tests and this folder) is embedded as base64 so the tab can install it.
import base64, io, os, tarfile
D = os.path.dirname(os.path.abspath(__file__)); P = os.path.dirname(D)
r = lambda f: open(os.path.join(D, f)).read()
buf = io.BytesIO()
with tarfile.open(fileobj=buf, mode='w:gz') as t:
    for root, dirs, files in os.walk(P):
        dirs[:] = [d for d in dirs if d not in ('test', 'notes-tab', '.git')]
        for f in sorted(files):
            if f.endswith('.tar.gz'): continue
            full = os.path.join(root, f); rel = os.path.relpath(full, P)
            ti = t.gettarinfo(full, 'symbiote-browser/' + rel)
            ti.mode = 0o755 if (rel.startswith('bin/') or rel == 'install.sh') else 0o644; ti.uid = ti.gid = 0; ti.uname = ti.gname = ''
            with open(full, 'rb') as fh: t.addfile(ti, fh)
pkg = base64.b64encode(buf.getvalue()).decode()
icon = 'data:image/png;base64,' + base64.b64encode(open(os.path.join(P, 'icons/symbiote-browser-128.png'), 'rb').read()).decode()
core = open(os.path.join(P, '..', 'proton-drive', 'src', 'core.css')).read()
syne = base64.b64encode(open(os.path.join(P, 'start/fonts/syne-latin-wght-normal.woff2'), 'rb').read()).decode()
html = f'''<!DOCTYPE html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Symbiote Orbweaver</title>
<script type="application/json" id="claude-artifacts-manifest">{{"permissions": ["full-access"]}}</script>
<style>
{core}
@font-face{{font-family:"Syne";font-weight:400 800;src:url(data:font/woff2;base64,{syne}) format("woff2")}}
{r('app.css')}
</style></head><body>
{r('body.html').replace('@ICON@', icon)}
<script>window.PKG_B64="{pkg}";</script>
<script>
{r('app.js')}
</script>
</body></html>
'''
os.makedirs(os.path.join(D, 'out'), exist_ok=True)
open(os.path.join(D, 'out', 'browser.html'), 'w').write(html)
print(len(html), 'bytes; package', len(pkg))
