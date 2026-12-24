// Draws the wallpapers as PNG with Playwright's Chromium: node render.js (after build.js)
const { chromium } = require('playwright'); const fs = require('fs'), path = require('path');
(async () => {
  const b = await chromium.launch(), out = path.join(__dirname, 'dist/backgrounds'); fs.mkdirSync(out, { recursive: true });
  const p = await b.newPage({ viewport: { width: 3840, height: 2160 } });
  for (const [name, f] of [['symbiote-tendrils', path.join(__dirname, 'dist/art/tendrils.svg')], ['symbiote-emblem', path.join(__dirname, '../../../brand/wallpapers/symbioteos-desktop.svg')]]) {
    const font = fs.readFileSync(path.join(__dirname, 'fonts/Syne[wght].ttf')).toString('base64');
    await p.setContent(`<style>@font-face{font-family:Syne;src:url(data:font/ttf;base64,${font});font-weight:400 800}body{margin:0}svg{display:block;width:3840px;height:2160px}</style>${fs.readFileSync(f, 'utf8')}`);
    await p.evaluate(() => document.fonts.ready); await p.screenshot({ path: path.join(out, name + '.png') });
  }
  await b.close();
})();
