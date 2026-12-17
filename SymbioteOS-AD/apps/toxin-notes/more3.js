'use strict';
/* Toxin Notes: Maps (opens Google Maps; saved places live in a vault note). Loaded after more2.js. */
Object.assign(P, { maps: '<path d="M12 21s-7-6.2-7-11.5A7 7 0 0 1 19 9.5C19 14.8 12 21 12 21z"/><circle cx="12" cy="9.5" r="2.6"/>', nav: '<path d="M3 11 21 3l-8 18-2-8z"/>' });
DEFAULTS.places = '2.Areas/Places.md'; if (!S.settings.places) S.settings.places = DEFAULTS.places;
APPS.splice(APPS.findIndex(a => a.id === 'feeds'), 0, { id: 'maps', name: 'Maps', icon: 'maps', bg: 'linear-gradient(140deg,#7ad08a,#2a7a5a)', run: () => go('maps') });
VIEWS.maps = vMaps;

const mapsUrl = (q, dir) => dir ? 'https://www.google.com/maps/dir/?api=1&destination=' + encodeURIComponent(q) : 'https://www.google.com/maps/search/?api=1&query=' + encodeURIComponent(q);
function openOut(url) { if (window.ToxinAndroid) ToxinAndroid.openUrl(url); else { const a = el('a', { href: url, target: '_blank', rel: 'noopener' }); document.body.append(a); a.click(); a.remove(); } }
const PLACE = /^\s*[-*+]\s+(?:\[[ xX]\]\s+)?(.+?)\s+(?:—|–|-{1,2}|:)\s+(.+?)\s*$/;
function places() { const p = cleanPath(S.settings.places || DEFAULTS.places); const n = S.notes.get(p); if (!n) return []; const out = []; n.body.split('\n').forEach((l, i) => { const m = PLACE.exec(l); if (m && !/^\d{4}-/.test(m[1])) out.push({ p, i, name: m[1].replace(/\*\*/g, '').trim(), q: m[2].trim() }); else { const s = /^\s*[-*+]\s+(.+)$/.exec(l); if (s && !/^\[/.test(s[1])) out.push({ p, i, name: s[1].trim(), q: s[1].trim() }); } }); return out; }
async function addPlace(name, q) { const p = cleanPath(S.settings.places || DEFAULTS.places); const cur = S.notes.get(p)?.body ?? `---\ntype: list\ncreated: ${ymd()}\ntags: [area, places]\n---\n# Places\n\n`; await putNote(p, cur.replace(/\s*$/, '\n') + (places().length ? '' : '\n') + `- ${name.replace(/\n/g, ' ')} — ${(q || name).replace(/\n/g, ' ')}\n`); }
function vMaps(b) {
  setBar('Maps');
  const q = el('input', { type: 'search', placeholder: 'Search a place or address', 'aria-label': 'Place', enterkeyhint: 'search' });
  const go1 = dir => { const v = q.value.trim(); if (!v) return q.focus(); openOut(mapsUrl(v, dir)); };
  q.addEventListener('keydown', e => { if (e.key === 'Enter') go1(false); });
  b.append(el('div', { class: 'pad addev' }, q), el('div', { class: 'pad', style: 'padding-top:0' }, el('div', { class: 'btns', style: 'margin-top:0' }, el('button', { class: 'btn', text: 'Search in Maps', onclick: () => go1(false) }), el('button', { class: 'btn alt', text: 'Directions', onclick: () => go1(true) }), el('button', { class: 'btn alt', text: 'Save place', onclick: async () => { const v = q.value.trim(); if (!v) return q.focus(); await addPlace(v, v); toast('Saved to ' + base(S.settings.places)); render(); } }))));
  const ps = places();
  b.append(el('div', { class: 'sec', text: 'Places' }));
  if (!ps.length) b.append(el('p', { class: 'hint', style: 'padding:0 18px', text: `Saved places are lines in ${base(S.settings.places)}, like “- Library — Main St Library, Lafayette”. Keep your home address out: this vault lives on the phone.` }));
  for (const x of ps) b.append(el('div', { class: 'task' }, icon('maps'), el('div', { class: 'tx' }, el('button', { class: 'plainbtn', text: x.name, onclick: () => openOut(mapsUrl(x.q)) }), x.q !== x.name ? el('small', { text: x.q }) : null), el('button', { class: 'ib', 'aria-label': 'Directions to ' + x.name, onclick: () => openOut(mapsUrl(x.q, true)) }, icon('nav'))));
  b.append(el('p', { class: 'hint', style: 'padding:6px 18px', text: window.ToxinAndroid ? 'Opens in Toxin’s private map view: Google trackers are blocked and cookies are wiped when you close it. Nothing is kept here unless you save a place.' : 'Opens Google Maps. Nothing about your searches is kept here unless you save a place.' }));
}
