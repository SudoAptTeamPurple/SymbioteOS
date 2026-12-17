import json, os
D = os.path.dirname(os.path.abspath(__file__))
r = lambda f: open(os.path.join(D, f)).read()
html = f'''<!DOCTYPE html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Symbiote Drive</title>
<meta name="claude:search" content="A desktop file manager for Proton Drive (end-to-end encrypted cloud storage). Browse My files, Shared with me, Shared by me, backed-up computers and Trash; upload by drag and drop or from a path, download, rename, move, trash and restore, and create or turn off public share links. Runs Proton's official proton-drive command-line tool locally; sign-in is kept in the system keyring.">
<script type="application/json" id="claude-artifacts-manifest">{{"permissions": ["full-access"]}}</script>
<style>
{r('core.css')}
{r('app.css')}
button.danger,button.pri.danger{{background:var(--warn);border-color:var(--warn);color:#fff}}
</style></head><body>
{r('body.html')}
<script>
{r('icons.js')}
{r('app.js')}
</script>
</body></html>
'''
os.makedirs(os.path.join(D, 'out'), exist_ok=True)
open(os.path.join(D, 'out', 'index.html'), 'w').write(html)
print(len(html))
