# Builds out/index.html (+ pdf.js files) for Symbiote Hypha's apps/reader/ folder.
import os, shutil
D = os.path.dirname(os.path.abspath(__file__))
r = lambda f: open(os.path.join(D, f)).read()
html = f'''<!DOCTYPE html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Symbiote Reader</title>
<script type="application/json" id="claude-artifacts-manifest">{{"permissions": ["full-access"]}}</script>
<style>
{r('core.css')}
{r('app.css')}
</style></head><body>
{r('body.html')}
<script>
{r('icons.js')}
{r('parse.js')}
{r('voice.js')}
{r('app.js')}
</script>
</body></html>
'''
out = os.path.join(D, 'out'); os.makedirs(out, exist_ok=True)
open(os.path.join(out, 'index.html'), 'w').write(html)
for f in ('pdf.min.js', 'pdf.worker.min.js', 'pdfjs.LICENSE.txt'): shutil.copy(os.path.join(D, f), out)
print(len(html))
