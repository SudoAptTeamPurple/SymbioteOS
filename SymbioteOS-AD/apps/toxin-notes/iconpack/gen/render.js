const { chromium } = require('playwright');
const fs = require('fs');
const G = { ...require('./glyphs.js'), ...require('./glyphs2.js') };
const M = require('./map.js');
const OUT = process.argv[2], S = 256;
const plate = (glyph, id) => `<svg xmlns="http://www.w3.org/2000/svg" width="${S}" height="${S}" viewBox="0 0 256 256">
<defs><linearGradient id="bg${id}" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#4a0a42"/><stop offset=".55" stop-color="#2a0f2e"/><stop offset="1" stop-color="#1f1330"/></linearGradient>
<radialGradient id="gl${id}" cx=".3" cy=".18" r=".75"><stop offset="0" stop-color="#c41f80" stop-opacity=".55"/><stop offset="1" stop-color="#c41f80" stop-opacity="0"/></radialGradient>
<linearGradient id="st${id}" x1="0" y1="0" x2="0" y2="24" gradientUnits="userSpaceOnUse"><stop offset="0" stop-color="#ffe0f0"/><stop offset=".5" stop-color="#ff8fc8"/><stop offset="1" stop-color="#e2459a"/></linearGradient>
<filter id="fx${id}" x="-30%" y="-30%" width="160%" height="160%"><feGaussianBlur stdDeviation=".9" result="b"/><feFlood flood-color="#ff3fa4" flood-opacity=".55"/><feComposite in2="b" operator="in"/><feMerge><feMergeNode/><feMergeNode in="SourceGraphic"/></feMerge></filter></defs>
<rect x="8" y="8" width="240" height="240" rx="72" fill="url(#bg${id})"/><rect x="8" y="8" width="240" height="240" rx="72" fill="url(#gl${id})"/>
<rect x="9.5" y="9.5" width="237" height="237" rx="70.5" fill="none" stroke="#e2459a" stroke-opacity=".5" stroke-width="3"/>
${glyph ? `<g transform="translate(56 56) scale(6)" fill="none" stroke="url(#st${id})" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" filter="url(#fx${id})">${glyph}</g>` : ''}</svg>`;
(async () => {
  const b = await chromium.launch(); const p = await b.newPage({ viewport: { width: S, height: S } });
  const shot = async (svg, file) => { await p.setContent(`<html><body style="margin:0;background:transparent">${svg}</body></html>`); await p.screenshot({ path: file, omitBackground: true, clip: { x: 0, y: 0, width: S, height: S } }); };
  const names = [...new Set(M.map(e => e.d))];
  for (const n of names) await shot(plate(G[n], n), `${OUT}/${n}.png`);
  await shot(plate('', 'back'), `${OUT}/iconback.png`);
  await shot(`<svg xmlns="http://www.w3.org/2000/svg" width="256" height="256"><rect x="8" y="8" width="240" height="240" rx="72" fill="#fff"/></svg>`, `${OUT}/iconmask.png`);
  // preview sheet
  const cols = 8, cell = 150, rows = Math.ceil(names.length / cols);
  await p.setViewportSize({ width: cols * cell + 40, height: rows * cell + 130 });
  const lab = Object.fromEntries(M.map(e => [e.d, e.label[0] || e.d]));
  await p.setContent(`<html><body style="margin:0;background:#140a1c;font:15px system-ui;color:#f3dcea"><div style="padding:24px 20px 8px;font-size:30px;font-weight:700;color:#ff8fc8">Toxin OS Icons <span style="font-size:16px;color:#b98aa9;font-weight:400">orchid · ${names.length} icons</span></div><div style="display:grid;grid-template-columns:repeat(${cols},${cell}px);padding:0 20px">${names.map(n => `<div style="height:${cell}px;text-align:center"><img src="data:image/png;base64,${fs.readFileSync(`${OUT}/${n}.png`).toString('base64')}" width="96" style="margin-top:10px"><div style="margin-top:6px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;padding:0 4px">${lab[n]}</div></div>`).join('')}</div></body></html>`);
  await p.screenshot({ path: `${OUT}/../preview.png`, fullPage: true });
  await b.close(); console.log(names.length, 'icons');
})();
