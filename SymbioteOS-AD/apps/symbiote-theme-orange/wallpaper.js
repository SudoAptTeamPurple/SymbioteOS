// The purple theme's own wallpapers in orange, as SVG: node wallpaper.js <symbiote-theme source folder> <brand folder> <output folder>
// The tendrils and the light turn orange. The emblem keeps its three vault colors: it is the brand's mark.
const fs = require('fs'), path = require('path');
const [src, brand, out] = process.argv.slice(2).map(p => path.resolve(p));
const swap = (s, pairs) => pairs.reduce((s, [a, b]) => { if (!s.includes(a)) throw new Error('not found in the wallpaper: ' + a); return s.split(a).join(b); }, s);
fs.mkdirSync(out, { recursive: true });
let s = require(path.join(src, 'art/art.js')).wallpaper();
const lobes = {}; s = s.replace(/<radialGradient id="(os|work|colony)Lobe".*?<\/radialGradient>/g, (m, k) => { lobes[k] = m; return `@${k}@`; });
// Each third gets its own shade of orange, so that the tendrils do not run together: bright on top, amber left, ember right.
const part = (s, k, pairs) => s.replace(new RegExp(`<radialGradient id="${k}(Far|Hi|Node)?".*?</radialGradient>`, 'g'), m => pairs.reduce((m, [a, b]) => m.split(a).join(b), m));
s = part(s, 'os', [['#9D5CFF', '#F08A24'], ['#CDAEFF', '#FFD9A3'], ['#2A1250', '#8A430A']]);
s = part(s, 'work', [['#F08A24', '#EE9A2A'], ['#3A1F08', '#6E3D08']]);
s = part(s, 'colony', [['#E24A4A', '#EE6F2D'], ['#F2A6A6', '#F9BE96'], ['#3D0F10', '#7A300D']]);
s = swap(s, [['#2A1548', '#3A2009'], ['#150B26', '#1A0F06'], ['#0B0713', '#0E0805'], ['#150B24', '#1C1007'], ['#1B1030', '#24160A'], ['#090610', '#0B0704'], ['#9D5CFF', '#F08A24']]);
// Without this the blurred strands get stray tints: the filter would round dark colors in linear light.
s = s.split('<filter ').join('<filter color-interpolation-filters="sRGB" ');
s = s.replace(/@(os|work|colony)@/g, (_, k) => lobes[k]);
fs.writeFileSync(path.join(out, 'symbiote-orange-tendrils.svg'), s);
let e = fs.readFileSync(path.join(brand, 'wallpapers/symbioteos-desktop.svg'), 'utf8');
e = swap(e, [['<stop stop-color="#1A1026"/><stop offset=".55" stop-color="#0B0910"/>', '<stop stop-color="#241505"/><stop offset=".55" stop-color="#0E0A07"/>'],
  ['<stop stop-color="#9D5CFF" stop-opacity=".24"/><stop offset=".5" stop-color="#F08A24" stop-opacity=".08"/>', '<stop stop-color="#F08A24" stop-opacity=".30"/><stop offset=".5" stop-color="#F08A24" stop-opacity=".08"/>']]);
fs.writeFileSync(path.join(out, 'symbiote-orange-emblem.svg'), e);
