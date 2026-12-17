// Writes appfilter.xml, drawable.xml and the Toxin launcher map from map.js
const fs = require('fs'); const M = require('./gen/map.js');
const esc = s => s.replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;');
let af = '<?xml version="1.0" encoding="utf-8"?>\n<resources>\n  <iconback img1="iconback"/>\n  <iconmask img1="iconmask"/>\n  <scale factor="0.62"/>\n';
const txt = []; const seen = new Set();
for (const e of M) {
  for (const c of e.comp) { af += `  <item component="ComponentInfo{${c}}" drawable="${e.d}"/>\n`; txt.push(`c:${c}\t${e.d}`); }
  for (const p of e.pkg) txt.push(`p:${p}\t${e.d}`);
  for (const l of e.label) txt.push(`l:${l.toLowerCase()}\t${e.d}`);
}
af += '</resources>\n';
const names = [...new Set(M.map(e => e.d))];
const cats = { Toxin: names.slice(0, 12), All: names };
let dr = '<?xml version="1.0" encoding="utf-8"?>\n<resources>\n  <version>1</version>\n';
for (const [c, ns] of Object.entries(cats)) { dr += `  <category title="${c}"/>\n`; for (const n of ns) dr += `  <item drawable="${n}"/>\n`; }
dr += '</resources>\n';
fs.writeFileSync('res/xml/appfilter.xml', af); fs.writeFileSync('assets/appfilter.xml', af);
fs.writeFileSync('res/xml/drawable.xml', dr); fs.writeFileSync('assets/drawable.xml', dr);
fs.writeFileSync('assets/toxin-icons.txt', txt.join('\n') + '\n');
fs.writeFileSync('assets/icons.txt', names.join('\n') + '\n');
console.log(names.length, 'icons,', (af.match(/<item/g) || []).length, 'components,', txt.length, 'launcher keys');
