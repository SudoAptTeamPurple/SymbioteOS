// Kinds follow this vault's own type: values and numbered folders (01 - Characters, 02 - Locations ...).
const KINDS = [
  { k: 'character', l: 'Characters', dir: 'Characters', types: ['character'], re: /character|people|cast/i, c: '#c41f80' },
  { k: 'location', l: 'Locations', dir: 'Locations', types: ['location', 'place'], re: /location|place|setting/i, c: '#6a2fb0' },
  { k: 'secret', l: 'Secrets', dir: 'Secrets & Knowledge', types: ['secret'], re: /secret/i, c: '#a8173a' },
  { k: 'rule', l: 'Supernatural rules', dir: 'Supernatural Rules', types: ['supernatural-rule', 'rule', 'alchemical-product'], re: /supernatural|rule|magic/i, c: '#b0602f' },
  { k: 'object', l: 'Objects & evidence', dir: 'Objects & Evidence', types: ['object', 'evidence', 'item'], re: /object|evidence|item/i, c: '#3f8a4a' },
  { k: 'motif', l: 'Symbols & motifs', dir: 'Symbols & Motifs', types: ['symbol', 'motif'], re: /symbol|motif/i, c: '#2f7ab0' },
  { k: 'group', l: 'Organizations & family', dir: 'Organizations & Family', types: ['organization', 'family', 'faction', 'group'], re: /organi[sz]ation|family|faction/i, c: '#7a5a1f' },
  { k: 'relation', l: 'Relationships & power', dir: 'Relationships & Power', types: ['relationship'], re: /relationship|power/i, c: '#8a3fa0' },
];
const SKIP_DIR = /(^|\/)(\d+\s*-\s*)?(templates?|archive|data extraction)/i, SKIP_TYPE = /^(index|dashboard|readme|template|canon-decision-record|craft-reference|research-source|chapter|chapter-note|scene-note|story-deck)$/i;
let story = '', ents = [], chapters = [], others = [], kind = '', canon = '', sel = null;
const kindOf = (rel, fm) => {
  const t = String(fm.type || '').toLowerCase();
  if (t) { for (const K of KINDS) if (K.types.includes(t)) return K; if (SKIP_TYPE.test(t)) return null; }
  const dirs = rel.split('/').slice(0, -1).join('/');
  for (const K of KINDS) if (K.re.test(dirs)) return t || !/^readme$/i.test(baseName(rel)) ? K : null;
  return null;
};
const linksIn = t => [...t.matchAll(/\[\[([^\]|#]+)/g)].map(m => m[1].trim().split('/').pop().toLowerCase());
const reEsc = s => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
async function load(f) {
  story = f ?? story; sel = null; ents = []; chapters = []; others = [];
  for (const p of await Vault.walk(story, '.md', 5)) {
    const rel = p.slice(story.length + 1); if (SKIP_DIR.test(rel)) continue;
    const t = await Vault.read(p) ?? '', fm = yaml(t), K = /^readme/i.test(baseName(p)) ? null : kindOf(rel, fm);
    const o = { p, name: baseName(p), fm, text: t, links: linksIn(t) };
    if (K) ents.push({ ...o, K, names: [baseName(p), ...asList(fm.aliases)].filter(Boolean) });
    else if (/^chapter$/i.test(fm.type) || /chapters?\s*&?\s*scenes|(^|\/)\d+\s*-\s*chapters/i.test(rel.split('/').slice(0, -1).join('/'))) { if (t.trim()) chapters.push(o); }
    else others.push(o);
  }
  chapters.sort((a, b) => chapterNo(a.name) - chapterNo(b.name) || a.name.localeCompare(b.name));
  const by = new Map(); for (const e of ents) for (const n of e.names) by.set(n.toLowerCase(), e);
  for (const e of ents) {
    e.to = [...new Set(e.links.map(n => by.get(n)).filter(x => x && x !== e))];
    e.from = ents.filter(x => x !== e && e.names.some(n => x.links.includes(n.toLowerCase())));
    e.in = others.filter(o => e.names.some(n => o.links.includes(n.toLowerCase())));
    e.canon = String(e.fm.canon_level || e.fm.canon_status || '').toLowerCase();
  }
  $('nkind').innerHTML = KINDS.map(K => `<option value="${K.k}">${K.l}</option>`).join('');
  render(); detail(); map();
}
// Plain-text mentions in the chapters, by name and aliases (first word of a full name counts too).
function mentions(e) {
  const keys = [...new Set([...e.names, e.K.k === 'character' && e.name.includes(' ') ? e.name.split(' ')[0] : null].filter(n => n && n.length > 2))];
  const re = new RegExp('\\b(' + keys.map(reEsc).join('|') + ')\\b', 'gi');
  return chapters.map(c => ({ c, n: (stripFront(c.text).match(re) || []).length })).filter(x => x.n);
}
function badges(e) {
  const b = []; if (e.canon) b.push(`<span class="bd ${e.canon === 'canon' ? 'canon' : ''}">${esc(e.canon)}</span>`);
  if (e.fm.status) b.push(`<span class="bd">${esc(e.fm.status)}</span>`);
  if (e.K.k === 'secret' && e.fm.secret_status) b.push(`<span class="bd lock">${esc(e.fm.secret_status)}</span>`);
  return b.join('');
}
const visible = () => { const q = $('q').value.trim().toLowerCase(); return ents.filter(e => (!kind || e.K.k === kind) && (!canon || (e.canon || 'blank') === canon) && (!q || (e.names.join(' ') + ' ' + e.text).toLowerCase().includes(q))); };
function render() {
  $('kinds').innerHTML = `<button class="chip" data-k="" aria-pressed="${!kind}">All ${ents.length}</button>` + KINDS.map(K => { const n = ents.filter(e => e.K === K).length; return n ? `<button class="chip" data-k="${K.k}" aria-pressed="${kind === K.k}">${K.l} ${n}</button>` : ''; }).join('');
  const levels = [...new Set(ents.map(e => e.canon || 'blank'))].sort();
  $('canon').innerHTML = levels.length > 1 ? `<button class="chip" data-c="" aria-pressed="${!canon}">Any canon level</button>` + levels.map(l => `<button class="chip" data-c="${esc(l)}" aria-pressed="${canon === l}">${esc(l === 'blank' ? 'unknown' : l)}</button>`).join('') : '';
  const list = visible().sort((a, b) => a.K === b.K ? a.name.localeCompare(b.name) : KINDS.indexOf(a.K) - KINDS.indexOf(b.K));
  $('cards').innerHTML = list.length ? list.map(e => `<button class="ent" style="--k:${e.K.c}" data-p="${esc(e.p)}" aria-pressed="${sel === e}"><b>${esc(e.name)}</b><small>${esc([e.fm.role, e.fm.occupation, e.fm.location_type, e.fm.secret_id].filter(x => typeof x === 'string' && x).join(' · ') || e.K.l)}</small><div class="badges">${badges(e)}</div><div class="c">${e.to.length + e.from.length} link${e.to.length + e.from.length === 1 ? "" : "s"}${e.fm.first_appearance ? ' · first in ' + esc(e.fm.first_appearance) : ''}</div></button>`).join('')
    : `<div class="empty">${ents.length ? 'Nothing matches.' : 'No characters, locations or lore found in this folder. Pick the story folder above.'}</div>`;
}
function detail() {
  if (!sel) { $('detail').innerHTML = '<div class="empty">Pick an entry to see its details, links and where it is mentioned in the chapters.</div>'; return; }
  const e = sel, body = stripFront(e.text).replace(/^#\s+.*\n+/, '').trim().split('\n').slice(0, 40);
  const fm = Object.entries(e.fm).filter(([k, v]) => !['type', 'tags'].includes(k) && (Array.isArray(v) ? v.length : v));
  const btns = arr => arr.length ? '<div class="lk">' + arr.map(x => `<button data-p="${esc(x.p)}">${esc(x.name)}</button>`).join('') + '</div>' : '<p class="mut small">None yet.</p>';
  const ms = mentions(e);
  $('detail').innerHTML = `<h2>${esc(e.name)}</h2><div class="kd" style="color:${e.K.c}">${e.K.l} · <code>${esc(e.p.slice(story.length + 1))}</code></div><div class="badges" style="display:flex;gap:4px;margin-top:6px">${badges(e)}</div>`
    + (fm.length ? '<dl class="fm">' + fm.map(([k, v]) => `<dt>${esc(k.replace(/_/g, ' '))}</dt><dd>${inl(asList(v).join(', '))}</dd>`).join('') + '</dl>' : '')
    + '<div class="body">' + body.map(l => /^\s*[-*]\s/.test(l) ? `<ul><li>${inl(l.replace(/^\s*[-*]\s+/, ''))}</li></ul>` : /^#{2,}\s/.test(l) ? `<h3>${inl(l.replace(/^#+\s*/, ''))}</h3>` : l.trim() ? `<p>${inl(l)}</p>` : '').join('') + '</div>'
    + '<h3>Mentioned in the chapters</h3>' + (ms.length ? ms.map(x => `<div class="ment"><span>${esc(x.c.name)}</span><span>${x.n}</span></div>`).join('') : '<p class="mut small">Not mentioned by name in a chapter yet.</p>')
    + '<h3>Connected to</h3>' + btns([...new Set([...e.to, ...e.from])])
    + '<h3>Linked from other notes</h3>' + (e.in.length ? '<ul class="small">' + e.in.slice(0, 30).map(o => `<li>${esc(o.name)} <span class="mut">${esc(o.p.slice(story.length + 1).split('/')[0])}</span></li>`).join('') + '</ul>' : '<p class="mut small">None yet.</p>');
}
function choose(p) { sel = ents.find(e => e.p === p) || null; render(); detail(); map(); }
function map() {
  const svg = $('map'), W = svg.clientWidth || 800, H = 440, cx = W / 2, cy = H / 2, r = Math.min(W, H) / 2 - 70;
  const order = visible().sort((a, b) => KINDS.indexOf(a.K) - KINDS.indexOf(b.K) || a.name.localeCompare(b.name));
  if (!order.length) { svg.innerHTML = `<text x="${cx}" y="${cy}" text-anchor="middle">No entries to show</text>`; return; }
  const set = new Set(order), many = order.length > 40;
  order.forEach((e, i) => { const a = i / order.length * Math.PI * 2 - Math.PI / 2; e.x = cx + Math.cos(a) * r * (W > H ? W / H * .8 : 1); e.y = cy + Math.sin(a) * r; e.a = a; });
  const edges = []; for (const e of order) for (const t of e.to) if (set.has(t)) edges.push([e, t]);
  const near = sel ? new Set([sel, ...sel.to, ...sel.from]) : null;
  svg.setAttribute('viewBox', `0 0 ${W} ${H}`);
  svg.innerHTML = edges.map(([a, b]) => `<line x1="${a.x}" y1="${a.y}" x2="${b.x}" y2="${b.y}" ${sel && (a === sel || b === sel) ? 'style="stroke:var(--acc);stroke-width:3"' : ''}/>`).join('')
    + order.map(e => { const right = Math.cos(e.a) >= 0, n = Math.min(10, (e.to.length + e.from.length) * 2), show = !many || (near ? near.has(e) : n >= 8); return `<g data-p="${esc(e.p)}"><circle cx="${e.x}" cy="${e.y}" r="${(many ? 5 : 8) + n / (many ? 2 : 1)}" fill="${e.K.c}" class="${e === sel ? 'sel' : ''}"><title>${esc(e.name)}</title></circle>${show ? `<text x="${e.x + (right ? 1 : -1) * (14 + n)}" y="${e.y + 4}" text-anchor="${right ? 'start' : 'end'}">${esc(e.name)}</text>` : ''}</g>`; }).join('');
}
const mapRO = new ResizeObserver(() => map()); mapRO.observe($('map'));
$('map').onclick = e => { const g = e.target.closest('g[data-p]'); if (g) choose(g.dataset.p); };
$('cards').onclick = e => { const b = e.target.closest('[data-p]'); if (b) choose(b.dataset.p); };
$('detail').onclick = e => { const b = e.target.closest('button[data-p]'); if (b) choose(b.dataset.p); };
$('kinds').onclick = e => { const b = e.target.closest('[data-k]'); if (b) { kind = b.dataset.k; render(); map(); } };
$('canon').onclick = e => { const b = e.target.closest('[data-c]'); if (b) { canon = b.dataset.c; render(); map(); } };
$('q').oninput = () => { render(); map(); };
async function template(K) {
  const tdir = (await subFolders(story, 1)).find(d => /templates?$/i.test(d)); if (!tdir) return null;
  for (const p of await Vault.walk(tdir, '.md', 2)) { const n = baseName(p).toLowerCase(); if (K.types.some(t => n.includes(t.split('-')[0])) || n.includes(K.dir.toLowerCase().split(' ')[0].replace(/s$/, ''))) { const t = await Vault.read(p); if (t && !t.includes('<%')) return t; } }
  return null;
}
$('nform').onsubmit = async ev => {
  ev.preventDefault(); const name = safeName($('nname').value), K = KINDS.find(x => x.k === $('nkind').value), line = $('nrole').value.trim().replace(/\n/g, ' ');
  const existing = (await subFolders(story, 1)).find(d => K.re.test(d.split('/').pop()));
  const dir = existing || (story ? story + '/' : '') + K.dir, p = dir + '/' + name + '.md';
  const tpl = await template(K);
  let text = tpl ? tpl.replace(/\{\{title\}\}/g, name).replace(/\{\{date(:[^}]*)?\}\}/g, ymd()).replace(/\{\{time\}\}/g, hm()).replace(/^(status:).*$/m, '$1 draft').replace(/^(canon_level:).*$/m, '$1')
    : `---\ntype: ${K.types[0]}\nstatus: draft\ncanon_level:\nsource: Story bible app\nsource_notes:\ncreated: ${ymd()}\n---\n# ${name}\n`;
  if (line) text = text.replace(/\n*$/, '\n\n' + line + '\n');
  try { await Vault.create(p, text); $('nout').textContent = 'Added ' + p + (tpl ? ' from your template' : '') + (Vault.live ? '' : ' (preview only)'); $('nform').reset(); await load(); choose(p); toast('Added to the bible'); } catch (e) { toast(e.message.startsWith('EEXIST') ? 'A note with that name is already there.' : e.message); }
};
refreshOnFocus(() => { const p = sel?.p; load().then(() => p && choose(p)); });
boot({ sample: SAMPLE, iconName: 'bible', ready: () => folderPicker('fsel', 'bible.story', load, { prefer: [f => /^Example/i.test(f), f => !/^\d|daily|template|journal/i.test(f)] }) });
