'use strict';
/* Toxin Notes: Journal, Docs & Sheets, StoryDeck. Loaded after more.js. */

Object.assign(P, {
  journal: '<path d="M6 3h11a2 2 0 0 1 2 2v16H6a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2z"/><path d="M8 3v18M11 8h5M11 12h5"/>',
  sheet: '<rect x="3" y="4" width="18" height="16" rx="2"/><path d="M3 9h18M3 14h18M9 4v16M15 4v16"/>',
  deck: '<rect x="4" y="5" width="11" height="15" rx="2" transform="rotate(-8 9 12)"/><rect x="9" y="4" width="11" height="15" rx="2"/><path d="M14.5 9l1 2 2 .3-1.5 1.4.4 2-1.9-1-1.9 1 .4-2-1.5-1.4 2-.3z"/>',
});
Object.assign(DEFAULTS, { docs: '3.Resources/Docs', sheets: '3.Resources/Sheets', readings: '2.Areas/StoryDeck' });
for (const k of ['docs', 'sheets', 'readings']) if (!S.settings[k]) S.settings[k] = DEFAULTS[k];
APPS.splice(APPS.findIndex(a => a.id === 'feeds'), 0,
  { id: 'journal', name: 'Journal', icon: 'journal', bg: 'linear-gradient(140deg,#e7a0d0,#9a3a8a)', run: () => go('journal') },
  { id: 'docs', name: 'Docs & Sheets', icon: 'sheet', bg: 'linear-gradient(140deg,#6fc08a,#2a7a4a)', run: () => go('docs', 'docs') },
  { id: 'storydeck', name: 'StoryDeck', icon: 'deck', bg: 'linear-gradient(140deg,#d8b060,#8a5a1a)', run: () => go('storydeck') });
Object.assign(VIEWS, { journal: vJournal, docs: vDocs, sheet: vSheet, storydeck: vStoryDeck });

