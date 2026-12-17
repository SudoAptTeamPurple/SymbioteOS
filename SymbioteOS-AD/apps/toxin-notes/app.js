'use strict';
/* Toxin Notes: a phone launcher + Markdown notes app for the Toxin vault.
   Notes live in your account (db, private to you), or this browser when db is not available.
   Installed on the desktop, Sync copies notes both ways with the vault folder. Nothing is ever deleted from the vault. */

const $ = (s, r = document) => r.querySelector(s);
const el = (tag, props = {}, ...kids) => { const e = document.createElement(tag); for (const [k, v] of Object.entries(props)) { if (k === 'class') e.className = v; else if (k === 'text') e.textContent = v; else if (k.startsWith('on')) e.addEventListener(k.slice(2), v); else if (v !== undefined && v !== null && v !== false) e.setAttribute(k, v === true ? '' : v); } for (const c of kids.flat()) if (c != null) e.append(c.nodeType ? c : document.createTextNode(String(c))); return e; };
const pad = n => String(n).padStart(2, '0');
const ymd = (d = new Date()) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const hm = (d = new Date()) => `${pad(d.getHours())}:${pad(d.getMinutes())}`;
const base = p => p.split('/').pop().replace(/\.md$/i, '');
const dirOf = p => p.includes('/') ? p.slice(0, p.lastIndexOf('/')) : '';
const cleanPath = p => p.replace(/\\/g, '/').split('/').map(s => s.trim()).filter(s => s && s !== '.' && s !== '..').join('/').replace(/(\.md)?$/i, '.md');
const ago = t => { const s = (Date.now() - t) / 1000; if (s < 60) return 'just now'; if (s < 3600) return Math.floor(s / 60) + ' min ago'; if (s < 86400) return Math.floor(s / 3600) + ' h ago'; const d = new Date(t); return d.toLocaleDateString(undefined, { month: 'short', day: 'numeric' }); };

