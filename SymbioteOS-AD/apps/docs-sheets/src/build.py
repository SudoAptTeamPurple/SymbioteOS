import os
D = os.path.dirname(os.path.abspath(__file__))
r = lambda f: open(os.path.join(D, f)).read()
ICONS = os.environ.get('ICONS', os.path.join(D, 'icons.js'))
html = f'''<!DOCTYPE html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Symbiote Docs &amp; Sheets</title>
<script type="application/json" id="claude-artifacts-manifest">{{"permissions": ["full-access"]}}</script>
<style>
{r('core.css')}
{r('app.css')}
button.danger,button.pri.danger{{background:var(--warn);border-color:var(--warn);color:#fff}}
</style></head><body>
{r('body.html')}
<script src="../marked.min.js"></script>
<script src="../purify.min.js"></script>
<script>
{open(ICONS).read()}
{r('office.js')}
{r('calc.js')}
{r('app.js')}
</script>
</body></html>
'''
os.makedirs(os.path.join(D, 'out'), exist_ok=True)
open(os.path.join(D, 'out', 'docs.html'), 'w').write(html)
print(len(html))