/* ---------- Journal: check-ins go into today's daily note ---------- */
const MOODS = ['Low', 'Meh', 'Okay', 'Good', 'Great'];
function journalDays(n = 30) {
  const out = [];
  for (let i = n - 1; i >= 0; i--) { const d = new Date(); d.setDate(d.getDate() - i); const p = dailyPath(d); const body = S.notes.get(p)?.body || ''; const ms = [...body.matchAll(/^- Mood:\s*(\d)\/5/gm)].map(m => +m[1]); out.push({ d, p, mood: ms.length ? ms[ms.length - 1] : 0, n: (body.match(/^## Journal\b/gm) || []).length }); }
  return out;
}
function vJournal(b) {
  setBar('Journal', [ib('today', 'Open today’s note', openToday)]);
  const st = { mood: 0, energy: '' };
  const moodRow = el('div', { class: 'seg', role: 'group', 'aria-label': 'Mood' }, ...MOODS.map((m, i) => el('button', { text: m, 'aria-pressed': 'false', onclick: e => { st.mood = i + 1; moodRow.querySelectorAll('button').forEach(x => x.setAttribute('aria-pressed', String(x === e.currentTarget))); } })));
  const enRow = el('div', { class: 'seg', role: 'group', 'aria-label': 'Energy' }, ...['Low', 'Steady', 'High'].map(m => el('button', { text: m, 'aria-pressed': 'false', onclick: e => { st.energy = m; enRow.querySelectorAll('button').forEach(x => x.setAttribute('aria-pressed', String(x === e.currentTarget))); } })));
  const grat = el('input', { placeholder: 'One thing I’m grateful for', 'aria-label': 'Grateful for' });
  const ta = el('textarea', { placeholder: 'How is today going?', 'aria-label': 'Journal entry' });
  const save = async () => {
    const text = ta.value.trim(); if (!st.mood && !text && !grat.value.trim()) return toast('Pick a mood or write something first');
    const p = dailyPath(); if (!S.notes.has(p)) { const t = findTemplate('daily'); await putNote(p, t ? fillTpl(t, ymd()) : `# ${ymd()}\n`); }
    const lines = [`## Journal ${hm()}`]; if (st.mood) lines.push(`- Mood: ${st.mood}/5 (${MOODS[st.mood - 1]})`); if (st.energy) lines.push(`- Energy: ${st.energy}`); if (grat.value.trim()) lines.push(`- Grateful: ${grat.value.trim().replace(/\n+/g, ' ')}`);
    const block = lines.join('\n') + (text ? '\n\n' + text : '') + '\n';
    await putNote(p, S.notes.get(p).body.replace(/\s*$/, '\n\n') + block);
    toast('Saved to ' + base(p)); const s = phoneSafe(block); if (s.length) toast(`Saved. Heads up: it looks like it holds ${s.join(' and ')}.`, 4000); render();
  };
  b.append(el('div', { class: 'pad cap' }, el('div', { class: 'lbl2', text: 'Mood' }), moodRow, el('div', { class: 'lbl2', text: 'Energy' }), enRow, el('div', { class: 'field', style: 'margin-top:12px' }, grat), el('div', { style: 'height:10px' }), ta, el('div', { class: 'btns' }, el('button', { class: 'btn', text: 'Save check-in', onclick: save })), el('p', { class: 'hint', text: `Each check-in is added to today’s daily note (${dailyPath()}).` })));
  const days = journalDays(30);
  const bars = el('div', { class: 'moodbars', 'aria-label': 'Mood over the last 30 days' }, ...days.map(x => el('span', { title: ymd(x.d) + (x.mood ? ' · ' + MOODS[x.mood - 1] : ''), style: `height:${x.mood ? 12 + x.mood * 14 : 4}px;opacity:${x.mood ? 1 : .25}` })));
  b.append(el('div', { class: 'sec', text: 'Last 30 days' }), el('div', { class: 'pad', style: 'padding-top:4px' }, bars));
  const past = days.filter(x => x.n).reverse().slice(0, 14);
  if (past.length) b.append(el('div', { class: 'sec', text: 'Entries' }), el('ul', { class: 'list' }, ...past.map(x => row('journal', x.d.toLocaleDateString(undefined, { weekday: 'long', month: 'short', day: 'numeric' }), (x.mood ? MOODS[x.mood - 1] + ' · ' : '') + x.n + (x.n === 1 ? ' check-in' : ' check-ins'), () => openNote(x.p)))));
}

/* ---------- Docs & Sheets ---------- */
const inFolder = f => { f = (f || '').replace(/\/+$/, ''); return [...S.notes.keys()].filter(p => dirOf(p) === f).sort((a, c) => S.notes.get(c).mtime - S.notes.get(a).mtime); };
function vDocs(b, tab) {
  setBar('Docs & Sheets');
  b.append(el('nav', { class: 'crumbs' }, el('button', { text: 'Docs', 'aria-current': String(tab === 'docs'), onclick: () => go('docs', 'docs', false) }), el('button', { text: 'Sheets', 'aria-current': String(tab === 'sheets'), onclick: () => go('docs', 'sheets', false) })));
  const folder = (tab === 'docs' ? S.settings.docs : S.settings.sheets) || DEFAULTS[tab];
  const ps = inFolder(folder);
  if (!ps.length) b.append(empty(tab === 'docs' ? 'No docs yet' : 'No sheets yet', tab === 'docs' ? `Docs are notes in ${folder}. Tap + to start one.` : `Sheets are tables saved as notes in ${folder}, so they open in Obsidian too. Tap + to start one.`));
  else b.append(el('ul', { class: 'list' }, ...ps.map(p => row(tab === 'docs' ? 'file' : 'sheet', titleOf(p), ago(S.notes.get(p).mtime), () => tab === 'docs' ? openNote(p) : go('sheet', p)))));
  b.append(el('button', { class: 'fab', 'aria-label': tab === 'docs' ? 'New doc' : 'New sheet', onclick: async () => {
    let name = tab === 'docs' ? 'Untitled doc' : 'Untitled sheet', p = cleanPath(folder + '/' + name); for (let i = 2; S.notes.has(p); i++) p = cleanPath(folder + '/' + name + ' ' + i);
    if (tab === 'docs') { await putNote(p, `---\ntype: doc\ncreated: ${ymd()}\ntags: [doc]\n---\n# ${base(p)}\n\n`); openNote(p, { edit: true, fresh: true }); }
    else { await putNote(p, `---\ntype: sheet\ncreated: ${ymd()}\ntags: [sheet]\n---\n# ${base(p)}\n\n${toTable([['Item', 'Amount'], ['', ''], ['', ''], ['Total', '=SUM(B2:B3)']])}\n`); go('sheet', p); }
  } }, icon('plus')));
}
const cellEsc = s => String(s ?? '').replace(/\|/g, '\\|').replace(/\n/g, ' ');
function toTable(rows) { const w = Math.max(1, ...rows.map(r => r.length)); const R = rows.map(r => Array.from({ length: w }, (_, i) => cellEsc(r[i]))); return ['| ' + R[0].join(' | ') + ' |', '|' + ' --- |'.repeat(w), ...R.slice(1).map(r => '| ' + r.join(' | ') + ' |')].join('\n'); }
function readTable(body) {
  const lines = body.split('\n'); let s = -1; for (let i = 0; i < lines.length - 1; i++) if (/^\s*\|.*\|\s*$/.test(lines[i]) && /^\s*\|(\s*:?-{2,}:?\s*\|)+\s*$/.test(lines[i + 1])) { s = i; break; }
  if (s < 0) return null; let e = s + 2; while (e < lines.length && /^\s*\|.*\|\s*$/.test(lines[e])) e++;
  const split = l => l.trim().replace(/^\||\|$/g, '').split(/(?<!\\)\|/).map(c => c.trim().replace(/\\\|/g, '|'));
  return { s, e, rows: [split(lines[s]), ...lines.slice(s + 2, e).map(split)] };
}
function vSheet(b, p) {
  const n = S.notes.get(p); if (!n) { setBar('Sheet'); return b.append(empty('Sheet not found', '')); }
  let t = readTable(n.body); if (!t) t = { s: -1, e: -1, rows: [['', ''], ['', '']] };
  const rows = t.rows; const W = () => Math.max(...rows.map(r => r.length));
  setBar(titleOf(p), [ib('notes', 'Open as note', () => openNote(p))]);
  const grid = el('div', { class: 'sgrid' }); const info = el('p', { class: 'hint', style: 'padding:0 16px' });
  let timer;
  const persist = async () => { const cur = S.notes.get(p).body; const tb = toTable(rows); let body; const old = readTable(cur); if (old) { const L = cur.split('\n'); L.splice(old.s, old.e - old.s, tb); body = L.join('\n'); } else body = cur.replace(/\s*$/, '\n\n') + tb + '\n'; if (body !== cur) await putNote(p, body); };
  const draw = () => {
    const w = W(); rows.forEach(r => { while (r.length < w) r.push(''); });
    const book = typeof Calc !== 'undefined' ? Calc.Book([{ name: 'Sheet1', cells: rows }]) : null;
    const tbl = el('table'); const head = el('tr', {}, el('th'), ...Array.from({ length: w }, (_, c) => el('th', { text: String.fromCharCode(65 + c) })));
    tbl.append(head);
    rows.forEach((r, ri) => { const tr = el('tr', {}, el('th', { text: ri + 1 })); r.forEach((raw, ci) => {
      const show = () => { if (!book || !String(raw).startsWith('=')) return String(raw); const v = book.cell(0, ri, ci); return Calc.show(v); };
      const inp = el('input', { value: show(), 'aria-label': String.fromCharCode(65 + ci) + (ri + 1), class: (ri === 0 ? 'hd ' : '') + (String(raw).startsWith('=') ? 'fx' : '') });
      inp.addEventListener('focus', () => { inp.value = rows[ri][ci]; info.textContent = String.fromCharCode(65 + ci) + (ri + 1) + (String(rows[ri][ci]).startsWith('=') ? ' · formula' : ''); });
      inp.addEventListener('input', () => { rows[ri][ci] = inp.value; clearTimeout(timer); timer = setTimeout(persist, 700); });
      inp.addEventListener('blur', () => { clearTimeout(timer); persist(); const a = document.activeElement; draw(); if (a && a !== inp && a.getAttribute) { const lab = a.getAttribute('aria-label'); grid.querySelector(`input[aria-label="${lab}"]`)?.focus(); } });
      inp.addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); grid.querySelector(`input[aria-label="${String.fromCharCode(65 + ci)}${ri + 2}"]`)?.focus() || inp.blur(); } });
      tr.append(el('td', {}, inp)); }); tbl.append(tr); });
    grid.replaceChildren(tbl);
  };
  draw();
  b.append(el('div', { class: 'pad', style: 'padding-bottom:4px' }, el('div', { class: 'btns', style: 'margin-top:0' }, el('button', { class: 'btn alt', text: '+ Row', onclick: () => { rows.push(Array(W()).fill('')); draw(); persist(); } }), el('button', { class: 'btn alt', text: '+ Column', onclick: () => { if (W() >= 26) return toast('26 columns is the limit here'); rows.forEach(r => r.push('')); rows[0][W() - 1] ||= ''; draw(); persist(); } }))), grid, info,
    el('p', { class: 'hint', style: 'padding:0 16px', text: 'Formulas start with =, like =SUM(B2:B9) or =AVERAGE(C2:C5). The sheet is saved as a Markdown table, so Obsidian shows it as a table (formulas appear as written).' }));
}

/* ---------- StoryDeck: the Small Business Vault StoryDeck app, saving readings into this vault ---------- */
// The app runs in a frame and borrows a small file system that maps "/toxin/..." onto Toxin's notes.
const TROOT = '/toxin';
const relOf = p => { p = String(p).replace(/\/+$/, ''); if (p === TROOT) return ''; if (!p.startsWith(TROOT + '/')) { const e = new Error('ENOENT: ' + p); e.code = 'ENOENT'; throw e; } return p.slice(TROOT.length + 1); };
const vdirs = new Set();
const isDir = r => r === '' || vdirs.has(r) || [...S.notes.keys()].some(k => k.startsWith(r + '/'));
const noent = p => Object.assign(new Error('ENOENT: no such file ' + p), { code: 'ENOENT' });
window.__sosDk = {
  fs: {
    async exists(p) { try { const r = relOf(p); return S.notes.has(r) || isDir(r); } catch { return false; } },
    async stat(p) { const r = relOf(p); if (S.notes.has(r)) return { isFile: true, isDirectory: false, size: S.notes.get(r).body.length, mtimeMs: S.notes.get(r).mtime }; if (isDir(r)) return { isFile: false, isDirectory: true, size: 0, mtimeMs: 0 }; throw noent(p); },
    async readdir(p) { const r = relOf(p); if (!isDir(r)) throw noent(p); const pre = r ? r + '/' : ''; const seen = new Map(); for (const k of [...S.notes.keys(), ...vdirs]) { if (!k.startsWith(pre) || k === r) continue; const rest = k.slice(pre.length); const [f, ...more] = rest.split('/'); const d = more.length > 0 || vdirs.has(pre + f); if (!seen.has(f) || d) seen.set(f, d); } return [...seen].map(([name, d]) => ({ name, isFile: !d, isDirectory: d })); },
    async readFile(p, enc) { const r = relOf(p); if (!S.notes.has(r)) throw noent(p); return S.notes.get(r).body; },
    async writeFile(p, data, enc) { const r = relOf(p); if (!/\.md$/i.test(r) || enc === 'base64') throw Object.assign(new Error('EPERM: Toxin Notes only saves Markdown notes'), { code: 'EPERM' }); await putNote(r, String(data)); },
    async appendFile(p, data) { const r = relOf(p); if (!/\.md$/i.test(r)) throw new Error('EPERM: Markdown only'); await putNote(r, (S.notes.get(r)?.body || '') + String(data)); },
    async mkdir(p) { const r = relOf(p); if (r) { const parts = r.split('/'); parts.forEach((_, i) => vdirs.add(parts.slice(0, i + 1).join('/'))); } },
    async rename(a, c) { await moveNote(relOf(a), relOf(c)); },
    async rm() { throw new Error('EPERM: Toxin Notes never deletes notes'); },
  },
  os: { homedir: async () => '/toxin-home' },
  permissions: { state: async () => 'granted', request: async () => 'granted' },
  app: { dock: { setIcon: async () => {} } },
  install: { state: async () => 'unavailable' },
};
function vStoryDeck(b) {
  setBar('StoryDeck', [ib('notes', 'Readings folder', () => go('folder', S.settings.readings))]);
  try { localStorage.setItem('gun.vault', TROOT); localStorage.setItem('gun.storydeck.readings', JSON.stringify(S.settings.readings || DEFAULTS.readings)); } catch {}
  b.classList.add('framed');
  b.append(el('iframe', { class: 'appframe', src: 'storydeck.html', title: 'StoryDeck' }));
}
const _render = render;
render = function () { $('#abody').classList.remove('framed'); _render(); };
