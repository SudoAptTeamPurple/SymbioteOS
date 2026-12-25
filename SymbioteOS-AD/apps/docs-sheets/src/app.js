// Symbiote Docs & Sheets: Markdown documents and spreadsheets (CSV / XLSX) with Claude, saved on this
// computer and to Proton Drive through Proton's official `proton-drive` command-line tool.
// Guardrails: the app makes no network calls of its own; it runs only proton-drive (argument lists, never a
// shell line). Files are edited only inside the documents folder: imports and Drive downloads are copies.
// Claude sees a document only when you ask, and nothing changes until you press Insert or Replace.
const $ = id => document.getElementById(id);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const EMB = (() => { try { return window.parent !== window && !!window.parent.document; } catch { return false; } })();
if (EMB) document.documentElement.classList.add('emb');

const KEY = 'symbiote-docs.v1';
const conf = Object.assign({ dir: '~/Documents/Symbiote Docs', cli: '', up: { path: '/my-files', name: 'My files' }, tier: 'default', view: 'split', origins: {} }, (() => { try { return JSON.parse(localStorage.getItem(KEY)) || {}; } catch { return {}; } })());
const saveConf = () => { try { localStorage.setItem(KEY, JSON.stringify(conf)); } catch { } };

const S = { dk: null, live: false, preview: false, home: '', cli: null, sample: null, files: [], trail: [], doc: null };
const KIND = { md: 'doc', markdown: 'doc', txt: 'doc', csv: 'sheet', tsv: 'sheet', xlsx: 'sheet' };
const extOf = n => (/\.([^.\/]+)$/.exec(n)?.[1] || '').toLowerCase();
const baseOf = p => p.split('/').pop();
const stem = n => n.replace(/\.[^.]+$/, '');
const expand = p => p.startsWith('~/') ? S.home + p.slice(1) : p === '~' ? S.home : p;
const libDir = () => expand(conf.dir).replace(/\/+$/, '');
const seg = name => String(name).replace(/\//g, '\\/');
const badName = n => !n || /[\/\\]/.test(n) || n.startsWith('-') || n.startsWith('.') || n.length > 200;

/* ---------- small UI helpers ---------- */
let toastT;
function toast(msg, btn, fn) {
  $('tmsg').textContent = msg; const b = $('tbtn'); b.hidden = !btn;
  if (btn) { b.textContent = btn; b.onclick = () => { $('toast').hidden = true; fn(); }; }
  $('toast').hidden = false; clearTimeout(toastT); toastT = setTimeout(() => $('toast').hidden = true, btn ? 9000 : 4500);
}
function banner(html, btn, fn) { $('banner').hidden = false; $('bmsg').innerHTML = html; const b = $('bbtn'); b.hidden = !btn; if (btn) { b.textContent = btn; b.onclick = fn; } }
function fmtDate(ms) { if (!ms) return ''; const d = new Date(ms), now = new Date(); return d.toLocaleDateString(undefined, d.getFullYear() === now.getFullYear() ? { month: 'short', day: 'numeric' } : { year: 'numeric', month: 'short', day: 'numeric' }) + ' ' + d.toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit' }); }
function ask({ title, body, ok = 'OK', danger, run, init }) {
  const d = $('dlg'); $('dh').textContent = title; $('db').innerHTML = body; $('derr').hidden = true; $('dok').textContent = ok; $('dok').classList.toggle('danger', !!danger); $('dok').hidden = !run;
  init?.();
  $('dform').onsubmit = async e => {
    if (e.submitter?.value !== 'ok' || !run) return; e.preventDefault(); $('dok').disabled = true;
    try { await run(); d.close(); } catch (er) { $('derr').textContent = er.message || String(er); $('derr').hidden = false; } finally { $('dok').disabled = false; }
  };
  d.showModal(); d.querySelector('input,select,textarea')?.focus();
}

/* ---------- files: real (desktop) or in memory (preview) ---------- */
const Mem = new Map();
const FS = {
  async list(dir) {
    if (S.preview) return [...Mem.entries()].filter(([p]) => p.startsWith(dir + '/') && !p.slice(dir.length + 1).includes('/')).map(([p, v]) => ({ name: baseOf(p), path: p, size: v.data.length, mtime: v.mtime }));
    const ents = await S.dk.fs.readdir(dir).catch(e => { if (/^ENOENT/.test(e.message)) return []; throw e; });
    const out = [];
    for (const e of ents) if (e.isFile && KIND[extOf(e.name)] && !e.name.startsWith('.')) { const p = dir + '/' + e.name; const st = await S.dk.fs.stat(p).catch(() => null); if (st) out.push({ name: e.name, path: p, size: st.size, mtime: st.mtimeMs }); }
    return out;
  },
  read: (p, bin) => S.preview ? Promise.resolve(Mem.get(p)?.data ?? Promise.reject(new Error('ENOENT'))) : bin ? S.dk.fs.readFile(p) : S.dk.fs.readFile(p, 'utf8'),
  write: (p, data) => { if (S.preview) { Mem.set(p, { data, mtime: Date.now() }); return Promise.resolve(); } return S.dk.fs.writeFile(p, data); },
  exists: p => S.preview ? Promise.resolve(Mem.has(p)) : S.dk.fs.exists(p),
  mkdir: p => S.preview ? Promise.resolve() : S.dk.fs.mkdir(p, { recursive: true }),
  rename: (a, b) => { if (S.preview) { Mem.set(b, Mem.get(a)); Mem.delete(a); return Promise.resolve(); } return S.dk.fs.rename(a, b); },
};
async function freeName(dir, name) {
  if (!await FS.exists(dir + '/' + name)) return name;
  const s = stem(name), x = extOf(name);
  for (let i = 2; i < 1000; i++) { const n = `${s} ${i}.${x}`; if (!await FS.exists(dir + '/' + n)) return n; }
  throw new Error('Too many files with that name.');
}

/* ---------- proton-drive ---------- */
function runCli(args) {
  return new Promise((res, rej) => {
    let p; try { p = S.dk.childProcess.spawn(S.cli, args); } catch (e) { return rej(e); }
    let out = '', err = '';
    p.stdout.on('data', d => out += d); p.stderr.on('data', d => err += d);
    p.on('error', e => rej(new Error(/ENOENT/.test(e.message) ? 'The proton-drive program wasn\'t found at ' + S.cli + '.' : e.message)));
    p.on('exit', code => res({ code, out, err }));
  });
}
function cliError(r) {
  const lines = (r.err + '\n' + r.out).split('\n').map(l => l.trim()).filter(l => l && !l.startsWith('[') && !l.startsWith('{'));
  const m = lines.pop() || ('proton-drive stopped (code ' + r.code + ')');
  const e = new Error(m.replace(/^Error:\s*/, ''));
  if (/login first|not logged in|unauthori[sz]ed|session.*(expired|invalid)/i.test(m)) { e.auth = true; e.message = 'Proton Drive isn\'t signed in. Sign in from the Drive tab, then try again.'; }
  return e;
}
function parseJson(out) {
  const t = out.trim(); if (!t) return null;
  try { return JSON.parse(t); } catch { }
  const lines = t.split('\n'); for (let i = lines.length - 1; i >= 0; i--) { try { return JSON.parse(lines[i]); } catch { } }
  throw new Error('proton-drive gave an answer this app couldn\'t read.');
}
let queue = Promise.resolve();
function drive(args) {
  if (S.preview) return Preview.drive(args);
  if (!S.cli) return Promise.reject(new Error('Proton\'s drive tool isn\'t set up yet. Open the Drive tab to install and sign in, then come back.'));
  const p = queue.then(async () => { const r = await runCli([...args, '--json']); if (r.code !== 0) throw cliError(r); return parseJson(r.out); });
  queue = p.catch(() => { }); return p;
}
async function tryCli(path) {
  try {
    const r = await new Promise((res, rej) => { const p = S.dk.childProcess.spawn(path, ['version']); let o = ''; p.stdout.on('data', d => o += d); p.stderr.on('data', d => o += d); p.on('error', rej); p.on('exit', c => res({ c, o })); });
    return r.c === 0 ? (r.o.trim().split('\n')[0] || 'proton-drive') : null;
  } catch { return null; }
}
async function findCli() {
  let driveConf = {}; try { driveConf = JSON.parse(localStorage.getItem('symbiote-drive.v1')) || {}; } catch { }
  const cands = [conf.cli, driveConf.cli, S.home + '/.local/bin/proton-drive', S.home + '/bin/proton-drive', '/usr/local/bin/proton-drive', '/usr/bin/proton-drive'].filter(Boolean);
  for (const c of cands) if (await tryCli(c)) return c;
  const viaShell = await new Promise(res => { try { const p = S.dk.childProcess.spawn('bash', ['-lc', 'command -v proton-drive']); let o = ''; p.stdout.on('data', d => o += d); p.on('error', () => res('')); p.on('exit', () => res(o.trim().split('\n')[0] || '')); } catch { res(''); } });
  return viaShell && await tryCli(viaShell) ? viaShell : null;
}
const nm = n => n?.name?.ok ? n.name.value : typeof n?.name === 'string' ? n.name : (n?.name?.error?.name || '(name unreadable)');
function protonKind(n) {
  const m = String(n.mediaType || '');
  if (/proton.*(sheet|spreadsheet)/i.test(m)) return 'psheet';
  if (/proton.*doc/i.test(m)) return 'pdoc';
  return null;
}
function protonUrl(n, k) { // native Proton Docs / Sheets open in the browser
  const [vol, link] = String(n.uid || '').split('~');
  if (!vol || !link) return 'https://drive.proton.me/';
  return `https://docs.proton.me/${k === 'psheet' ? 'sheet' : 'doc'}?mode=open&volumeId=${encodeURIComponent(vol)}&linkId=${encodeURIComponent(link)}`;
}

/* ---------- library ---------- */
function setView(v) {
  document.querySelectorAll('#nav button').forEach(b => b.setAttribute('aria-current', b.dataset.s === v));
  $('lib').hidden = v !== 'lib'; $('drv').hidden = v !== 'drive';
  if (v === 'drive') showDrive(); else showLib();
}
async function showLib() {
  const dir = libDir();
  $('libwhere').textContent = 'Folder: ' + dir.replace(S.home, '~') + (S.preview ? ' (sample, in this window only)' : '');
  try { S.files = (await FS.list(dir)).sort((a, b) => b.mtime - a.mtime); } catch (e) { $('libgrid').innerHTML = `<div class="empty">Couldn't read the folder: ${esc(e.message)}</div>`; return; }
  drawLib();
}
function drawLib() {
  const q = $('filter').value.trim().toLowerCase(), fs = S.files.filter(f => !q || f.name.toLowerCase().includes(q));
  $('libgrid').innerHTML = fs.length ? fs.map((f, i) => { const k = KIND[extOf(f.name)]; return `<button class="dcard" data-i="${S.files.indexOf(f)}"><span class="k ${k}">${k === 'doc' ? 'Doc' : 'Sheet'} · ${esc(extOf(f.name))}</span><span class="n">${esc(stem(f.name))}</span><span class="m">${esc(fmtDate(f.mtime))}${conf.origins[f.path] ? ' · in Proton Drive' : ''}</span></button>`; }).join('')
    : `<div class="empty">${q ? 'Nothing matches.' : 'No documents yet. Start a new doc or sheet, import a file, or open one from Proton Drive.'}</div>`;
}
$('libgrid').onclick = e => { const b = e.target.closest(".dcard"); if (b) openFile(S.files[+b.dataset.i].path); };
$('filter').oninput = drawLib;
$('nav').onclick = e => { const b = e.target.closest('button'); if (b) setView(b.dataset.s); };
$('newdoc').onclick = () => createNew('doc');
$('newsheet').onclick = () => createNew('sheet');
$('showdir').onclick = async () => { if (S.preview) return toast('Preview only.'); await FS.mkdir(libDir()); S.dk.shell.openPath(libDir()).catch(() => S.dk.shell.showItemInFolder(libDir()).catch(e => toast(e.message))); };
async function createNew(kind) {
  ask({ title: kind === 'doc' ? 'New doc' : 'New sheet', body: `<label for="nn">Name</label><input id="nn" value="${kind === 'doc' ? 'Untitled' : 'Untitled sheet'}">` + (kind === 'sheet' ? `<label for="nx">Format</label><select id="nx"><option value="xlsx">Excel workbook (.xlsx): several sheets, formulas kept</option><option value="csv">CSV (.csv): one sheet, opens anywhere</option></select>` : ''), ok: 'Create',
    init: () => setTimeout(() => $('nn').select(), 0),
    run: async () => {
      const n = $('nn').value.trim(); if (badName(n)) throw new Error('Use a name without / or \\, not starting with . or -.');
      const ext = kind === 'doc' ? 'md' : $('nx').value; await FS.mkdir(libDir());
      const name = await freeName(libDir(), n + '.' + ext), p = libDir() + '/' + name;
      if (kind === 'doc') await FS.write(p, '# ' + n + '\n\n');
      else await FS.write(p, ext === 'csv' ? '\n' : Office.writeXlsx([{ name: 'Sheet1', cells: [['']] }], () => ''));
      openFile(p);
    } });
}
$('import').onclick = () => $('picker').click();
$('picker').onchange = async () => {
  const f = $('picker').files[0]; $('picker').value = ''; if (!f) return;
  const ext = extOf(f.name); if (!KIND[ext]) return toast('That kind of file isn\'t supported. Use .md, .txt, .csv or .xlsx.');
  try {
    await FS.mkdir(libDir()); const name = await freeName(libDir(), f.name), p = libDir() + '/' + name;
    await FS.write(p, ext === 'xlsx' ? new Uint8Array(await f.arrayBuffer()) : await f.text());
    toast('Imported a copy as ' + name); openFile(p);
  } catch (e) { toast(e.message); }
};

/* ---------- Proton Drive browser ---------- */
const drvPath = () => S.trail.length ? '/my-files/' + S.trail[S.trail.length - 1].uid : '/my-files';
async function showDrive() {
  $('crumbs').innerHTML = ['My files', ...S.trail.map(t => t.name)].map((n, i) => `<li><button data-i="${i}">${esc(n)}</button></li>`).join('');
  $('drvnote').textContent = 'New uploads go to: ' + conf.up.name + '. Documents opened from Drive are saved back to the folder they came from, as a new version.';
  $('drvlist').innerHTML = '<div class="empty">Loading…</div>';
  if (!S.preview && !S.cli) S.cli = await findCli();
  let rows;
  try { rows = await drive(['filesystem', 'list', drvPath()]); }
  catch (e) { $('drvlist').innerHTML = `<div class="empty">${esc(e.message)}</div>`; return; }
  rows = (rows || []).map(n => ({ n, name: nm(n), type: n.type, pk: n.type === 'file' ? protonKind(n) : null })).sort((a, b) => (a.type !== 'folder') - (b.type !== 'folder') || a.name.localeCompare(b.name));
  S.drows = rows;
  $('drvlist').innerHTML = rows.length ? rows.map((r, i) => {
    if (r.type === 'folder') return `<div class="drow"><span class="nm">${IC.folder}<button data-open="${i}">${esc(r.name)}</button></span></div>`;
    if (r.pk) return `<div class="drow"><span class="nm">${r.pk === 'psheet' ? IC.sheet : IC.doc}<span>${esc(r.name)}</span></span><span class="tag">Proton ${r.pk === 'psheet' ? 'Sheet' : 'Doc'}</span><a class="btn" href="${esc(protonUrl(r.n, r.pk))}" target="_blank" rel="noopener">Open in Proton ↗</a></div>`;
    const k = KIND[extOf(r.name)];
    return k ? `<div class="drow"><span class="nm">${k === 'sheet' ? IC.sheet : IC.doc}<button data-get="${i}">${esc(r.name)}</button></span><button data-get="${i}">Open here</button></div>`
      : `<div class="drow"><span class="nm">${IC.file}<span class="mut">${esc(r.name)}</span></span><span class="tag">Open in the Drive tab</span></div>`;
  }).join('') : '<div class="empty">This folder is empty.</div>';
}
$('crumbs').onclick = e => { const b = e.target.closest('button'); if (!b) return; S.trail = S.trail.slice(0, +b.dataset.i); showDrive(); };
$('drefresh').onclick = showDrive;
$('usefolder').onclick = () => { conf.up = { path: drvPath(), name: S.trail.length ? S.trail.map(t => t.name).join(' › ') : 'My files' }; saveConf(); showDrive(); toast('New uploads will go to ' + conf.up.name); };
$('drvlist').onclick = async e => {
  const o = e.target.closest('[data-open]'), g = e.target.closest('[data-get]');
  if (o) { const r = S.drows[+o.dataset.open]; S.trail.push({ uid: r.n.uid, name: r.name }); return showDrive(); }
  if (g) { const r = S.drows[+g.dataset.get]; g.disabled = true; try { await fetchFromDrive(r); } catch (er) { toast(er.message); } g.disabled = false; }
};
async function fetchFromDrive(r) {
  toast('Downloading ' + r.name + '…');
  await FS.mkdir(libDir());
  let data;
  if (S.preview) data = Preview.file(r.name);
  else {
    const tmp = S.home + '/.cache/symbiote-docs/dl/' + Date.now(); await FS.mkdir(tmp);
    await drive(['filesystem', 'download', '/my-files/' + r.n.uid, tmp, '--file-conflict-strategy', 'rename']);
    const got = (await S.dk.fs.readdir(tmp)).find(x => x.isFile); if (!got) throw new Error('The download finished but no file arrived.');
    data = await S.dk.fs.readFile(tmp + '/' + got.name, extOf(r.name) === 'xlsx' ? undefined : 'utf8');
    S.dk.fs.rm(tmp, { recursive: true, force: true }).catch(() => { }); // our own temp folder
  }
  const name = await freeName(libDir(), r.name), p = libDir() + '/' + name;
  await FS.write(p, data);
  conf.origins[p] = { path: drvPath(), name: S.trail.length ? S.trail.map(t => t.name).join(' › ') : 'My files', remote: r.name }; saveConf();
  toast('Saved a copy on this computer as ' + name); openFile(p);
}
async function uploadToDrive() {
  const d = S.doc; if (!d) return;
  await saveNow();
  const o = conf.origins[d.path], dest = o || conf.up;
  $('toproton').disabled = true; toast('Uploading to Proton Drive › ' + dest.name + '…');
  try {
    if (S.preview) await new Promise(r => setTimeout(r, 500));
    else {
      const r = await drive(['filesystem', 'upload', d.path, dest.path, '--file-conflict-strategy', 'create-new-revision', '--folder-conflict-strategy', 'merge']);
      if (r && r.failedItems > 0) throw new Error((r.failures?.[0]?.error || r.failures?.[0]?.message || 'The upload failed') + '.');
    }
    conf.origins[d.path] = { path: dest.path, name: dest.name, remote: d.name }; saveConf();
    toast('Saved to Proton Drive › ' + dest.name + (o ? ' as a new version' : ''));
  } catch (e) { toast(e.message); } finally { $('toproton').disabled = false; }
}

/* ---------- editor shell ---------- */
async function openFile(path) {
  const name = baseOf(path), ext = extOf(name), kind = KIND[ext];
  let doc;
  try {
    if (kind === 'doc') doc = { kind, text: await FS.read(path) };
    else if (ext === 'xlsx') { const raw = await FS.read(path, true); doc = { kind, sheets: await Office.readXlsx(raw) }; }
    else { const t = await FS.read(path); doc = { kind, sheets: [{ name: stem(name).slice(0, 31) || 'Sheet1', cells: Office.readCsv(t, ext === 'tsv' ? '\t' : undefined) }] }; }
  } catch (e) { return toast('Couldn\'t open ' + name + ': ' + e.message); }
  S.doc = Object.assign(doc, { path, name, ext, dirty: false });
  document.body.classList.add('editing'); $('home').hidden = true; $('ed').hidden = false;
  $('title').value = stem(name); $('dirty').textContent = '';
  $('docpane').hidden = kind !== 'doc'; $('sheetpane').hidden = kind !== 'sheet';
  $('aiout').innerHTML = ''; drawAiActions();
  if (kind === 'doc') Doc.open(); else Sheet.open();
}
let saveT;
function touched() { if (!S.doc) return; S.doc.dirty = true; $('dirty').textContent = 'Editing…'; clearTimeout(saveT); saveT = setTimeout(() => saveNow().catch(e => toast(e.message)), 1500); }
async function saveNow() {
  clearTimeout(saveT); const d = S.doc; if (!d || !d.dirty) return;
  if (d.kind === 'doc') await FS.write(d.path, $('src').value);
  else if (d.ext === 'xlsx') await FS.write(d.path, Office.writeXlsx(d.sheets.map(s => ({ name: s.name, cells: trim(s.cells) })), (si, r, c) => Calc.plain(Sheet.book.cell(si, r, c))));
  else await FS.write(d.path, Office.writeCsv(trim(d.sheets[0].cells)));
  d.dirty = false; $('dirty').textContent = 'Saved ' + new Date().toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit' });
}
const trim = cells => { let R = cells.length; while (R > 0 && cells[R - 1].every(v => v === '' || v == null)) R--; let C = 0; for (let r = 0; r < R; r++) for (let c = cells[r].length - 1; c >= C; c--) if (cells[r][c] !== '' && cells[r][c] != null) { C = c + 1; break; } return cells.slice(0, R).map(r => r.slice(0, C).map(v => v ?? '')); };
$('save').onclick = () => { if (S.doc) S.doc.dirty = true; saveNow().then(() => toast('Saved on this computer'), e => toast(e.message)); };
$('toproton').onclick = uploadToDrive;
$('back').onclick = async () => { try { await saveNow(); } catch (e) { return toast('Couldn\'t save: ' + e.message); } S.doc = null; document.body.classList.remove('editing'); $('ed').hidden = true; $('home').hidden = false; setView('lib'); };
$('aitoggle').onclick = () => { const on = $('aitoggle').getAttribute('aria-pressed') !== 'true'; $('aitoggle').setAttribute('aria-pressed', on); $('ai').hidden = !on; };
$('title').onchange = async () => {
  const d = S.doc, n = $('title').value.trim(); if (!d) return;
  if (n === stem(d.name)) return;
  if (badName(n)) { $('title').value = stem(d.name); return toast('Use a name without / or \\, not starting with . or -.'); }
  const to = libDir() + '/' + n + '.' + d.ext;
  if (await FS.exists(to)) { $('title').value = stem(d.name); return toast('A file with that name already exists.'); }
  await saveNow(); await FS.rename(d.path, to);
  if (conf.origins[d.path]) { conf.origins[to] = conf.origins[d.path]; delete conf.origins[d.path]; saveConf(); }
  d.path = to; d.name = baseOf(to); toast('Renamed. Saving to Proton Drive will upload it under the new name.');
};
document.addEventListener('keydown', e => {
  if (!S.doc) return;
  if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's') { e.preventDefault(); S.doc.dirty = true; saveNow().then(() => toast('Saved'), er => toast(er.message)); }
});

/* ---------- documents (Markdown) ---------- */
const Doc = {
  open() { $('src').value = S.doc.text; this.view(conf.view); this.render(); $('src').focus(); $('src').setSelectionRange(0, 0); },
  view(v) { conf.view = v; saveConf(); $('docsplit').className = 'docsplit v-' + v; document.querySelectorAll('.seg button').forEach(b => b.setAttribute('aria-pressed', b.dataset.v === v)); this.render(); },
  render() {
    const t = $('src').value, w = (t.match(/\S+/g) || []).length;
    $('wc').textContent = `${w} word${w === 1 ? '' : 's'} · ${t.length} characters · Markdown`;
    $('prev').innerHTML = md(t);
  },
  wrap(a, b = a, ph = 'text') { const s = $('src'), x = s.selectionStart, y = s.selectionEnd, sel = s.value.slice(x, y) || ph; this.put(x, y, a + sel + b, x + a.length, x + a.length + sel.length); },
  lines(fn) { const s = $('src'), v = s.value; let x = v.lastIndexOf('\n', s.selectionStart - 1) + 1, y = v.indexOf('\n', s.selectionEnd); if (y < 0) y = v.length; const out = v.slice(x, y).split('\n').map(fn).join('\n'); this.put(x, y, out, x, x + out.length); },
  put(x, y, text, s0, s1) { const s = $('src'); s.focus(); s.setSelectionRange(x, y); if (!document.execCommand?.('insertText', false, text)) s.setRangeText(text, x, y, 'end'); if (s0 != null) s.setSelectionRange(s0, s1); this.render(); touched(); },
  fmt(f) {
    const L = re => l => l.replace(/^(#{1,6} |[-*] \[[ x]\] |[-*] |\d+\. |> )/, '').replace(/^/, re);
    switch (f) {
      case 'b': return this.wrap('**'); case 'i': return this.wrap('*');
      case 'h1': return this.lines(L('# ')); case 'h2': return this.lines(L('## ')); case 'h3': return this.lines(L('### '));
      case 'ul': return this.lines(L('- ')); case 'task': return this.lines(L('- [ ] ')); case 'quote': return this.lines(L('> '));
      case 'ol': { let i = 0; return this.lines(l => L(++i + '. ')(l)); }
      case 'link': return this.wrap('[', '](https://)', 'link text');
      case 'hr': { const s = $('src'); return this.put(s.selectionEnd, s.selectionEnd, '\n\n---\n\n'); }
      case 'table': { const s = $('src'); return this.put(s.selectionEnd, s.selectionEnd, '\n\n| Column | Column |\n| --- | --- |\n|  |  |\n'); }
    }
  },
};
function md(t) {
  if (!window.marked || !window.DOMPurify) return '<pre>' + esc(t) + '</pre>';
  const html = marked.parse(t, { gfm: true, breaks: false });
  return DOMPurify.sanitize(html, { FORBID_TAGS: ['style', 'form', 'button', 'textarea', 'select', 'iframe'], FORBID_ATTR: ['style', 'color', 'bgcolor'] }).replace(/<input /g, '<input disabled ');
}
let rT; $('src').oninput = () => { clearTimeout(rT); rT = setTimeout(() => Doc.render(), 120); touched(); };
$('src').onkeydown = e => { if ((e.ctrlKey || e.metaKey) && !e.shiftKey && (e.key === 'b' || e.key === 'i')) { e.preventDefault(); Doc.fmt(e.key); } };
$('docpane').querySelector('.fmt').onclick = e => { const b = e.target.closest('button'); if (!b) return; if (b.dataset.f) Doc.fmt(b.dataset.f); if (b.dataset.v) Doc.view(b.dataset.v); };
$('prev').addEventListener('click', e => { const a = e.target.closest('a'); if (a && !/^https:\/\//.test(a.getAttribute('href') || '')) e.preventDefault(); else if (a) a.target = '_blank'; });

/* ---------- spreadsheets ---------- */
const Sheet = {
  si: 0, a: { r: 0, c: 0 }, f: { r: 0, c: 0 }, editing: null, book: null, undo: [], redo: [],
  get sh() { return S.doc.sheets[this.si]; },
  open() { this.si = 0; this.undo = []; this.redo = []; this.a = { r: 0, c: 0 }; this.f = { r: 0, c: 0 }; S.doc.sheets.forEach(s => this.pad(s)); this.recalc(); this.draw(); this.tabs(); this.cursor(); $('gridwrap').focus(); },
  pad(s, R = 0, C = 0) { const rows = Math.max(s.cells.length + 20, 50, R + 1), cols = Math.max(s.cells.reduce((m, r) => Math.max(m, r.length), 0) + 4, 12, C + 1); while (s.cells.length < rows) s.cells.push([]); s.cells.forEach(r => { while (r.length < cols) r.push(''); }); },
  recalc() { this.book = Calc.Book(S.doc.sheets); },
  snap() { this.undo.push(JSON.stringify(S.doc.sheets)); if (this.undo.length > 60) this.undo.shift(); this.redo = []; },
  changed() { this.recalc(); this.draw(); this.cursor(); touched(); },
  rect() { return { r0: Math.min(this.a.r, this.f.r), r1: Math.max(this.a.r, this.f.r), c0: Math.min(this.a.c, this.f.c), c1: Math.max(this.a.c, this.f.c) }; },
  draw() {
    const s = this.sh, cols = s.cells[0].length, R = this.rect();
    let h = '<thead><tr><th class="rh"></th>';
    for (let c = 0; c < cols; c++) h += `<th data-col="${c}" class="${c >= R.c0 && c <= R.c1 ? 'hl' : ''}">${Office.colName(c)}</th>`;
    h += '</tr></thead><tbody>';
    s.cells.forEach((row, r) => {
      h += `<tr><th class="rh${r >= R.r0 && r <= R.r1 ? ' hl' : ''}" data-row="${r}">${r + 1}</th>`;
      for (let c = 0; c < cols; c++) {
        const raw = row[c]; let cls = '', txt = '';
        if (raw !== '') { const v = this.book.cell(this.si, r, c); txt = Calc.show(v); cls = Calc.isErr(v) ? 'err' : typeof v === 'number' ? 'num' : ''; }
        if (r >= R.r0 && r <= R.r1 && c >= R.c0 && c <= R.c1 && (R.r0 !== R.r1 || R.c0 !== R.c1)) cls += ' in';
        if (r === this.f.r && c === this.f.c) cls += ' cur';
        h += `<td data-r="${r}" data-c="${c}" class="${cls}">${esc(txt)}</td>`;
      }
      h += '</tr>';
    });
    $('grid').innerHTML = h + '</tbody>';
  },
  cursor() {
    const { r, c } = this.f; $('cellname').textContent = Office.colName(c) + (r + 1);
    if (document.activeElement !== $('fx')) $('fx').value = this.sh.cells[r]?.[c] ?? '';
    const R = this.rect(); let n = 0, sum = 0, cnt = 0;
    for (let y = R.r0; y <= R.r1; y++) for (let x = R.c0; x <= R.c1; x++) { if (this.sh.cells[y]?.[x] !== '') cnt++; const v = this.book.cell(this.si, y, x); if (typeof v === 'number') { n++; sum += v; } }
    $('selinfo').textContent = (R.r0 !== R.r1 || R.c0 !== R.c1) ? `${this.refText()} · Count ${cnt}${n ? ` · Sum ${Calc.show(sum)} · Average ${Calc.show(sum / n)}` : ''}` : '';
    const td = $('grid').querySelector(`td[data-r="${r}"][data-c="${c}"]`); td?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
  },
  refText() { const R = this.rect(); const a = Office.colName(R.c0) + (R.r0 + 1), b = Office.colName(R.c1) + (R.r1 + 1); return a === b ? a : a + ':' + b; },
  select(r, c, extend) { r = Math.max(0, r); c = Math.max(0, c); if (r >= this.sh.cells.length - 5 || c >= this.sh.cells[0].length - 2) this.pad(this.sh, r + 10, c + 4); this.f = { r, c }; if (!extend) this.a = { r, c }; this.draw(); this.cursor(); },
  set(r, c, v, noSnap) { if (!noSnap) this.snap(); this.pad(this.sh, r, c); this.sh.cells[r][c] = v; },
  edit(initial) {
    const { r, c } = this.f, td = $('grid').querySelector(`td[data-r="${r}"][data-c="${c}"]`); if (!td) return;
    const inp = document.createElement('input'); inp.value = initial ?? (this.sh.cells[r][c] ?? ''); inp.setAttribute('aria-label', 'Edit ' + Office.colName(c) + (r + 1));
    td.className = 'editing'; td.textContent = ''; td.append(inp); inp.focus(); if (initial == null) inp.select(); this.editing = inp;
    inp.oninput = () => $('fx').value = inp.value;
    inp.onkeydown = e => {
      if (e.key === 'Enter' || e.key === 'Tab') { e.preventDefault(); this.commit(inp.value); this.select(e.key === 'Tab' ? r : r + (e.shiftKey ? -1 : 1), e.key === 'Tab' ? c + (e.shiftKey ? -1 : 1) : c); $('gridwrap').focus(); }
      else if (e.key === 'Escape') { e.preventDefault(); this.editing = null; this.draw(); this.cursor(); $('gridwrap').focus(); }
    };
    inp.onblur = () => { if (this.editing === inp) { this.commit(inp.value); } };
  },
  commit(v) { const { r, c } = this.f; this.editing = null; if ((this.sh.cells[r][c] ?? '') !== v) { this.set(r, c, v); this.changed(); } else { this.draw(); this.cursor(); } },
  clear() { const R = this.rect(); this.snap(); for (let y = R.r0; y <= R.r1; y++) for (let x = R.c0; x <= R.c1; x++) this.sh.cells[y][x] = ''; this.changed(); },
  tsv() { const R = this.rect(), out = []; for (let y = R.r0; y <= R.r1; y++) { const row = []; for (let x = R.c0; x <= R.c1; x++) row.push(Calc.show(this.book.cell(this.si, y, x))); out.push(row.join('\t')); } return out.join('\n'); },
  pasteGrid(rows, at = this.f) { this.snap(); rows.forEach((row, i) => row.forEach((v, j) => { this.pad(this.sh, at.r + i, at.c + j); this.sh.cells[at.r + i][at.c + j] = v; })); this.a = { ...at }; this.f = { r: at.r + rows.length - 1, c: at.c + Math.max(0, ...rows.map(r => r.length)) - 1 }; this.changed(); },
  tool(t) {
    const R = this.rect(), cells = this.sh.cells;
    if (t === 'row+') { this.snap(); cells.splice(R.r0, 0, Array(cells[0].length).fill('')); }
    else if (t === 'row-') { this.snap(); cells.splice(R.r0, R.r1 - R.r0 + 1); this.pad(this.sh); this.select(Math.min(R.r0, cells.length - 1), this.f.c); }
    else if (t === 'col+') { this.snap(); cells.forEach(r => r.splice(R.c0, 0, '')); }
    else if (t === 'col-') { this.snap(); cells.forEach(r => r.splice(R.c0, R.c1 - R.c0 + 1)); this.pad(this.sh); }
    else if (t === 'sortA' || t === 'sortZ') {
      // Sorts the rows of the selection (or the whole used area below row 1 when one cell is picked) by the cursor's column.
      const used = trim(cells), single = R.r0 === R.r1; const r0 = single ? 1 : R.r0, r1 = single ? used.length - 1 : R.r1, c0 = single ? 0 : R.c0, c1 = single ? (used[0]?.length || 1) - 1 : R.c1;
      if (r1 <= r0) return toast('Nothing to sort. Select the rows to sort, or put data under a header row.');
      if (cells.slice(r0, r1 + 1).some(r => r.slice(c0, c1 + 1).some(v => String(v).startsWith('=')))) return toast('Sorting rows that hold formulas would break their references, so it\'s turned off for them.');
      this.snap(); const k = this.f.c, dir = t === 'sortA' ? 1 : -1;
      const block = cells.slice(r0, r1 + 1).map(r => r.slice(c0, c1 + 1));
      const key = v => { const n = Number(v); return v === '' ? null : isNaN(n) ? String(v).toLowerCase() : n; };
      block.sort((x, y) => { const a = key(x[k - c0]), b = key(y[k - c0]); if (a === null) return 1; if (b === null) return -1; return (typeof a === typeof b ? (a < b ? -1 : a > b ? 1 : 0) : typeof a === 'number' ? -1 : 1) * dir; });
      block.forEach((row, i) => row.forEach((v, j) => cells[r0 + i][c0 + j] = v));
    }
    else if (t === 'sum') {
      let r = R.r1 + 1; const c = this.f.c; let top = R.r0;
      if (R.r0 === R.r1) { top = r - 1; while (top > 0 && cells[top - 1][c] !== '' && typeof this.book.cell(this.si, top - 1, c) === 'number') top--; r = R.r0 + 1; if (top === R.r0 && typeof this.book.cell(this.si, R.r0, c) !== 'number') { top = R.r0; while (top > 0 && typeof this.book.cell(this.si, top - 1, c) === 'number') top--; r = R.r0; } }
      const to = r === R.r0 ? R.r0 - 1 : r - 1; if (to < top) return toast('Pick numbers in a column first.');
      this.set(r, c, `=SUM(${Office.colName(c)}${top + 1}:${Office.colName(c)}${to + 1})`); this.changed(); return this.select(r, c);
    }
    this.changed();
  },
  tabs() {
    $('tabs').innerHTML = S.doc.sheets.map((s, i) => `<button role="tab" aria-selected="${i === this.si}" data-i="${i}" title="Double-click to rename">${esc(s.name)}</button>`).join('') + (S.doc.ext === 'xlsx' ? '<button id="addsheet" class="ghost">+ Sheet</button>' : '<span class="mut small">CSV holds one sheet. Make a new .xlsx sheet for several.</span>');
  },
};
$('tabs').onclick = e => {
  const b = e.target.closest('button'); if (!b) return;
  if (b.id === 'addsheet') { let n = S.doc.sheets.length + 1; while (S.doc.sheets.some(s => s.name === 'Sheet' + n)) n++; Sheet.snap(); S.doc.sheets.push({ name: 'Sheet' + n, cells: [[]] }); Sheet.pad(S.doc.sheets.at(-1)); Sheet.si = S.doc.sheets.length - 1; Sheet.recalc(); Sheet.tabs(); Sheet.select(0, 0); return touched(); }
  Sheet.si = +b.dataset.i; Sheet.tabs(); Sheet.select(0, 0);
};
$('tabs').ondblclick = e => {
  const b = e.target.closest('button[data-i]'); if (!b || S.doc.ext !== 'xlsx') return; const i = +b.dataset.i;
  ask({ title: 'Sheet', body: `<label for="sn">Name</label><input id="sn" value="${esc(S.doc.sheets[i].name)}" maxlength="31">${S.doc.sheets.length > 1 ? '<label><input type="checkbox" id="sdel" style="width:auto"> Delete this sheet</label>' : ''}`, ok: 'Save',
    run: async () => {
      Sheet.snap();
      if ($('sdel')?.checked) { S.doc.sheets.splice(i, 1); Sheet.si = 0; }
      else { const n = $('sn').value.trim(); if (!n || /[\\\/?*\[\]:]/.test(n)) throw new Error('Use a name without \\ / ? * [ ] or :.'); if (S.doc.sheets.some((s, j) => j !== i && s.name.toLowerCase() === n.toLowerCase())) throw new Error('Another sheet has that name.'); S.doc.sheets[i].name = n; }
      Sheet.recalc(); Sheet.tabs(); Sheet.select(0, 0); touched();
    } });
};
let drag = false;
$('grid').addEventListener('mousedown', e => {
  const td = e.target.closest('td[data-r]'), ch = e.target.closest('th[data-col]'), rh = e.target.closest('th[data-row]');
  if (Sheet.editing && td?.classList.contains('editing')) return;
  if (td) { e.preventDefault(); if (Sheet.editing) Sheet.commit(Sheet.editing.value); Sheet.select(+td.dataset.r, +td.dataset.c, e.shiftKey); drag = true; $('gridwrap').focus(); }
  else if (ch) { const c = +ch.dataset.col; Sheet.a = { r: Sheet.sh.cells.length - 1, c }; Sheet.f = { r: 0, c }; Sheet.draw(); Sheet.cursor(); $('gridwrap').focus(); }
  else if (rh) { const r = +rh.dataset.row; Sheet.a = { r, c: Sheet.sh.cells[0].length - 1 }; Sheet.f = { r, c: 0 }; Sheet.draw(); Sheet.cursor(); $('gridwrap').focus(); }
});
$('grid').addEventListener('mouseover', e => { if (!drag) return; const td = e.target.closest('td[data-r]'); if (td && (+td.dataset.r !== Sheet.f.r || +td.dataset.c !== Sheet.f.c)) Sheet.select(+td.dataset.r, +td.dataset.c, true); });
document.addEventListener('mouseup', () => drag = false);
$('grid').addEventListener('dblclick', e => { const td = e.target.closest('td[data-r]'); if (td) Sheet.edit(); });
$('gridwrap').addEventListener('keydown', e => {
  if (Sheet.editing || S.doc?.kind !== 'sheet' || e.target !== $('gridwrap')) return;
  const { r, c } = Sheet.f, k = e.key, mod = e.ctrlKey || e.metaKey;
  const mv = { ArrowUp: [-1, 0], ArrowDown: [1, 0], ArrowLeft: [0, -1], ArrowRight: [0, 1] }[k];
  if (mv) { e.preventDefault(); Sheet.select(r + mv[0], c + mv[1], e.shiftKey); }
  else if (k === 'Enter' || k === 'F2') { e.preventDefault(); Sheet.edit(); }
  else if (k === 'Tab') { e.preventDefault(); Sheet.select(r, c + (e.shiftKey ? -1 : 1)); }
  else if (k === 'Delete' || k === 'Backspace') { e.preventDefault(); Sheet.clear(); }
  else if (mod && k.toLowerCase() === 'z') { e.preventDefault(); const st = e.shiftKey ? Sheet.redo.pop() : Sheet.undo.pop(); if (st) { (e.shiftKey ? Sheet.undo : Sheet.redo).push(JSON.stringify(S.doc.sheets)); S.doc.sheets = JSON.parse(st); Sheet.si = Math.min(Sheet.si, S.doc.sheets.length - 1); Sheet.tabs(); Sheet.changed(); } }
  else if (mod && k.toLowerCase() === 'y') { e.preventDefault(); const st = Sheet.redo.pop(); if (st) { Sheet.undo.push(JSON.stringify(S.doc.sheets)); S.doc.sheets = JSON.parse(st); Sheet.tabs(); Sheet.changed(); } }
  else if (mod && k.toLowerCase() === 'a') { e.preventDefault(); Sheet.a = { r: 0, c: 0 }; Sheet.select(Sheet.sh.cells.length - 1, Sheet.sh.cells[0].length - 1, true); }
  else if (k.length === 1 && !mod && !e.altKey) { e.preventDefault(); Sheet.edit(k); }
});
document.addEventListener('copy', e => { if (S.doc?.kind === 'sheet' && document.activeElement === $('gridwrap')) { e.preventDefault(); e.clipboardData.setData('text/plain', Sheet.tsv()); toast('Copied ' + Sheet.refText()); } });
document.addEventListener('cut', e => { if (S.doc?.kind === 'sheet' && document.activeElement === $('gridwrap')) { e.preventDefault(); e.clipboardData.setData('text/plain', Sheet.tsv()); Sheet.clear(); } });
document.addEventListener('paste', e => {
  if (S.doc?.kind !== 'sheet' || document.activeElement !== $('gridwrap')) return;
  e.preventDefault(); const t = e.clipboardData.getData('text/plain'); if (!t) return;
  Sheet.pasteGrid(t.includes('\t') || !t.includes(',') ? t.replace(/\r?\n$/, '').split(/\r?\n/).map(l => l.split('\t')) : Office.readCsv(t));
});
$('fx').onfocus = () => { $('fx').value = Sheet.sh.cells[Sheet.f.r]?.[Sheet.f.c] ?? ''; };
$('fx').onkeydown = e => { if (e.key === 'Enter') { e.preventDefault(); Sheet.set(Sheet.f.r, Sheet.f.c, $('fx').value); Sheet.changed(); $('gridwrap').focus(); Sheet.select(Sheet.f.r + 1, Sheet.f.c); } else if (e.key === 'Escape') { $('fx').value = Sheet.sh.cells[Sheet.f.r][Sheet.f.c]; $('gridwrap').focus(); } };
$('sheetpane').querySelector('.fmt').onclick = e => { const b = e.target.closest('button[data-t]'); if (b) { Sheet.tool(b.dataset.t); $('gridwrap').focus(); } };

/* ---------- Claude ---------- */
const AI = { DOC: [['draft', 'Draft from my notes'], ['improve', 'Improve selection'], ['shorter', 'Make it shorter'], ['summary', 'Summarize'], ['continue', 'Continue writing'], ['proof', 'Fix spelling & grammar']],
  SHEET: [['explain', 'Explain this sheet'], ['table', 'Make a table'], ['formula', 'Write a formula'], ['check', 'Check for problems'], ['chart', 'Summarize the numbers']] };
let aiAbort = null;
function drawAiActions() { const k = S.doc.kind === 'doc' ? AI.DOC : AI.SHEET; $('aiacts').innerHTML = k.map(([a, l]) => `<button class="chip" data-a="${a}">${esc(l)}</button>`).join(''); $('aitier').value = conf.tier; delete $('aiq').dataset.a; $('aiq').placeholder = 'Ask Claude about this ' + (S.doc.kind === 'doc' ? 'document, or say what to write' : 'sheet, or say what to add'); }
$('aitier').onchange = () => { conf.tier = $('aitier').value; saveConf(); };
$('aiacts').onclick = e => { const b = e.target.closest('button[data-a]'); if (!b) return; const a = b.dataset.a;
  if (['draft', 'table', 'formula'].includes(a) && !$('aiq').value.trim()) { $('aiq').placeholder = a === 'draft' ? 'What should the document say? Paste notes or describe it, then press Ask.' : a === 'table' ? 'Describe the table, e.g. "monthly budget for 2027 with rent, food, transport".' : 'Describe what the formula should work out.'; $('aiq').dataset.a = a; $('aiq').focus(); return; }
  runAi(a, $('aiq').value.trim()); };
$('aiform').onsubmit = e => { e.preventDefault(); const q = $('aiq').value.trim(); const a = $('aiq').dataset.a || 'ask'; if (!q && a === 'ask') return; runAi(a, q); };
$('aiq').onkeydown = e => { if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) { e.preventDefault(); $('aiform').requestSubmit(); } };
$('aistop').onclick = () => aiAbort?.abort();
function sheetContext() {
  const s = Sheet.sh, used = trim(s.cells), R = Sheet.rect(), rows = used.slice(0, 300), cols = Math.min(used[0]?.length || 0, 40);
  const lines = rows.map((row, r) => (r + 1) + '\t' + row.slice(0, cols).map((raw, c) => { if (raw === '') return ''; const v = Calc.show(Sheet.book.cell(Sheet.si, r, c)); return String(raw).startsWith('=') ? `${v} {${raw}}` : v; }).join('\t'));
  return `Sheet "${s.name}" (${used.length} rows × ${used[0]?.length || 0} columns; ${S.doc.sheets.length > 1 ? 'other sheets: ' + S.doc.sheets.filter((_, i) => i !== Sheet.si).map(x => x.name).join(', ') : 'only sheet'}). Tab-separated, first value on each line is the row number; columns are ${Array.from({ length: cols }, (_, c) => Office.colName(c)).join(', ')}. Formula cells show value {formula}.${used.length > 300 ? ' Only the first 300 rows are shown.' : ''}\n${lines.join('\n') || '(empty)'}\n\nSelected: ${Sheet.refText()}. Cursor: ${Office.colName(Sheet.f.c)}${Sheet.f.r + 1}.`;
}
function buildPrompt(a, q) {
  const d = S.doc;
  if (d.kind === 'doc') {
    const s = $('src'), sel = s.value.slice(s.selectionStart, s.selectionEnd), full = s.value.slice(0, 60000);
    const base = `You are a writing assistant inside a Markdown editor. The document "${stem(d.name)}":\n<document>\n${full}\n</document>\n`;
    const only = '\nReply with only the new Markdown text, no preface, no code fences around it.';
    const T = {
      draft: `${base}\nWrite a well-structured Markdown document from these notes or instructions:\n${q}${only}`,
      improve: `${base}\nRewrite this part to read more clearly, keeping its meaning and the author's voice${q ? ' (' + q + ')' : ''}:\n<part>\n${sel || full}\n</part>${only}`,
      shorter: `${base}\nRewrite this to about half the length, keeping every key point:\n<part>\n${sel || full}\n</part>${only}`,
      summary: `${base}\nSummarize ${sel ? 'this part' : 'the document'} in a few bullet points${q ? ' (' + q + ')' : ''}.${sel ? '\n<part>\n' + sel + '\n</part>' : ''}${only}`,
      continue: `${base}\nContinue the document from where it ends, in the same voice and format, for one or two paragraphs or sections${q ? ' (' + q + ')' : ''}.${only}`,
      proof: `${base}\nFix spelling, grammar and punctuation only in this text; change nothing else:\n<part>\n${sel || full}\n</part>${only}`,
      ask: `${base}${sel ? 'Selected text:\n<part>\n' + sel + '\n</part>\n' : ''}\n${q}\n\nIf you write text meant to go into the document, give it as plain Markdown.`,
    };
    return { prompt: T[a], sel: sel ? [s.selectionStart, s.selectionEnd] : (['improve', 'shorter', 'proof'].includes(a) ? [0, s.value.length] : null) };
  }
  const ctx = sheetContext(), fnote = 'Formulas may use: ' + Calc.FUNCS.join(', ') + ', cell refs like A1, ranges like A1:B9, Sheet2!A1, and + - * / ^ & = <> < > <= >=.';
  const T = {
    explain: `${ctx}\n\nExplain briefly what this sheet holds and how it is calculated.${q ? ' ' + q : ''}`,
    table: `${ctx}\n\nCreate a table: ${q}\nReply with one short sentence, then the table as one \`\`\`csv code block (comma-separated, first line headers). You may use formulas starting with = that refer to cells as they will sit when the table is pasted with its top-left corner at ${Office.colName(Sheet.f.c)}${Sheet.f.r + 1}. ${fnote}`,
    formula: `${ctx}\n\nWrite one formula for cell ${Office.colName(Sheet.f.c)}${Sheet.f.r + 1} that: ${q}\n${fnote}\nReply with the formula alone in a \`\`\`formula code block starting with =, then one sentence explaining it.`,
    check: `${ctx}\n\nCheck this sheet for problems: errors, formulas that skip rows, inconsistent units or totals that don't add up. List what you find with cell refs, briefly.${q ? ' ' + q : ''}`,
    chart: `${ctx}\n\nSummarize what the numbers show in a few bullet points: totals, trends, outliers.${q ? ' ' + q : ''}`,
    ask: `${ctx}\n\n${q}\nIf you give data to paste into the sheet, use one \`\`\`csv code block; if you give a formula, use a \`\`\`formula block. ${fnote}`,
  };
  return { prompt: T[a] };
}
async function runAi(a, q) {
  if (!S.sample) return toast('Claude isn\'t available in this window. Open Symbiote Hypha from the Claude desktop app while signed in.');
  const labels = Object.fromEntries([...AI.DOC, ...AI.SHEET]); delete $('aiq').dataset.a;
  const { prompt, sel } = buildPrompt(a, q); const at = S.doc.kind === 'sheet' ? { ...Sheet.f } : null;
  const card = document.createElement('div'); card.className = 'ans';
  card.innerHTML = `<div class="q">${esc(labels[a] || 'Ask')}${q ? ': ' + esc(q.slice(0, 160)) : ''}</div><div class="body mut">Thinking…</div><div class="acts"></div>`;
  $('aiout').prepend(card); $('aiq').value = '';
  aiAbort = new AbortController(); $('aistop').hidden = false; $('aigo').disabled = true;
  let text = '';
  try {
    const r = await S.sample(prompt, { signal: aiAbort.signal, modelTier: conf.tier, cache: false, onText: ({ text: t }) => { text = t; card.querySelector('.body').className = 'body'; card.querySelector('.body').innerHTML = md(t); } });
    text = r?.text ?? text; card.querySelector('.body').className = 'body'; card.querySelector('.body').innerHTML = md(text);
    aiButtons(card, a, text.trim(), sel, at);
  } catch (e) { card.querySelector('.body').innerHTML = `<span class="err">${esc(e.name === 'AbortError' ? 'Stopped.' : (e.message || 'Claude couldn\'t answer.'))}</span>`; }
  finally { $('aistop').hidden = true; $('aigo').disabled = false; aiAbort = null; }
}
function aiButtons(card, a, text, sel, at) {
  const acts = card.querySelector('.acts'), add = (l, fn, pri) => { const b = document.createElement('button'); b.textContent = l; if (pri) b.className = 'pri'; b.onclick = fn; acts.append(b); };
  const copy = t => navigator.clipboard?.writeText(t).then(() => toast('Copied'), () => toast('Couldn\'t copy'));
  if (S.doc?.kind === 'doc') {
    const clean = text.replace(/^```(?:markdown|md)?\n([\s\S]*?)\n```$/, '$1');
    if (sel && ['improve', 'shorter', 'proof'].includes(a)) add('Replace ' + (sel[0] === 0 && sel[1] === $('src').value.length ? 'whole document' : 'selection'), () => { Doc.put(sel[0], sel[1], clean); toast('Replaced. Ctrl+Z undoes it.'); }, true);
    if (a === 'continue') add('Add at end', () => { const v = $('src').value; Doc.put(v.length, v.length, (v.endsWith('\n') ? '\n' : '\n\n') + clean + '\n'); }, true);
    add('Insert at cursor', () => { const s = $('src'); Doc.put(s.selectionEnd, s.selectionEnd, clean); }, !['improve', 'shorter', 'proof', 'continue'].includes(a));
    if (a === 'draft' && !$('src').value.replace(/^# .*\n*/, '').trim()) add('Use as document', () => Doc.put(0, $('src').value.length, clean + '\n'));
    add('Copy', () => copy(clean));
    return;
  }
  const csv = /```(?:csv|tsv)?\n([\s\S]*?)```/.exec(text), fx = /```formula\n\s*(=[^\n]+)\n?```/.exec(text) || /`(=[A-Z]+\([^`]*\))`/.exec(text);
  if (fx) add('Put in ' + Office.colName(at.c) + (at.r + 1), () => { Sheet.set(at.r, at.c, fx[1].trim()); Sheet.changed(); Sheet.select(at.r, at.c); }, true);
  if (csv && !fx) {
    const rows = Office.readCsv(csv[1].replace(/\n+$/, '') + '\n', csv[0].startsWith('```tsv') ? '\t' : undefined);
    add('Paste at ' + Office.colName(at.c) + (at.r + 1), () => { Sheet.pasteGrid(rows, at); }, true);
    if (S.doc.ext === 'xlsx') add('Add as new sheet', () => { let n = S.doc.sheets.length + 1; while (S.doc.sheets.some(s => s.name === 'Sheet' + n)) n++; Sheet.snap(); S.doc.sheets.push({ name: 'Sheet' + n, cells: rows }); Sheet.pad(S.doc.sheets.at(-1)); Sheet.si = S.doc.sheets.length - 1; Sheet.recalc(); Sheet.tabs(); Sheet.select(0, 0); touched(); });
  }
  add('Copy', () => copy(fx ? fx[1] : csv ? csv[1] : text));
}

/* ---------- settings ---------- */
$('setbtn').onclick = () => ask({ title: 'Settings', ok: 'Save',
  body: `<label for="sdir">Documents folder on this computer</label><input id="sdir" value="${esc(conf.dir)}">
  <label>New uploads go to (Proton Drive)</label><p style="margin:0">${esc(conf.up.name)} <span class="mut small">· change it from the Proton Drive view</span></p>
  <label for="scli">proton-drive program</label><input id="scli" value="${esc(S.cli || conf.cli)}" placeholder="found automatically">
  <p class="small mut">Sign in to Proton and install the drive tool from the Drive tab. Native Proton Docs and Sheets can't be downloaded by Proton's tool, so they open in your browser; you can export them there as .md, .docx, .csv or .xlsx and import them here.</p>`,
  run: async () => {
    const d = $('sdir').value.trim(); if (!d.startsWith('/') && !d.startsWith('~')) throw new Error('Give a full path starting with / or ~.');
    const c = $('scli').value.trim();
    if (c && c !== S.cli && !S.preview) { if (!await tryCli(expand(c))) throw new Error('That path doesn\'t run as proton-drive.'); S.cli = expand(c); }
    conf.dir = d; conf.cli = c ? expand(c) : ''; saveConf(); showLib();
  } });

/* ---------- icons + preview data ---------- */
const IC = {
  folder: '<svg class="ic" viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" style="color:var(--moss)" d="M3 6.5A2.5 2.5 0 0 1 5.5 4h3.6l2 2h7.4A2.5 2.5 0 0 1 21 8.5v9a2.5 2.5 0 0 1-2.5 2.5h-13A2.5 2.5 0 0 1 3 17.5z"/></svg>',
  doc: '<svg class="ic" viewBox="0 0 24 24" aria-hidden="true"><path fill="none" stroke="currentColor" stroke-width="1.6" style="color:var(--moss)" d="M6 3h8l4 4v14H6z M14 3v4h4 M9 12h6 M9 15h6 M9 18h4"/></svg>',
  sheet: '<svg class="ic" viewBox="0 0 24 24" aria-hidden="true"><path fill="none" stroke="currentColor" stroke-width="1.6" style="color:var(--accink)" d="M4 4h16v16H4z M4 9h16 M4 14h16 M10 4v16"/></svg>',
  file: '<svg class="ic" viewBox="0 0 24 24" aria-hidden="true"><path fill="none" stroke="currentColor" stroke-width="1.6" style="color:var(--mut)" d="M6 3h8l4 4v14H6z M14 3v4h4"/></svg>',
};
const Preview = {
  seed() {
    const d = '/home/you/Documents/Symbiote Docs', t = Date.now();
    Mem.set(d + '/Welcome.md', { mtime: t, data: '# Welcome to Docs & Sheets\n\nWrite in **Markdown** on the left and see it on the right.\n\n## Try this\n\n- [ ] Select a paragraph and press *Improve selection* in the Claude panel\n- [ ] Press **Save to Proton Drive** to keep a copy in your encrypted Drive\n- [ ] Open **Budget** to try the spreadsheet\n\n> Native Proton Docs and Sheets open in your browser from the Proton Drive view.\n' });
    Mem.set(d + '/Budget.xlsx', { mtime: t - 6e5, data: Office.writeXlsx([{ name: 'Monthly', cells: [['Item', 'Jan', 'Feb', 'Mar', 'Total'], ['Rent', '1200', '1200', '1200', '=SUM(B2:D2)'], ['Food', '420', '385', '460', '=SUM(B3:D3)'], ['Transport', '90', '110', '75', '=SUM(B4:D4)'], ['Internet', '55', '55', '55', '=SUM(B5:D5)'], ['Total', '=SUM(B2:B5)', '=SUM(C2:C5)', '=SUM(D2:D5)', '=SUM(E2:E5)']] }, { name: 'Notes', cells: [['Average month', '=Monthly!E6/3'], ['Biggest cost', '=IF(Monthly!E2>Monthly!E3,"Rent","Food")']] }], () => '') });
    Mem.set(d + '/Reading list.csv', { mtime: t - 864e5, data: 'Title,Author,Status\nThe Dispossessed,Ursula K. Le Guin,Reading\nBraiding Sweetgrass,Robin Wall Kimmerer,Done\nEntangled Life,Merlin Sheldrake,Next\n' });
  },
  node: (uid, name, type, mediaType) => ({ uid: 'VOL~' + uid, name: { ok: true, value: name }, type, mediaType }),
  drive(args) {
    const [g, c, p] = args;
    return new Promise(res => setTimeout(res, 250)).then(() => {
      if (g === 'filesystem' && c === 'list') return p === '/my-files' ? [this.node('f1', 'Work', 'folder'), this.node('d1', 'Meeting notes', 'file', 'application/vnd.proton.doc'), this.node('s1', 'Q1 numbers', 'file', 'application/vnd.proton.sheet'), this.node('m1', 'Ideas.md', 'file', 'text/markdown'), this.node('x1', 'Holiday photo.jpg', 'file', 'image/jpeg')] : [this.node('c1', 'Clients.csv', 'file', 'text/csv')];
      throw new Error('Preview only: nothing is uploaded.');
    });
  },
  file: n => n.endsWith('.csv') ? 'Client,City,Since\nOrchid Labs,Lisbon,2024\nMycelium Co,Leeds,2025\n' : '# Ideas\n\n- A garden journal that links to the Protocols app\n- Weekly review template\n',
};

/* ---------- boot ---------- */
(async function boot() {
  const hi = $('hicon'); hi.getContext('2d').drawImage(orchidIcon('docs', 128), 0, 0, hi.width, hi.height);
  let dk = null;
  if (EMB) { for (let i = 0; i < 30 && !window.parent.__sosDk; i++) await new Promise(r => setTimeout(r, 100)); dk = window.parent.__sosDk || null; }
  else { try { dk = await claude.use('desktop'); } catch { } }
  S.dk = dk;
  (async () => { // Claude: borrowed from Notes in the Apps panel, or our own when standalone
    if (EMB) { for (let i = 0; i < 40 && !window.parent.__sosSample; i++) await new Promise(r => setTimeout(r, 100)); S.sample = window.parent.__sosSample || null; }
    if (!S.sample) { try { S.sample = await window.claude?.use?.('sample'); } catch { } }
    $('acct').textContent = S.sample ? 'Claude ready' : 'Claude not available here';
  })();
  if (!EMB && dk?.app) dk.app.dock.setIcon(orchidIcon('docs').toDataURL('image/png')).catch(() => { });
  if (dk?.fs && dk?.childProcess) {
    const begin = async () => { S.home = await dk.os.homedir(); S.live = true; setView('lib'); findCli().then(c => S.cli = c); };
    let st = 'prompt'; try { st = await dk.permissions.state('full-access'); } catch { }
    if (st === 'granted') return begin();
    $('libgrid').innerHTML = '<div class="card setupcard"><h2>Docs &amp; Sheets needs access to your files</h2><p>It keeps your documents in a folder on this computer and runs Proton\'s <code>proton-drive</code> tool to save them to your Drive.</p><ul><li>It only edits files in its own documents folder. Imports and Drive downloads are copies.</li><li>It makes no network connections of its own.</li><li>Claude sees a document only when you ask it something.</li></ul><button class="pri" id="perm">Allow access</button></div>';
    $('perm').onclick = async () => { let r = {}; try { r = await dk.permissions.request(['full-access']); } catch { } if (r['full-access'] === 'granted') begin(); else if (r['full-access'] === 'denied') dk.permissions.manage().then(begin, () => { }); };
    return;
  }
  S.preview = true; S.home = '/home/you'; Preview.seed(); setView('lib');
  banner('Preview with sample files; nothing here is saved. Open Symbiote Hypha as the installed app to use your own files and Proton Drive.');
})();