/* ---------- icons ---------- */
const P = {
  search: '<circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/>',
  back: '<path d="M15 5l-7 7 7 7"/>',
  notes: '<path d="M6 3h9l4 4v14H6z"/><path d="M14 3v5h5M9 12h7M9 16h7"/>',
  today: '<rect x="4" y="5" width="16" height="16" rx="3"/><path d="M4 10h16M9 3v4M15 3v4"/><circle cx="12" cy="15.5" r="1.6" fill="currentColor"/>',
  capture: '<path d="M12 4v16M4 12h16"/>',
  tasks: '<rect x="4" y="4" width="16" height="16" rx="4"/><path d="m8.5 12 2.5 2.5 4.5-5"/>',
  pin: '<path d="M9 4h6l-1 6 4 3H6l4-3z"/><path d="M12 13v7"/>',
  tags: '<path d="M4 12V4h8l8 8-8 8z"/><circle cx="8.5" cy="8.5" r="1.4" fill="currentColor"/>',
  sync: '<path d="M20 7a8 8 0 0 0-14.5-1M4 17a8 8 0 0 0 14.5 1"/><path d="M20 3v4h-4M4 21v-4h4"/>',
  folder: '<path d="M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/>',
  file: '<path d="M7 3h7l4 4v14H7z"/><path d="M14 3v4h4"/>',
  edit: '<path d="M4 20h4L19 9l-4-4L4 16z"/>',
  eye: '<path d="M2 12s4-7 10-7 10 7 10 7-4 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  settings: '<circle cx="12" cy="12" r="3"/><path d="M12 2v3M12 19v3M4.2 4.2l2.1 2.1M17.7 17.7l2.1 2.1M2 12h3M19 12h3M4.2 19.8l2.1-2.1M17.7 6.3l2.1-2.1"/>',
  cal: '<rect x="3" y="5" width="18" height="16" rx="3"/><path d="M3 10h18M8 3v4M16 3v4M7 14h2M11 14h2M15 14h2M7 17h2M11 17h2"/>',
  mail: '<rect x="3" y="5" width="18" height="14" rx="3"/><path d="m4 7 8 6 8-6"/>',
  trash: '<path d="M4 7h16M10 11v6M14 11v6M6 7l1 13h10l1-13M9 7V4h6v3"/>',
  archive: '<rect x="3" y="4" width="18" height="5" rx="1"/><path d="M5 9v10h14V9M10 13h4"/>',
};
const icon = n => { const s = el('span', { class: 'ico' }); s.innerHTML = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">${P[n] || ''}</svg>`; return s; };
document.querySelectorAll('[data-i]').forEach(s => s.replaceWith(icon(s.dataset.i)));

const toast = (m, ms = 2600) => { const t = $('#toast'); t.textContent = m; t.hidden = false; clearTimeout(toast.t); toast.t = setTimeout(() => t.hidden = true, ms); };

/* ---------- state ---------- */
const DEFAULTS = { daily: '5.Daily', dailyName: 'YYYY-MM-DD', inbox: '0.Inbox/Inbox.md', newFolder: '0.Inbox', archive: '4.Archive', templates: '9.Templates', calendar: '2.Areas/Calendar.md', pins: [], vault: '/home/user/Downloads/Toxin/Vaults/Mobile' };
const S = { gu: null, feeds: new Map(), notes: new Map(), settings: { ...DEFAULTS }, store: null, dk: null, ready: false, view: null, hist: [] };

/* ---------- stores ---------- */
const keyOf = p => 'n_' + btoa(unescape(encodeURIComponent(p))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
class LocalStore {
  constructor() { this.kind = 'browser'; }
  async load() { try { const d = JSON.parse(localStorage.getItem('toxin.notes') || '{}'); for (const [p, n] of Object.entries(d.notes || {})) S.notes.set(p, n); Object.assign(S.settings, d.settings || {}); for (const f of JSON.parse(localStorage.getItem('toxin.feeds') || '[]')) S.feeds.set(f.url, f); S.gu = JSON.parse(localStorage.getItem('toxin.gucal') || 'null'); } catch {} }
  flush() { const notes = {}; for (const [p, n] of S.notes) notes[p] = n; try { localStorage.setItem('toxin.notes', JSON.stringify({ notes, settings: S.settings })); } catch { toast('Could not save in this browser (storage full?)'); } }
  async putGu() { try { localStorage.setItem('toxin.gucal', JSON.stringify(S.gu)); } catch {} }
  async putFeed() { try { localStorage.setItem('toxin.feeds', JSON.stringify([...S.feeds.values()])); } catch {} }
  async put() { this.flush(); } async del() { this.flush(); } async saveSettings() { this.flush(); }
}
class DbStore {
  constructor(db, uid) { this.db = db; this.col = 'data/users/' + uid; this.kind = 'account'; this.q = Promise.resolve(); }
  load() {
    return new Promise(res => {
      let done = false; const fin = () => { if (!done) { done = true; res(); } };
      setTimeout(fin, 10000);
      this.db.collection(this.col).onSnapshot(snap => {
        for (const d of snap.docs) {
          const v = d.data(); if (!v) continue;
          if (d.id === 'gucal') { S.gu = v; continue; }
          if (d.id.startsWith('f_') && v.url) { S.feeds?.set(v.url, v); continue; }
          if (d.id === 'settings') { const { vault, ...rest } = v; Object.assign(S.settings, rest); continue; }
          if (!d.id.startsWith('n_') || typeof v.path !== 'string') continue;
          const cur = S.notes.get(v.path);
          if (v.gone) { if (cur && (cur.mtime || 0) <= (v.mtime || 0)) S.notes.delete(v.path); continue; }
          if (!cur || (v.mtime || 0) >= (cur.mtime || 0)) S.notes.set(v.path, { body: String(v.body ?? ''), mtime: v.mtime || 0, ...(v.movedFrom ? { movedFrom: v.movedFrom } : {}) });
        }
        if (!snap.metadata?.fromCache) fin(); else if (snap.docs.length) fin();
        if (S.ready) refresh();
      }, () => fin());
    });
  }
  chain(fn) { this.q = this.q.then(fn).catch(e => toast('Not saved: ' + (e?.message || e))); return this.q; }
  put(p) { const n = S.notes.get(p); if (!n) return; return this.chain(() => this.db.doc(this.col + '/' + keyOf(p)).set({ path: p, body: n.body, mtime: n.mtime, ...(n.movedFrom ? { movedFrom: n.movedFrom } : {}) })); }
  del(p) { return this.chain(() => this.db.doc(this.col + '/' + keyOf(p)).set({ path: p, gone: true, mtime: Date.now() })); }
  putGu(v) { return this.chain(() => this.db.doc(this.col + '/gucal').set(v)); }
  putFeed(k, f) { return this.chain(() => this.db.doc(this.col + '/' + k).set(f)); }
  saveSettings() { const { vault, ...rest } = S.settings; return this.chain(() => this.db.doc(this.col + '/settings').set(rest)); }
}
const localVault = () => { try { return localStorage.getItem('toxin.vault') || DEFAULTS.vault; } catch { return DEFAULTS.vault; } };

async function putNote(p, body, extra = {}) {
  const n = { ...(S.notes.get(p) || {}), body, mtime: Date.now(), ...extra };
  S.notes.set(p, n); await S.store.put(p);
}
async function moveNote(from, to) {
  if (from === to) return to;
  if (S.notes.has(to)) throw new Error('A note already has that name.');
  const n = S.notes.get(from); const moved = [...new Set([...(n.movedFrom || []), from])];
  S.notes.delete(from); S.notes.set(to, { body: n.body, mtime: Date.now(), movedFrom: moved });
  const i = S.settings.pins.indexOf(from); if (i >= 0) { S.settings.pins[i] = to; S.store.saveSettings(); }
  await S.store.put(to); await S.store.del(from); return to;
}

/* ---------- parsing ---------- */
const splitFM = t => { const m = /^---\r?\n([\s\S]*?)\r?\n---\r?\n?/.exec(t); return m ? [m[1], t.slice(m[0].length)] : ['', t]; };
const titleOf = p => { const n = S.notes.get(p); const h = n && /^#\s+(.+)$/m.exec(splitFM(n.body)[1]); return (h ? h[1].trim() : '') || base(p); };
const resolveLink = name => { name = name.split('#')[0].trim(); if (!name) return null; const low = name.toLowerCase().replace(/\.md$/, ''); for (const p of S.notes.keys()) if (p.toLowerCase().replace(/\.md$/, '') === low) return p; for (const p of S.notes.keys()) if (base(p).toLowerCase() === base(low)) return p; return null; };
const linksIn = body => [...body.matchAll(/\[\[([^\]|#]+)(?:#[^\]|]*)?(?:\|[^\]]*)?\]\]/g)].map(m => m[1].trim());
const tagsIn = body => { const s = new Set(); const [fm, b] = splitFM(body); for (const m of b.replace(/```[\s\S]*?```|`[^`]*`/g, '').matchAll(/(^|[\s(])#([\p{L}\p{N}_\-/]+)/gu)) if (!/^\d+$/.test(m[2])) s.add(m[2].toLowerCase()); const fmTags = /^tags:\s*(?:\[(.*?)\]|(.*))$/m.exec(fm); if (fmTags) (fmTags[1] ?? fmTags[2]).split(/[,\s]+/).map(x => x.replace(/^#|["']/g, '').trim().toLowerCase()).filter(Boolean).forEach(x => s.add(x)); const list = /^tags:\s*\n((?:\s*-\s*.+\n?)+)/m.exec(fm); if (list) list[1].split('\n').map(x => x.replace(/^\s*-\s*/, '').replace(/^#|["']/g, '').trim().toLowerCase()).filter(Boolean).forEach(x => s.add(x)); return [...s]; };
const TASK = /^(\s*[-*+]\s+\[)([ xX])(\]\s+)(.*)$/;
function allTasks() { const out = []; for (const [p, n] of S.notes) { const lines = n.body.split('\n'); let fence = false; lines.forEach((l, i) => { if (/^\s*```/.test(l)) fence = !fence; if (fence) return; const m = TASK.exec(l); if (m) out.push({ p, i, done: m[2] !== ' ', text: m[4], mtime: n.mtime }); }); } return out; }
async function toggleTask(p, i) { const n = S.notes.get(p); if (!n) return; const lines = n.body.split('\n'); const m = TASK.exec(lines[i] || ''); if (!m) return; lines[i] = m[1] + (m[2] === ' ' ? 'x' : ' ') + m[3] + m[4]; await putNote(p, lines.join('\n')); }
const SENSITIVE = [[/\b(?:\d{1,3}\.){3}\d{1,3}\b/, 'an IP address'], [/\b[\w-]+\.ts\.net\b|tailscale|wireguard|\bwg0\b/i, 'network details'], [/password\s*[:=]|passphrase\s*[:=]|api[_-]?key|secret\s*[:=]|token\s*[:=]/i, 'a password or key'], [/-----BEGIN [A-Z ]*PRIVATE KEY-----/, 'a private key']];
const phoneSafe = body => SENSITIVE.filter(([r]) => r.test(body)).map(([, w]) => w);

/* ---------- daily ---------- */
const dailyPath = (d = new Date()) => { const f = (S.settings.dailyName || 'YYYY-MM-DD').replace('YYYY', d.getFullYear()).replace('MM', pad(d.getMonth() + 1)).replace('DD', pad(d.getDate())); return cleanPath((S.settings.daily ? S.settings.daily + '/' : '') + f); };
function findTemplate(kind) { const re = { daily: /daily/i, capture: /capture/i, note: /^note|default|basic/i }[kind]; const tf = (S.settings.templates || '').replace(/\/+$/, ''); const ps = [...S.notes.keys()].filter(p => /(^|\/)[^/]*templates?\//i.test(p) && re.test(base(p))).sort((a, b) => (dirOf(b) === tf) - (dirOf(a) === tf)); return ps.length ? S.notes.get(ps[0]).body : null; }
const fillTpl = (t, title) => t.replace(/\{\{\s*date:([^}]*)\}\}/g, (m, f) => f.trim().replace('YYYY', new Date().getFullYear()).replace('MM', pad(new Date().getMonth() + 1)).replace('DD', pad(new Date().getDate())).replace('HH', pad(new Date().getHours())).replace('mm', pad(new Date().getMinutes()))).replace(/\{\{\s*date(?::[^}]*)?\s*\}\}/g, ymd()).replace(/\{\{\s*time(?::[^}]*)?\s*\}\}/g, hm()).replace(/\{\{\s*title\s*\}\}/g, title).replace(/\{\{\s*content\s*\}\}/g, '').replace(/<%[\s\S]*?%>/g, '');
async function openToday() {
  const p = dailyPath();
  if (!S.notes.has(p)) { const t = findTemplate('daily'); await putNote(p, t ? fillTpl(t, ymd()) : `# ${new Date().toLocaleDateString(undefined, { weekday: 'long', month: 'long', day: 'numeric' })}\n\n## Notes\n\n\n## Tasks\n\n- [ ] \n`); }
  openNote(p, { edit: false });
}

/* ---------- navigation ---------- */
function showLauncher() { S.view = null; S.hist = []; $('#appview').hidden = true; $('#launcher').hidden = false; renderLauncher(); }
function go(view, arg, push = true) { if (push && S.view) S.hist.push(S.view); S.view = { view, arg }; $('#launcher').hidden = true; $('#appview').hidden = false; render(); }
function back() { const v = S.hist.pop(); if (v) { S.view = v; render(); } else showLauncher(); }
$('#back').onclick = () => { if (S.view?.view === 'note' && S.view.arg.dirty) saveEditor().then(back); else back(); };
$('#home').onclick = () => { const f = S.view?.view === 'note' && S.view.arg.dirty ? saveEditor() : Promise.resolve(); f.then(showLauncher); };
window.addEventListener('keydown', e => { if (e.key === 'Escape' && !$('#appview').hidden) $('#back').click(); });

const APPS = [
  { id: 'notes', name: 'Notes', icon: 'notes', bg: 'linear-gradient(140deg,#e2459a,#9b1468)', run: () => go('folder', '') },
  { id: 'today', name: 'Today', icon: 'today', bg: 'linear-gradient(140deg,#9b6bf0,#5a2db0)', run: openToday },
  { id: 'capture', name: 'Capture', icon: 'capture', bg: 'linear-gradient(140deg,#f07ab5,#c41f80)', run: () => go('capture') },
  { id: 'tasks', name: 'Tasks', icon: 'tasks', bg: 'linear-gradient(140deg,#6fb39a,#2f7a64)', run: () => go('tasks'), badge: () => allTasks().filter(t => !t.done).length },
  { id: 'calendar', name: 'Calendar', icon: 'cal', bg: 'linear-gradient(140deg,#ff8fb8,#d0306a)', run: () => go('calendar', ymd()), badge: () => agenda(ymd()).filter(x => x.kind !== 'daily' && !x.done).length },
  { id: 'mail', name: 'Mail', icon: 'mail', bg: 'linear-gradient(140deg,#8f7af0,#4a35b8)', run: () => go('mail'), badge: () => mailTasks().filter(t => !t.done).length },
  { id: 'pinned', name: 'Pinned', icon: 'pin', bg: 'linear-gradient(140deg,#f0a35a,#c0602a)', run: () => go('pinned') },
  { id: 'tags', name: 'Tags', icon: 'tags', bg: 'linear-gradient(140deg,#7a8cf0,#3a4bb0)', run: () => go('tags') },
  { id: 'sync', name: 'Sync', icon: 'sync', bg: 'linear-gradient(140deg,#5ab0d0,#22708f)', run: () => go('sync') },
  { id: 'settings', name: 'Settings', icon: 'settings', bg: 'linear-gradient(140deg,#8a7590,#4a3a52)', run: () => go('settings') },
];
const SHORTCUTS = [['Home', 'Home.md', 'linear-gradient(140deg,#c98ae8,#7a2fa8)', 'notes'], ['To Do', '2.Areas/To Do.md', 'linear-gradient(140deg,#5fc0a8,#1f7a68)', 'tasks'], ['Shopping', '2.Areas/Shopping.md', 'linear-gradient(140deg,#f0c060,#c07a20)', 'archive'], ['Health', '2.Areas/Health Log.md', 'linear-gradient(140deg,#f08080,#b03a4a)', 'today']];
const shortcutApps = () => SHORTCUTS.map(([name, p, bg, ic]) => { const f = resolveLink(p.replace(/\.md$/, '')) || resolveLink(base(p)); return f ? { id: 'sc:' + name, name, icon: ic, bg, run: () => openNote(f) } : null; }).filter(Boolean);
const DOCK = ['notes', 'today', 'capture', 'tasks'];
const appBtn = (a, lbl = true) => { const b = a.badge?.() || 0; return el('button', { class: 'app', 'aria-label': a.name, onclick: () => a.run() }, el('span', { class: 'tile', style: `background:${a.bg}` }, icon(a.icon), b ? el('span', { class: 'badge', text: b > 99 ? '99+' : b }) : null), el('span', { class: 'lbl', text: a.name })); };

/* ---------- launcher ---------- */
function tick() { const d = new Date(); $('#clock').textContent = d.toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit' }); $('#date').textContent = d.toLocaleDateString(undefined, { weekday: 'long', month: 'long', day: 'numeric' }); const h = d.getHours(); $('#greet').textContent = h < 5 ? 'Still up' : h < 12 ? 'Good morning' : h < 17 ? 'Good afternoon' : h < 22 ? 'Good evening' : 'Good night'; }
setInterval(tick, 15000); tick();
function renderLauncher() {
  $('#grid').replaceChildren(...[...APPS, ...shortcutApps()].map(a => appBtn(a)));
  $('#dock').replaceChildren(...DOCK.map(id => appBtn(APPS.find(a => a.id === id), false)));
  const tasks = allTasks().filter(t => !t.done).sort((a, b) => b.mtime - a.mtime).slice(0, 5);
  $('#wtasks ul').replaceChildren(...(tasks.length ? tasks.map(t => el('li', {}, el('button', { class: 'chk', 'aria-label': 'Done: ' + t.text, onclick: async () => { await toggleTask(t.p, t.i); renderLauncher(); toast('Done'); } }), el('button', { class: 'lt', text: t.text || '(empty task)', onclick: () => openNote(t.p) }))) : [el('li', { class: 'empty', text: S.ready ? 'Nothing open. Nice.' : 'Loading…' })]));
  const up = upcoming(4);
  $('#wcal ul').replaceChildren(...(up.length ? up.map(x => el('li', {}, el('span', { class: 'when', text: (x.date === ymd() ? 'Today' : new Date(x.date + 'T12:00').toLocaleDateString(undefined, { weekday: 'short', day: 'numeric' })) + (x.time ? ' ' + x.time : '') }), el('button', { class: 'lt', text: x.text, onclick: () => go('calendar', x.date) }))) : [el('li', { class: 'empty', text: S.ready ? 'Nothing coming up.' : 'Loading…' })]));
  const rec = [...S.notes.entries()].filter(([p]) => !/(^|\/)[^/]*templates?\//i.test(p)).sort((a, b) => b[1].mtime - a[1].mtime).slice(0, 5);
  $('#wrecent ul').replaceChildren(...(rec.length ? rec.map(([p, n]) => el('li', {}, icon('file'), el('button', { class: 'lt', text: titleOf(p), onclick: () => openNote(p) }), el('small', { style: 'opacity:.55;font-size:12px', text: ago(n.mtime) }))) : [el('li', { class: 'empty', text: S.ready ? 'No notes yet. Sync from your desktop or tap Capture.' : 'Loading…' })]));
  $('#status').textContent = S.ready ? `${S.notes.size} notes · saved to ${S.store.kind === 'account' ? 'your account' : 'this browser'}` : '';
}
function search(q) {
  q = q.trim().toLowerCase(); if (!q) return [];
  const out = []; for (const [p, n] of S.notes) { const t = titleOf(p).toLowerCase(); const i = n.body.toLowerCase().indexOf(q); const score = t.includes(q) ? (t.startsWith(q) ? 3 : 2) : i >= 0 ? 1 : 0; if (score) out.push({ p, score, snip: i >= 0 ? n.body.slice(Math.max(0, i - 30), i + 60).replace(/\s+/g, ' ') : dirOf(p) }); }
  return out.sort((a, b) => b.score - a.score || S.notes.get(b.p).mtime - S.notes.get(a.p).mtime).slice(0, 12);
}
$('#lsearch').addEventListener('input', e => { const r = search(e.target.value); const box = $('#lresults'); box.hidden = !e.target.value.trim(); box.replaceChildren(...(r.length ? r.map(x => el('button', { onclick: () => { e.target.value = ''; box.hidden = true; openNote(x.p); } }, titleOf(x.p), el('small', { text: x.snip }))) : [el('div', { style: 'padding:10px;opacity:.7', text: 'No matches' })])); });
$('#lsearch').addEventListener('keydown', e => { if (e.key === 'Enter') { const f = $('#lresults button'); if (f) f.click(); } });

/* ---------- app views ---------- */
function setBar(title, actions = []) { $('#atitle').textContent = title; $('#aactions').replaceChildren(...actions); }
const ib = (ic, label, fn, pressed) => el('button', { class: 'ib', 'aria-label': label, title: label, onclick: fn, ...(pressed !== undefined ? { 'aria-pressed': String(!!pressed) } : {}) }, icon(ic));
const row = (ic, title, sub, fn) => el('li', {}, el('button', { class: 'row', onclick: fn }, icon(ic), el('span', { class: 't' }, el('b', { text: title }), sub ? el('small', { text: sub }) : null)));
const empty = (t, s) => el('div', { class: 'emptyst' }, el('b', { text: t }), s);
const VIEWS = { folder: (...a) => vFolder(...a), note: (...a) => vNote(...a), capture: (...a) => vCapture(...a), tasks: (...a) => vTasks(...a), pinned: (...a) => vPinned(...a), tags: (...a) => vTags(...a), tag: (...a) => vTag(...a), sync: (...a) => vSync(...a), settings: (...a) => vSettings(...a), calendar: (...a) => vCalendar(...a), mail: (...a) => vMail(...a) };
function render() { const { view, arg } = S.view; const b = $('#abody'); b.replaceChildren(); b.scrollTop = 0; VIEWS[view](b, arg); }
function refresh() { if (!S.view) renderLauncher(); else if (!['book', 'capture'].includes(S.view.view) && (S.view.view !== 'note' || !S.view.arg.edit)) render(); }

function vFolder(b, dir) {
  setBar(dir ? base(dir) : 'Notes', [ib('today', 'Today', openToday)]);
  const parts = dir ? dir.split('/') : [];
  b.append(el('nav', { class: 'crumbs' }, el('button', { text: 'Toxin', 'aria-current': String(!dir), onclick: () => go('folder', '', false) }), ...parts.map((s, i) => el('button', { text: s, 'aria-current': String(i === parts.length - 1), onclick: () => go('folder', parts.slice(0, i + 1).join('/'), false) }))));
  const pre = dir ? dir + '/' : ''; const dirs = new Map(); const files = [];
  for (const [p, n] of S.notes) { if (!p.startsWith(pre)) continue; const rest = p.slice(pre.length); if (rest.includes('/')) { const d = rest.split('/')[0]; dirs.set(d, (dirs.get(d) || 0) + 1); } else files.push([p, n]); }
  const ul = el('ul', { class: 'list' });
  [...dirs].sort((a, b) => a[0].localeCompare(b[0], undefined, { numeric: true })).forEach(([d, c]) => ul.append(row('folder', d, c + (c === 1 ? ' note' : ' notes'), () => go('folder', pre + d))));
  files.sort((a, b) => b[1].mtime - a[1].mtime).forEach(([p, n]) => ul.append(row('file', titleOf(p), ago(n.mtime) + ' · ' + splitFM(n.body)[1].replace(/^#.*$/m, '').replace(/\s+/g, ' ').trim().slice(0, 80), () => openNote(p))));
  b.append(dirs.size || files.length ? ul : empty('No notes here yet', S.ready ? 'Tap + to write one, or sync your vault from the desktop app.' : 'Loading…'));
  b.append(el('button', { class: 'fab', 'aria-label': 'New note', onclick: () => newNote(dir) }, icon('plus')));
}
async function newNote(dir) {
  dir = dir ?? S.settings.newFolder; let name = 'Untitled', i = 1; const mk = () => cleanPath((dir ? dir + '/' : '') + name + (i > 1 ? ' ' + i : ''));
  while (S.notes.has(mk())) i++;
  const p = mk(); const t = findTemplate('note'); await putNote(p, t ? fillTpl(t, base(p)) : '# ');
  openNote(p, { edit: true, fresh: true });
}
function openNote(p, o = {}) { go('note', { p, edit: !!o.edit, fresh: !!o.fresh }); }

function vNote(b, arg) {
  const n = S.notes.get(arg.p); if (!n) { setBar('Note'); b.append(empty('This note is gone', 'It may have been renamed or archived on another device.')); return; }
  const pinned = S.settings.pins.includes(arg.p);
  setBar(titleOf(arg.p), [
    ib('pin', pinned ? 'Unpin' : 'Pin', async () => { const s = S.settings.pins; const i = s.indexOf(arg.p); if (i >= 0) s.splice(i, 1); else s.unshift(arg.p); await S.store.saveSettings(); render(); toast(i >= 0 ? 'Unpinned' : 'Pinned'); }, pinned),
    ib('archive', 'Archive', async () => { if (arg.dirty) await saveEditor(); if (dirOf(arg.p) === S.settings.archive) return toast('Already in the archive'); let to = cleanPath(S.settings.archive + '/' + base(arg.p)); for (let i = 2; S.notes.has(to); i++) to = cleanPath(S.settings.archive + '/' + base(arg.p) + ' ' + i); if (to === arg.p) return toast('Already in the archive'); try { await moveNote(arg.p, to); toast('Moved to ' + S.settings.archive); back(); } catch (e) { toast(e.message); } }),
    ...(arg.edit ? [] : [ib('ear', 'Listen', () => go('book', { doc: noteBook(arg.p) }))]),
    ib(arg.edit ? 'eye' : 'edit', arg.edit ? 'Read' : 'Edit', async () => { if (arg.edit) await saveEditor(); arg.edit = !arg.edit; render(); }),
  ]);
  const warn = phoneSafe(n.body);
  if (arg.edit) {
    const w = el('div', { class: 'warn', hidden: !warn.length, text: warn.length ? `Phone-safe check: this note seems to hold ${warn.join(' and ')}. Keep those off Toxin.` : '' });
    const pathIn = el('input', { value: arg.p.replace(/\.md$/, ''), 'aria-label': 'Folder and name', spellcheck: 'false' });
    const ta = el('textarea', { 'aria-label': 'Note text', spellcheck: 'true' }); ta.value = n.body;
    ta.addEventListener('input', () => { arg.dirty = true; clearTimeout(arg.t); arg.t = setTimeout(saveEditor, 900); const s = phoneSafe(ta.value); w.hidden = !s.length; w.textContent = s.length ? `Phone-safe check: this note seems to hold ${s.join(' and ')}. Keep those off Toxin.` : ''; });
    pathIn.addEventListener('change', async () => { const to = cleanPath(pathIn.value); if (!to || to === '.md') { pathIn.value = arg.p.replace(/\.md$/, ''); return; } await saveEditor(); try { arg.p = await moveNote(arg.p, to); setBar(titleOf(arg.p)); toast('Renamed'); } catch (e) { toast(e.message); pathIn.value = arg.p.replace(/\.md$/, ''); } });
    b.append(el('div', { class: 'ed' }, el('div', { class: 'path' }, icon('folder'), pathIn), w, ta));
    S.editor = { ta, arg };
    if (arg.fresh) { arg.fresh = false; setTimeout(() => { ta.focus(); ta.setSelectionRange(ta.value.length, ta.value.length); }, 30); }
    return;
  }
  S.editor = null;
  if (warn.length) b.append(el('div', { class: 'warn', text: `Phone-safe check: this note seems to hold ${warn.join(' and ')}.` }));
  const wrap = el('div', { class: 'readwrap' }); const host = el('div'); wrap.append(host); b.append(wrap);
  const root = host.attachShadow({ mode: 'open' });
  root.append(el('style', { text: MD_CSS }));
  const [fm, body] = splitFM(n.body);
  if (fm) root.append(el('div', { class: 'fm', text: fm }));
  const art = el('article', { class: 'md' }); root.append(art);
  renderMd(art, body);
  const fmLines = fm ? fm.split('\n').length + 2 : 0;
  const srcTasks = []; { let fence = false; n.body.split('\n').forEach((l, i) => { if (i < fmLines) return; if (/^\s*```/.test(l)) fence = !fence; if (!fence && TASK.test(l)) srcTasks.push(i); }); }
  art.querySelectorAll('input[type=checkbox]').forEach((c, k) => { c.disabled = false; c.addEventListener('change', async () => { if (srcTasks[k] != null) { await toggleTask(arg.p, srcTasks[k]); } }); });
  art.addEventListener('click', e => { const a = e.target.closest('a'); if (!a) return; if (a.dataset.wl != null) { e.preventDefault(); const t = resolveLink(a.dataset.wl); if (t) openNote(t); else createLinked(a.dataset.wl); } else if (a.dataset.tag) { e.preventDefault(); go('tag', a.dataset.tag); } else if (!/^https:\/\//.test(a.getAttribute('href') || '')) e.preventDefault(); else a.target = '_blank'; });
  const bl = [...S.notes.keys()].filter(q => q !== arg.p && linksIn(S.notes.get(q).body).some(l => resolveLink(l) === arg.p));
  if (bl.length) b.append(el('div', { class: 'back' }, el('h3', { text: 'Linked from' }), ...bl.map(q => el('button', { text: titleOf(q), onclick: () => openNote(q) }))));
}
async function createLinked(name) { const p = cleanPath(name.includes('/') ? name : ((S.settings.newFolder ? S.settings.newFolder + '/' : '') + name)); if (!S.notes.has(p)) await putNote(p, `# ${base(p)}\n\n`); openNote(p, { edit: true, fresh: true }); }
async function saveEditor() { const e = S.editor; if (!e) return; clearTimeout(e.arg.t); const n = S.notes.get(e.arg.p); if (!n || !e.arg.dirty) return; e.arg.dirty = false; if (n.body !== e.ta.value) await putNote(e.arg.p, e.ta.value); }
document.addEventListener('visibilitychange', () => { if (document.hidden) saveEditor(); });

const MD_CSS = `:host{display:block}.md{font:16px/1.65 Inter,system-ui,-apple-system,"Segoe UI",Roboto,sans-serif;color:var(--ink);overflow-wrap:anywhere}
.md h1{font-size:26px;margin:.6em 0 .3em;line-height:1.25}.md h2{font-size:21px;margin:1em 0 .3em}.md h3{font-size:18px;margin:1em 0 .2em}
.md a{color:var(--accink)}.md a.wl{text-decoration:none;border-bottom:1px dashed currentColor}.md a.wl.missing{color:var(--mut)}
.md code{background:var(--soft);border-radius:5px;padding:1px 5px;font-size:.9em}.md pre{background:var(--soft);border-radius:10px;padding:10px;overflow:auto}.md pre code{background:none;padding:0}
.md blockquote{border-left:3px solid var(--acc);margin:0;padding:0 12px;color:var(--mut)}.md ul,.md ol{padding-left:22px}
.md li:has(>input[type=checkbox]){list-style:none;margin-left:-22px}.md input[type=checkbox]{width:18px;height:18px;accent-color:#6a2fb0;vertical-align:-3px;margin-right:6px}
.md .tag{color:var(--moss);background:light-dark(#efe4fb,#2c1a45);border-radius:999px;padding:0 8px;font-size:.88em;text-decoration:none}
.md img{max-width:100%}.md table{border-collapse:collapse;display:block;overflow:auto}.md td,.md th{border:1px solid var(--line);padding:4px 8px}.md hr{border:0;border-top:1px solid var(--line)}
.fm{margin:10px 0;padding:8px 12px;border-radius:10px;background:var(--soft);font-size:13px;color:var(--mut);white-space:pre-wrap;font-family:ui-monospace,monospace}`;
function renderMd(target, src) {
  let html;
  if (window.marked && window.DOMPurify) {
    html = DOMPurify.sanitize(marked.parse(src.replace(/!\[\[[^\]]*\]\]/g, m => '`' + m + '`'), { gfm: true, breaks: true }), { FORBID_TAGS: ['style', 'form', 'button', 'select', 'textarea', 'iframe'], FORBID_ATTR: ['style', 'color', 'bgcolor'], RETURN_DOM_FRAGMENT: true });
    target.append(html);
  } else { target.append(el('pre', { text: src })); return; }
  const w = document.createTreeWalker(target, NodeFilter.SHOW_TEXT, { acceptNode: t => t.parentElement.closest('code,pre,a') ? NodeFilter.FILTER_REJECT : NodeFilter.FILTER_ACCEPT });
  const nodes = []; while (w.nextNode()) nodes.push(w.currentNode);
  for (const t of nodes) {
    const s = t.nodeValue; const re = /\[\[([^\]|]+)(?:\|([^\]]+))?\]\]|(^|[\s(])#([\p{L}\p{N}_\-/]+)/gu; let m, last = 0; const frag = document.createDocumentFragment(); let hit = false;
    while ((m = re.exec(s))) {
      if (m[4] && /^\d+$/.test(m[4])) continue;
      hit = true; frag.append(s.slice(last, m.index));
      if (m[1]) { const a = el('a', { href: '#', class: 'wl' + (resolveLink(m[1]) ? '' : ' missing'), text: (m[2] || m[1]).trim() }); a.dataset.wl = m[1].trim(); frag.append(a); }
      else { frag.append(m[3]); const a = el('a', { href: '#', class: 'tag', text: '#' + m[4] }); a.dataset.tag = m[4].toLowerCase(); frag.append(a); }
      last = re.lastIndex;
    }
    if (hit) { frag.append(s.slice(last)); t.replaceWith(frag); }
  }
}

function vCapture(b) {
  setBar('Capture');
  const ta = el('textarea', { placeholder: 'What’s on your mind?', 'aria-label': 'Capture text' });
  const save = async asNote => {
    const t = ta.value.trim(); if (!t) return toast('Write something first');
    if (asNote) { const topic = t.split('\n')[0].replace(/^#+\s*/, '').replace(/[\\/:*?"<>|#^[\]]/g, '').replace(/[\u{1F000}-\u{1FAFF}\u2600-\u27BF]/gu, '').trim().split(/\s+/).slice(0, 5).join(' ') || 'Capture'; const name = `${ymd()} ${hm().replace(':', '')} ${topic}`; let p = cleanPath((S.settings.newFolder ? S.settings.newFolder + '/' : '') + name); let i = 2; while (S.notes.has(p)) p = cleanPath(dirOf(p) + '/' + name + ' ' + i++); const tpl = findTemplate('capture'); const lines = t.split('\n'); const rest = lines[0].replace(/^#+\s*/, '').trim() === topic ? lines.slice(1).join('\n').trim() : t; await putNote(p, (tpl ? fillTpl(tpl, topic).replace(/\s*$/, '\n\n') : `# ${topic}\n\n`) + (rest ? rest + '\n' : '')); toast('Saved as ' + base(p)); }
    else { const p = cleanPath(S.settings.inbox); const cur = S.notes.get(p)?.body ?? '# Inbox\n'; const line = `- ${ymd()} ${hm()} ${t.replace(/\n+/g, ' / ')}`; await putNote(p, cur.replace(/\s*$/, '\n') + line + '\n'); toast('Added to ' + base(p)); }
    ta.value = ''; ta.focus(); const s = phoneSafe(t); if (s.length) toast(`Saved. Heads up: it looks like it holds ${s.join(' and ')}.`, 4000);
  };
  b.append(el('div', { class: 'pad cap' }, ta, el('div', { class: 'btns' }, el('button', { class: 'btn', text: 'Add to inbox', onclick: () => save(false) }), el('button', { class: 'btn alt', text: 'Save as new note', onclick: () => save(true) })), el('p', { class: 'hint', text: `Inbox is ${S.settings.inbox}. Each capture becomes one dated line there.` })));
  setTimeout(() => ta.focus(), 40);
}
function vTasks(b, arg) {
  const showDone = !!arg;
  setBar('Tasks', [ib('tasks', showDone ? 'Hide done' : 'Show done', () => go('tasks', !showDone, false), showDone)]);
  const ts = allTasks().filter(t => showDone || !t.done);
  if (!ts.length) return b.append(empty(showDone ? 'No tasks anywhere' : 'All clear', 'Tasks are lines like “- [ ] call the bank” in any note.'));
  const by = new Map(); for (const t of ts) { if (!by.has(t.p)) by.set(t.p, []); by.get(t.p).push(t); }
  [...by].sort((a, b) => S.notes.get(b[0]).mtime - S.notes.get(a[0]).mtime).forEach(([p, list]) => {
    b.append(el('div', { class: 'sec', text: titleOf(p) }));
    list.forEach(t => { const r = el('div', { class: 'task' + (t.done ? ' done' : '') }, el('button', { class: 'chk', 'aria-label': (t.done ? 'Reopen: ' : 'Done: ') + t.text, onclick: async () => { await toggleTask(t.p, t.i); render(); } }), el('div', { class: 'tx' }, el('span', { text: t.text || '(empty task)' }), el('small', {}, el('button', { text: 'Open note', onclick: () => openNote(t.p) })))); b.append(r); });
  });
}
function vPinned(b) {
  setBar('Pinned'); const ps = S.settings.pins.filter(p => S.notes.has(p));
  if (!ps.length) return b.append(empty('Nothing pinned', 'Open a note and tap the pin to keep it here.'));
  b.append(el('ul', { class: 'list' }, ...ps.map(p => row('pin', titleOf(p), dirOf(p) || 'Toxin', () => openNote(p)))));
}
function vTags(b) {
  setBar('Tags'); const c = new Map(); for (const n of S.notes.values()) for (const t of tagsIn(n.body)) c.set(t, (c.get(t) || 0) + 1);
  if (!c.size) return b.append(empty('No tags yet', 'Add #tags to notes, or tags: in front matter.'));
  b.append(el('ul', { class: 'list' }, ...[...c].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).map(([t, k]) => row('tags', '#' + t, k + (k === 1 ? ' note' : ' notes'), () => go('tag', t)))));
}
function vTag(b, tag) { setBar('#' + tag); const ps = [...S.notes.keys()].filter(p => tagsIn(S.notes.get(p).body).includes(tag)).sort((a, b) => S.notes.get(b).mtime - S.notes.get(a).mtime); b.append(el('ul', { class: 'list' }, ...ps.map(p => row('file', titleOf(p), dirOf(p) || 'Toxin', () => openNote(p))))); }

function vSettings(b) {
  setBar('Settings'); const s = S.settings;
  const f = (label, key, hint) => { const i = el('input', { value: s[key] ?? '', spellcheck: 'false' }); i.addEventListener('change', async () => { s[key] = i.value.trim(); await S.store.saveSettings(); toast('Saved'); }); return el('label', { class: 'field' }, el('span', { text: label }), i, hint ? el('small', { class: 'hint', style: 'margin:0', text: hint }) : null); };
  b.append(el('div', { class: 'pad' },
    f('Daily notes folder', 'daily', 'Today opens ' + dailyPath()),
    f('Daily note name', 'dailyName', 'Use YYYY, MM and DD'),
    f('Inbox note', 'inbox', 'Capture adds lines here'),
    f('Folder for new notes', 'newFolder', 'Leave empty for the top of the vault'),
    f('Archive folder', 'archive', 'Archive moves notes here. Nothing is ever deleted.'),
    f('Calendar note', 'calendar', 'Events are lines like “- 2026-12-20 14:00 Dentist” in this note'),
    f('Small Business Vault calendar file (on the desktop)', 'guFile', 'Sync copies its events into Calendar, read-only. Default ~/.config/gun-mail/data.json'),
    el('label', { class: 'field', style: 'flex-direction:row;align-items:center' }, (() => { const c = el('input', { type: 'checkbox' }); c.checked = s.showGu !== false; c.onchange = async () => { s.showGu = c.checked; await S.store.saveSettings(); toast(c.checked ? 'Showing Small Business Vault events' : 'Hiding Small Business Vault events'); }; return c; })(), el('span', { text: 'Show Small Business Vault events in Calendar' })),
    f('Feeds list note', 'feeds', 'Feed addresses (https://…) listed in this note are followed'),
    f('Read later note', 'later', 'Read later adds a line here'),
    f('Templates folder', 'templates', 'Daily, Capture and Note templates come from here first'),
    el('dl', { class: 'kv' }, el('dt', { text: 'Notes' }), el('dd', { text: S.notes.size }), el('dt', { text: 'Saved to' }), el('dd', { text: S.store.kind === 'account' ? 'your Claude account (private to you)' : 'this browser only' }))));
}


/* ---------- calendar ---------- */
const EV = /^(\s*[-*+]\s+)(?:\[([ xX])\]\s+)?(\d{4}-\d{2}-\d{2})(?:\s+(\d{1,2}:\d{2}))?\s+(.*)$/;
const DATE_IN = /(?:📅|due:?|\(due)\s*(\d{4}-\d{2}-\d{2})|\b(\d{4}-\d{2}-\d{2})\b/i;
function calEvents() { const p = cleanPath(S.settings.calendar || DEFAULTS.calendar); const n = S.notes.get(p); if (!n) return []; const out = []; n.body.split('\n').forEach((l, i) => { const m = EV.exec(l); if (m) out.push({ kind: 'event', p, i, date: m[3], time: m[4] ? m[4].padStart(5, '0') : '', text: m[5].trim(), done: m[2] ? m[2] !== ' ' : false }); }); return out; }
function agenda(d) {
  const ev = calEvents().filter(e => e.date === d);
  const cp = cleanPath(S.settings.calendar || DEFAULTS.calendar);
  const ts = allTasks().filter(t => t.p !== cp && !/(^|\/)[^/]*templates?\//i.test(t.p)).map(t => { const m = DATE_IN.exec(t.text); return m && (m[1] || m[2]) === d ? { kind: 'task', p: t.p, i: t.i, date: d, time: '', text: t.text.replace(DATE_IN, '').replace(/\s{2,}/g, ' ').trim(), done: t.done } : null; }).filter(Boolean);
  const out = [...ev, ...guEvents().filter(e => e.date === d)].sort((a, b) => (a.time || '99').localeCompare(b.time || '99')).concat(ts);
  const dp = dailyPath(new Date(d + 'T12:00')); if (S.notes.has(dp)) out.push({ kind: 'daily', p: dp, date: d, text: 'Daily note' });
  return out;
}
function upcoming(k) { const t = ymd(), now = hm(); return [...calEvents(), ...guEvents()].filter(e => !e.done && (e.date > t || (e.date === t && (!e.time || e.time >= now)))).sort((a, b) => (a.date + (a.time || '99')).localeCompare(b.date + (b.time || '99'))).slice(0, k); }
async function addEvent(d, time, text) { const p = cleanPath(S.settings.calendar || DEFAULTS.calendar); const cur = S.notes.get(p)?.body ?? '---\ntype: list\ncreated: ' + ymd() + '\ntags: [area, calendar]\n---\n# Calendar\n\n'; const line = `- ${d}${time ? ' ' + time : ''} ${text.replace(/\n+/g, ' ').trim()}`; const lines = cur.replace(/\s*$/, '').split('\n'); let at = lines.length; for (let i = 0; i < lines.length; i++) { const m = EV.exec(lines[i]); if (m && (m[3] + (m[4] || '')) > (d + (time || ''))) { at = i; break; } } if (at === lines.length && !lines.some(l => EV.test(l)) && lines[lines.length - 1].trim()) { lines.push(''); at++; } lines.splice(at, 0, line); await putNote(p, lines.join('\n') + '\n'); }
async function removeLine(p, i) { const n = S.notes.get(p); if (!n) return; const lines = n.body.split('\n'); lines.splice(i, 1); await putNote(p, lines.join('\n')); }
async function toggleEvent(e) { const n = S.notes.get(e.p); const lines = n.body.split('\n'); const m = EV.exec(lines[e.i]); if (!m) return; lines[e.i] = `${m[1]}[${e.done ? ' ' : 'x'}] ${m[3]}${m[4] ? ' ' + m[4] : ''} ${m[5]}`; await putNote(e.p, lines.join('\n')); }
function vCalendar(b, sel) {
  const d0 = new Date(sel + 'T12:00'); const y = d0.getFullYear(), mo = d0.getMonth();
  setBar(d0.toLocaleDateString(undefined, { month: 'long', year: 'numeric' }), [ib('back', 'Previous month', () => go('calendar', ymd(new Date(y, mo - 1, 1)), false)), ib('today', 'Today', () => go('calendar', ymd(), false)), ib('cal', 'Next month', () => go('calendar', ymd(new Date(y, mo + 1, 1)), false))]);
  $('#aactions').lastChild.replaceChildren(icon('back')); $('#aactions').lastChild.firstChild.style.transform = 'scaleX(-1)';
  const first = new Date(y, mo, 1); const start = (first.getDay() + 6) % 7; const days = new Date(y, mo + 1, 0).getDate();
  const ev = calEvents(); const has = new Map(); for (const e of ev) has.set(e.date, (has.get(e.date) || 0) + 1); const gus = new Set(guEvents().map(e => e.date)); for (const e of guEvents()) has.set(e.date, (has.get(e.date) || 0) + 1);
  for (const t of allTasks()) { const m = DATE_IN.exec(t.text); const dd = m && (m[1] || m[2]); if (dd && !t.done) has.set(dd, (has.get(dd) || 0) + 1); }
  const g = el('div', { class: 'month' }, ...['Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa', 'Su'].map(w => el('span', { class: 'wd', text: w })));
  for (let i = 0; i < start; i++) g.append(el('span'));
  for (let dn = 1; dn <= days; dn++) { const ds = ymd(new Date(y, mo, dn)); const c = has.get(ds) || 0; g.append(el('button', { class: 'day' + (ds === ymd() ? ' today' : '') + (ds === sel ? ' sel' : ''), 'aria-label': ds + (c ? `, ${c} items` : ''), 'aria-pressed': String(ds === sel), onclick: () => go('calendar', ds, false) }, el('span', { text: dn }), c ? el('i', { class: 'dots' + (gus.has(ds) ? ' gu' : ''), text: '•'.repeat(Math.min(c, 3)) }) : null)); }
  b.append(g);
  b.append(el('div', { class: 'sec', text: d0.toLocaleDateString(undefined, { weekday: 'long', month: 'long', day: 'numeric' }) }));
  const items = agenda(sel);
  if (!items.length) b.append(el('p', { class: 'hint', style: 'padding:0 18px', text: 'Nothing on this day.' }));
  for (const x of items) {
    if (x.kind === 'gu') { b.append(el('div', { class: 'task gu' + (x.done ? ' done' : '') }, el('i', { class: 'gudot', 'data-ch': x.ch }), el('div', { class: 'tx' }, x.time ? el('b', { class: 'tm', text: x.time + ' ' }) : null, el('span', { text: x.text }), el('small', { text: 'Small Business Vault' + (x.chName ? ' · ' + x.chName : '') + ' (edit it in the Small Business Vault app)' })))); continue; }
    if (x.kind === 'daily') { b.append(el('ul', { class: 'list' }, row('today', 'Daily note', base(x.p), () => openNote(x.p)))); continue; }
    b.append(el('div', { class: 'task' + (x.done ? ' done' : '') },
      el('button', { class: 'chk', 'aria-label': (x.done ? 'Reopen: ' : 'Done: ') + x.text, onclick: async () => { if (x.kind === 'event') await toggleEvent(x); else await toggleTask(x.p, x.i); render(); } }),
      el('div', { class: 'tx' }, x.time ? el('b', { class: 'tm', text: x.time + ' ' }) : null, el('span', { text: x.text }), el('small', {}, el('button', { text: x.kind === 'event' ? 'Calendar note' : 'From ' + titleOf(x.p), onclick: () => openNote(x.p) }))),
      x.kind === 'event' ? el('button', { class: 'ib', 'aria-label': 'Remove ' + x.text, onclick: async () => { await removeLine(x.p, x.i); toast('Removed'); render(); } }, icon('trash')) : null));
  }
  const tIn = el('input', { type: 'time', 'aria-label': 'Time (optional)' }); const xIn = el('input', { placeholder: 'New event', 'aria-label': 'Event', enterkeyhint: 'done' });
  const add = async () => { const t = xIn.value.trim(); if (!t) return xIn.focus(); await addEvent(sel, tIn.value, t); toast('Added'); render(); };
  xIn.addEventListener('keydown', e => { if (e.key === 'Enter') add(); });
  b.append(el('div', { class: 'pad addev' }, tIn, xIn, el('button', { class: 'btn', text: 'Add', onclick: add })), el('p', { class: 'hint', style: 'padding:0 18px', text: `Events are saved as lines in ${base(S.settings.calendar || DEFAULTS.calendar)}, so they sync with the vault. Tasks with a date like 2026-12-20 show up here too.` }));
}

const GU_CH = { letter: 'Sunday letter', threads: 'Threads', pin: 'Pinterest', metrics: 'Metrics' };
const GU_NOTE = '2.Areas/Small Business Vault Calendar.md';
function guFromNote() { const n = S.notes.get(GU_NOTE); if (!n) return null; const items = []; for (const l of n.body.split('\n')) { const m = /^\s*-\s+(\[[ xX]\]\s+)?(\d{4}-\d{2}-\d{2})(?:\s+(\d{1,2}:\d{2}))?\s+(.+?)(?:\s+\(([^()]+)\))?\s*$/.exec(l); if (m) items.push({ d: m[2], tm: m[3] || '', title: m[4], ch: Object.keys(GU_CH).find(k => GU_CH[k] === m[5]) || m[5] || '', done: !!m[1] && m[1].includes('x') }); } return { items }; }
function guEvents() { if (S.settings.showGu === false) return []; const src = S.gu?.items ? S.gu : guFromNote(); if (!src?.items) return []; S.gu ||= null; return guEv(src); }
function guEv(src) { return src.items.filter(x => /^\d{4}-\d{2}-\d{2}$/.test(x.d || '')).map(x => ({ kind: 'gu', date: x.d, time: /^\d{1,2}:\d{2}$/.test(x.tm || '') ? x.tm.padStart(5, '0') : '', text: String(x.title || '(untitled)'), ch: x.ch || '', chName: GU_CH[x.ch] || x.ch || '', done: !!x.done })); }
async function pullGu(log) {
  const fs = S.dk.fs; let home = ''; try { home = await S.dk.os?.homedir?.() || ''; } catch {}
  const f = (S.settings.guFile || '~/.config/gun-mail/data.json').replace(/^~(?=\/)/, home || '/home/user');
  if (!(await fs.exists(f).catch(() => false))) { log('Small Business Vault calendar: no saved calendar at ' + f + ' yet (open Calendar & Mail in Small Business Vault Notes on this account first).'); return; }
  let data; try { data = JSON.parse(await fs.readFile(f, 'utf8')); } catch (e) { log('Small Business Vault calendar: could not read it (' + e.message + ')'); return; }
  const items = Object.values(data.items || {}).filter(x => x && x.d).map(x => ({ d: String(x.d).slice(0, 10), tm: String(x.tm || '').slice(0, 5), title: String(x.title || '').slice(0, 200), ch: String(x.ch || '').slice(0, 20), done: !!x.done })).sort((a, b) => a.d.localeCompare(b.d)).slice(-500);
  S.gu = { at: Date.now(), items }; await S.store.putGu(S.gu); log(`Small Business Vault calendar: ${items.length} items copied (read-only).`);
  // Also keep a copy in the vault, so the Android app (which syncs through the folder) sees it too. Titles, dates and channels only.
  const t = ymd(); const keep = items.filter(x => x.d >= t.slice(0, 8) + '01' || x.d >= t).slice(0, 300);
  const body = `---\ntype: list\ncreated: ${t}\ntags: [calendar, smallbusinessvault]\n---\n# Small Business Vault Calendar\n\nCopied from the Small Business Vault Calendar & Mail app by Toxin Notes on the desktop. Read-only: changes here are replaced at the next sync.\n\n` + keep.map(x => `- ${x.done ? '[x] ' : ''}${x.d}${x.tm ? ' ' + x.tm : ''} ${x.title.replace(/[()\n]/g, ' ').trim()}${GU_CH[x.ch] || x.ch ? ' (' + (GU_CH[x.ch] || x.ch) + ')' : ''}`).join('\n') + '\n';
  if (S.notes.get(GU_NOTE)?.body !== body) await putNote(GU_NOTE, body);
}

/* ---------- mail ---------- */
const mailTasks = () => allTasks().filter(t => /(^|\s)#mail\b/i.test(t.text));
function vMail(b) {
  setBar('Mail');
  b.append(el('div', { class: 'pad' },
    el('p', { text: 'Your mail stays in Proton Mail. Toxin Notes keeps a list of mail to answer, so it sits next to your other tasks.' }),
    el('div', { class: 'btns' }, el('a', { class: 'btn', href: 'https://mail.proton.me/', target: '_blank', rel: 'noopener', text: 'Open Proton Mail' }), el('a', { class: 'btn alt', href: 'https://calendar.proton.me/', target: '_blank', rel: 'noopener', text: 'Proton Calendar' }))));
  const who = el('input', { placeholder: 'Reply to… (who or what)', 'aria-label': 'Mail follow-up', enterkeyhint: 'done' }); const when = el('input', { type: 'date', 'aria-label': 'By date (optional)' });
  const add = async () => { const t = who.value.trim(); if (!t) return who.focus(); const p = resolveLink('To Do') || cleanPath('2.Areas/To Do.md'); const cur = S.notes.get(p)?.body ?? '# To Do\n'; await putNote(p, cur.replace(/\s*$/, '\n') + `- [ ] ${t}${when.value ? ' 📅 ' + when.value : ''} #mail\n`); who.value = ''; when.value = ''; toast('Added to ' + base(p)); render(); };
  who.addEventListener('keydown', e => { if (e.key === 'Enter') add(); });
  b.append(el('div', { class: 'sec', text: 'Mail to answer' }), el('div', { class: 'pad addev' }, who, when, el('button', { class: 'btn', text: 'Add', onclick: add })));
  const ts = mailTasks().sort((a, b) => a.done - b.done);
  if (!ts.length) b.append(el('p', { class: 'hint', style: 'padding:0 18px', text: 'Nothing waiting. Any task tagged #mail shows up here.' }));
  for (const t of ts) b.append(el('div', { class: 'task' + (t.done ? ' done' : '') }, el('button', { class: 'chk', 'aria-label': (t.done ? 'Reopen: ' : 'Done: ') + t.text, onclick: async () => { await toggleTask(t.p, t.i); render(); } }), el('div', { class: 'tx' }, el('span', { text: t.text.replace(/\s*#mail\b/i, '') }), el('small', {}, el('button', { text: 'From ' + titleOf(t.p), onclick: () => openNote(t.p) })))));
}

/* ---------- desktop sync ---------- */
const SKIP = n => n.startsWith('.') || n === 'node_modules';
async function vaultList(fs, root) {
  const out = new Map();
  const walk = async (rel, depth) => { if (depth > 12 || out.size > 6000) return; let ents; try { ents = await fs.readdir(root + (rel ? '/' + rel : '')); } catch { return; } for (const e of ents) { if (SKIP(e.name)) continue; const p = rel ? rel + '/' + e.name : e.name; if (e.isDirectory) await walk(p, depth + 1); else if (/\.md$/i.test(e.name)) { try { const st = await fs.stat(root + '/' + p); out.set(p, st.mtimeMs ?? +new Date(st.mtime)); } catch {} } } };
  await walk('', 0); return out;
}
async function syncVault(log) {
  const fs = S.dk.fs; const root = localVault().replace(/\/+$/, '');
  if (!(await fs.exists(root))) throw new Error('Vault folder not found: ' + root);
  let state = {}; try { state = JSON.parse(localStorage.getItem('toxin.sync') || '{}'); } catch {} state.files ||= {};
  const vault = await vaultList(fs, root); const abs = p => root + '/' + p;
  const write = async (p, body) => { const d = dirOf(p); if (d) await fs.mkdir(abs(d), { recursive: true }); await fs.writeFile(abs(p), body, 'utf8'); const st = await fs.stat(abs(p)); return st.mtimeMs ?? +new Date(st.mtime); };
  const c = { toVault: 0, toApp: 0, moved: 0, conflicts: 0 };
  // renames made in the app: move the vault file too, if it is unchanged there
  for (const [p, n] of [...S.notes]) for (const from of n.movedFrom || []) {
    const b = state.files[from]; if (vault.has(from) && !vault.has(p) && b && vault.get(from) <= b.v) { await fs.mkdir(abs(dirOf(p) || '.'), { recursive: true }).catch(() => {}); await fs.rename(abs(from), abs(p)); vault.set(p, vault.get(from)); vault.delete(from); state.files[p] = b; delete state.files[from]; c.moved++; log(`moved ${from} → ${p}`); }
  }
  const all = new Set([...vault.keys(), ...S.notes.keys()]);
  for (const p of all) {
    const v = vault.get(p), n = S.notes.get(p), b = state.files[p];
    try {
      if (v != null && !n) { if (b && b.gone) continue; const body = await fs.readFile(abs(p), 'utf8'); S.notes.set(p, { body, mtime: Date.now() }); await S.store.put(p); state.files[p] = { v, a: S.notes.get(p).mtime }; c.toApp++; log('← ' + p); continue; }
      if (n && v == null) { const nv = await write(p, n.body); state.files[p] = { v: nv, a: n.mtime }; c.toVault++; log('→ ' + p); continue; }
      const vCh = !b || v > b.v, aCh = !b || n.mtime > b.a;
      if (!vCh && !aCh) continue;
      const body = await fs.readFile(abs(p), 'utf8');
      if (body === n.body) { state.files[p] = { v, a: n.mtime }; continue; }
      if (vCh && !aCh) { S.notes.set(p, { body, mtime: Date.now() }); await S.store.put(p); state.files[p] = { v, a: S.notes.get(p).mtime }; c.toApp++; log('← ' + p); }
      else if (aCh && !vCh) { const nv = await write(p, n.body); state.files[p] = { v: nv, a: n.mtime }; c.toVault++; log('→ ' + p); }
      else { // changed in both places: vault keeps its text, the phone's text is kept beside it
        const cp = cleanPath(p.replace(/\.md$/i, '') + ` (Toxin conflict ${ymd()} ${hm().replace(':', '')})`);
        await write(cp, n.body); S.notes.set(cp, { body: n.body, mtime: Date.now() }); await S.store.put(cp);
        S.notes.set(p, { body, mtime: Date.now() }); await S.store.put(p);
        const st = await fs.stat(abs(cp)); state.files[cp] = { v: st.mtimeMs ?? +new Date(st.mtime), a: S.notes.get(cp).mtime }; state.files[p] = { v, a: S.notes.get(p).mtime };
        c.conflicts++; log('⚠ both changed: ' + p + ' (phone copy saved as ' + base(cp) + ')');
      }
    } catch (e) { log('✗ ' + p + ': ' + (e?.message || e)); }
  }
  state.at = Date.now(); localStorage.setItem('toxin.sync', JSON.stringify(state));
  return c;
}
function vSync(b) {
  setBar('Sync'); const box = el('div', { class: 'pad' }); b.append(box);
  let st = {}; try { st = JSON.parse(localStorage.getItem('toxin.sync') || '{}'); } catch {}
  if (S.dk?.fs) {
    const pin = el('input', { value: localVault(), spellcheck: 'false' }); pin.addEventListener('change', () => { localStorage.setItem('toxin.vault', pin.value.trim()); toast('Vault folder saved'); });
    const log = el('div', { class: 'log' }); const btn = el('button', { class: 'btn', text: 'Sync now' });
    btn.onclick = async () => { btn.disabled = true; btn.textContent = 'Syncing…'; log.textContent = ''; const L = m => { log.textContent += m + '\n'; }; try { const c = await syncVault(L); L(`Done. ${c.toApp} into the app, ${c.toVault} into the vault, ${c.moved} moved, ${c.conflicts} conflicts.`); if (S.settings.showGu !== false) { try { await pullGu(L); } catch (e) { L('Small Business Vault calendar: ' + e.message); } } if (S.dk.childProcess && feedUrls().length) { L('Fetching feeds…'); try { const r = await refreshFeeds(L); L(`Feeds: ${r.ok} of ${r.total} fetched.`); } catch (e) { L('Feeds: ' + e.message); } } toast('Synced'); } catch (e) { L('Sync stopped: ' + (e?.message || e)); } btn.disabled = false; btn.textContent = 'Sync now'; };
    box.append(el('p', { text: 'Copies notes both ways between this app and your Toxin vault folder. A note changed in both places keeps the vault text, and the phone text is saved next to it as a “Toxin conflict” note. Nothing in the vault is ever deleted.' }), el('label', { class: 'field' }, el('span', { text: 'Vault folder' }), pin), el('div', { class: 'btns' }, btn), el('p', { class: 'hint', text: st.at ? 'Last sync ' + ago(st.at) : 'Not synced from this computer yet.' }), log);
  } else {
    box.append(el('p', { text: 'On Toxin, your notes are saved to your Claude account, so they show up on every device where you open this app.' }), el('p', { text: 'To bring them into the Toxin vault folder (and pull vault notes in), open Toxin Notes on the desktop, install it as a desktop app, then tap Sync now there.' }));
    const inst = el('div', { class: 'btns' }); box.append(inst);
    (async () => { const s = await S.dk?.install?.state?.().catch(() => null); if (s === 'available') inst.append(el('button', { class: 'btn', text: 'Install on this computer', onclick: async () => { const r = await S.dk.install.request().catch(e => 'failed: ' + e.message); toast('Install: ' + r); } })); else if (s === 'installed' && S.dk.install.open) inst.append(el('button', { class: 'btn alt', text: 'Open installed app', onclick: () => S.dk.install.open() })); })();
  }
  box.append(el('dl', { class: 'kv' }, el('dt', { text: 'Notes in app' }), el('dd', { text: S.notes.size }), el('dt', { text: 'Saved to' }), el('dd', { text: S.store.kind === 'account' ? 'your Claude account' : 'this browser only' })));
}

/* ---------- boot ---------- */
async function boot() {
  renderLauncher();
  const use = n => { try { return Promise.race([window.claude?.use?.(n) ?? Promise.resolve(null), new Promise(r => setTimeout(() => r(null), 12000))]).catch(() => null); } catch { return Promise.resolve(null); } };
  const [db, user, dk] = await Promise.all([use('db'), use('user'), use('desktop')]);
  S.dk = dk || S.dk;
  let uid = null; try { uid = user ? await user.id() : null; } catch {}
  S.store = db && uid ? new DbStore(db, uid) : new LocalStore();
  await S.store.load();
  S.ready = true; refresh();
  if (dk?.app?.dock?.setIcon) { const c = document.createElement('canvas'); c.width = c.height = 256; const x = c.getContext('2d'); const g = x.createLinearGradient(0, 0, 256, 256); g.addColorStop(0, '#e2459a'); g.addColorStop(1, '#5a2db0'); x.fillStyle = g; x.beginPath(); x.roundRect(8, 8, 240, 240, 60); x.fill(); x.fillStyle = '#fff'; x.font = 'bold 150px system-ui'; x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillText('T', 128, 140); dk.app.dock.setIcon(c.toDataURL('image/png')).catch(() => {}); }
}
if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot); else setTimeout(boot);

