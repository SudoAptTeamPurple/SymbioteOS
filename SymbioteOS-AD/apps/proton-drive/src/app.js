// Symbiote Drive: Proton Drive through Proton's official `proton-drive` command-line tool.
// Guardrails: the app itself makes no network calls; it runs only the proton-drive program (plus a
// one-time chmod when installing it), always with argument lists and never through a shell. Proton keeps
// the sign-in in the system keyring. Nothing is deleted for good without a press of a button that says so,
// and downloads are never opened automatically.
const $ = id => document.getElementById(id);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const EMB = (() => { try { return window.parent !== window && !!window.parent.document; } catch { return false; } })();
if (EMB) document.documentElement.classList.add('emb');

const KEY = 'symbiote-drive.v1';
const conf = Object.assign({ cli: '', dl: '~/Downloads/Proton Drive', fileRule: 'rename' }, (() => { try { return JSON.parse(localStorage.getItem(KEY)) || {}; } catch { return {}; } })());
const saveConf = () => { try { localStorage.setItem(KEY, JSON.stringify(conf)); } catch { } };

const S = { dk: null, live: false, preview: false, home: '', cli: null, section: 'my-files', trail: [], items: [], sel: new Set(), jobs: [], jobSeq: 0, loadSeq: 0 };
const SECTIONS = { 'my-files': 'My files', 'shared-with-me': 'Shared with me', 'shared-by-me': 'Shared by me', devices: 'Computers', trash: 'Trash' };

/* ---------- small UI helpers ---------- */
let toastT;
function toast(msg, btn, fn) {
  $('tmsg').textContent = msg; const b = $('tbtn'); b.hidden = !btn;
  if (btn) { b.textContent = btn; b.onclick = () => { $('toast').hidden = true; fn(); }; }
  $('toast').hidden = false; clearTimeout(toastT); toastT = setTimeout(() => $('toast').hidden = true, btn ? 9000 : 4500);
}
function banner(html, btn, fn) { $('banner').hidden = false; $('bmsg').innerHTML = html; const b = $('bbtn'); b.hidden = !btn; if (btn) { b.textContent = btn; b.onclick = fn; } }
const hideBanner = () => $('banner').hidden = true;
function fmtSize(n) { if (n == null || isNaN(n)) return '–'; const u = ['B', 'KB', 'MB', 'GB', 'TB']; let i = 0; while (n >= 1024 && i < 4) { n /= 1024; i++; } return (i ? n.toFixed(n < 10 ? 1 : 0) : n) + ' ' + u[i]; }
function fmtDate(s) { if (!s) return ''; const d = new Date(s); if (isNaN(d)) return ''; const now = new Date(); return d.toLocaleDateString(undefined, d.getFullYear() === now.getFullYear() ? { month: 'short', day: 'numeric' } : { year: 'numeric', month: 'short', day: 'numeric' }) + ' ' + d.toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit' }); }
const expand = p => p.startsWith('~/') ? S.home + p.slice(1) : p === '~' ? S.home : p;
// A Drive path segment: the CLI treats "/" inside a name as "\/".
const seg = name => String(name).replace(/\//g, '\\/');
const badName = n => !n || /[\/\\]/.test(n) || n.startsWith('-') || n === '.' || n === '..' || n.length > 255;
const IC = {
  folder: '<svg class="ic" viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" style="color:var(--moss)" d="M3 6.5A2.5 2.5 0 0 1 5.5 4h3.6l2 2h7.4A2.5 2.5 0 0 1 21 8.5v9a2.5 2.5 0 0 1-2.5 2.5h-13A2.5 2.5 0 0 1 3 17.5z"/></svg>',
  file: '<svg class="ic" viewBox="0 0 24 24" aria-hidden="true"><path fill="none" stroke="currentColor" stroke-width="1.6" style="color:var(--mut)" d="M6 3h8l4 4v14H6z M14 3v4h4"/></svg>',
  device: '<svg class="ic" viewBox="0 0 24 24" aria-hidden="true"><path fill="none" stroke="currentColor" stroke-width="1.8" style="color:var(--moss)" d="M4 5h16v11H4z M2 19h20"/></svg>',
};

/* ---------- running proton-drive ---------- */
// Runs the CLI with an argument list (no shell). Resolves {code, out, err}.
function runCli(args, job) {
  return new Promise((res, rej) => {
    let p;
    try { p = S.dk.childProcess.spawn(S.cli, args); } catch (e) { return rej(e); }
    let out = '', err = '';
    if (job) job.proc = p;
    p.stdout.on('data', d => { out += d; job?.onOut?.(d); });
    p.stderr.on('data', d => { err += d; });
    p.on('error', e => rej(new Error(/ENOENT/.test(e.message) ? 'The proton-drive program wasn\'t found at ' + S.cli + '.' : e.message)));
    p.on('exit', code => res({ code, out, err }));
  });
}
function cliError(r) {
  const lines = (r.err + '\n' + r.out).split('\n').map(l => l.trim()).filter(l => l && !l.startsWith('[') && !l.startsWith('{'));
  const m = lines.pop() || ('proton-drive stopped (code ' + r.code + ')');
  const e = new Error(m.replace(/^Error:\s*/, ''));
  if (/login first|not logged in|unauthori[sz]ed|session.*(expired|invalid)/i.test(m)) e.auth = true;
  return e;
}
function parseJson(out) {
  const t = out.trim(); if (!t) return null;
  try { return JSON.parse(t); } catch { }
  const lines = t.split('\n'); // last parseable line (the summary line of a transfer)
  for (let i = lines.length - 1; i >= 0; i--) { try { return JSON.parse(lines[i]); } catch { } }
  throw new Error('proton-drive gave an answer this app couldn\'t read.');
}
// Metadata commands run one after another; transfers run on their own.
let queue = Promise.resolve();
function drive(args) {
  if (S.preview) return Preview.run(args);
  const p = queue.then(async () => { const r = await runCli([...args, '--json']); if (r.code !== 0) throw cliError(r); return parseJson(r.out); });
  queue = p.catch(() => { });
  return p.catch(e => { if (e.auth) signedOut(); throw e; });
}

/* ---------- finding / installing the CLI ---------- */
async function tryCli(path) {
  try {
    const r = await new Promise((res, rej) => { const p = S.dk.childProcess.spawn(path, ['version']); let o = '', e = ''; p.stdout.on('data', d => o += d); p.stderr.on('data', d => e += d); p.on('error', rej); p.on('exit', c => res({ c, o: o + e })); });
    return r.c === 0 ? (r.o.trim().split('\n').slice(0, 2).join(' · ') || 'proton-drive') : null;
  } catch { return null; }
}
async function findCli() {
  const cands = [conf.cli, S.home + '/.local/bin/proton-drive', S.home + '/bin/proton-drive', '/usr/local/bin/proton-drive', '/usr/bin/proton-drive', 'proton-drive'].filter(Boolean);
  // A PATH set only in the login shell (e.g. ~/bin from .profile) is invisible to the app, so ask the shell too.
  const viaShell = await new Promise(res => { try { const p = S.dk.childProcess.spawn('bash', ['-lc', 'command -v proton-drive']); let o = ''; p.stdout.on('data', d => o += d); p.on('error', () => res('')); p.on('exit', () => res(o.trim().split('\n')[0] || '')); } catch { res(''); } });
  if (viaShell.startsWith('/')) cands.push(viaShell);
  for (const c of [...new Set(cands)]) {
    if (c.startsWith('/') && !await S.dk.fs.exists(c).catch(() => false)) continue;
    const v = await tryCli(c);
    if (v) { S.cli = c; S.version = v; return true; }
  }
  return false;
}
async function findDownloaded() {
  const out = [];
  async function scan(dir, depth) {
    let ents = []; try { ents = await S.dk.fs.readdir(dir); } catch { return; }
    for (const e of ents) {
      const p = dir + '/' + e.name;
      if (e.isDirectory && depth > 0 && /proton|drive|linux|x64|arm64/i.test(e.name)) await scan(p, depth - 1);
      else if (e.isFile && /^proton-drive/i.test(e.name)) { const st = await S.dk.fs.stat(p).catch(() => null); if (st) out.push({ path: p, name: e.name, size: st.size, mtime: st.mtimeMs }); }
    }
  }
  await scan(S.home + '/Downloads', 2);
  return out.sort((a, b) => b.mtime - a.mtime);
}
function chmodX(path) {
  return new Promise((res, rej) => { const p = S.dk.childProcess.spawn('chmod', ['755', path]); p.on('error', rej); p.on('exit', c => c === 0 ? res() : rej(new Error('chmod failed'))); });
}
async function installFrom(file) {
  const target = S.home + '/.local/bin/proton-drive';
  await S.dk.fs.mkdir(S.home + '/.local/bin', { recursive: true });
  if (await S.dk.fs.exists(target)) await S.dk.fs.rename(target, target + '.old');
  await S.dk.fs.copyFile(file.path, target);
  await chmodX(target);
  const v = await tryCli(target);
  if (!v) throw new Error('The copied file doesn\'t run. It may be the wrong build: on most PCs pick linux/x64, and use linux/x64-baseline if it fails with "Illegal instruction".');
  conf.cli = target; saveConf(); S.cli = target; S.version = v;
}

/* ---------- setup screens ---------- */
function showSetup(html) { $('setup').innerHTML = html; $('setup').hidden = false; $('app').hidden = true; }
const GUARDS = `<ul class="guard"><li>The app only runs Proton's own <code>proton-drive</code> program. It makes no other connections.</li><li>Your sign-in is stored by Proton in this computer's keyring, never in a plain file.</li><li>Files go to Proton's Trash first. Deleting for good always asks you first.</li><li>Downloads are saved to a folder and never opened automatically.</li></ul>`;
async function setupCli(msg) {
  const found = await findDownloaded();
  showSetup(`<div class="card setupcard"><h2>Set up Proton's drive tool</h2>
  ${msg ? `<p class="err">${esc(msg)}</p>` : ''}
  <p>This app works through <b>proton-drive</b>, the command-line tool Proton publishes for Linux. It isn't on this computer yet.</p>
  <ol><li>Open <a href="https://proton.me/download/drive/cli/index.html" target="_blank" rel="noopener">proton.me/download/drive/cli</a> and download the <b>linux/x64</b> build (use <b>linux/x64-baseline</b> if the normal one fails with "Illegal instruction").</li>
  <li>Come back here and press <b>Install from Downloads</b>. The app copies it to <code>~/.local/bin/proton-drive</code> and makes it runnable.</li>
  <li>You need a working keyring (GNOME Keyring or KWallet). The Mail app's setup already covers this.</li></ol>
  <div id="dlfound">${found.length ? `<p>Found <code>${esc(found[0].path)}</code> (${fmtSize(found[0].size)}, ${fmtDate(new Date(found[0].mtime))}).</p>` : '<p class="mut">No proton-drive download found in ~/Downloads yet.</p>'}</div>
  <div class="row2"><button class="pri" id="inst" ${found.length ? '' : 'disabled'}>Install from Downloads</button><button id="recheck">Check again</button></div>
  <label for="clipath">Or, if it's already somewhere else, its full path</label>
  <div class="row2"><input id="clipath" placeholder="/home/you/bin/proton-drive" value="${esc(conf.cli)}"><button id="usepath">Use this</button></div>
  <h3>How this app keeps things safe</h3>${GUARDS}</div>`);
  $('recheck').onclick = () => start();
  $('inst').onclick = async () => { $('inst').disabled = true; $('inst').textContent = 'Installing…'; try { await installFrom(found[0]); toast('Installed ' + S.version); start(); } catch (e) { setupCli(e.message); } };
  $('usepath').onclick = async () => { const p = expand($('clipath').value.trim()); if (!p) return; const v = await tryCli(p); if (!v) return setupCli('That path doesn\'t run as proton-drive.'); conf.cli = p; saveConf(); start(); };
}
let loginProc = null;
function setupLogin(msg) {
  showSetup(`<div class="card setupcard"><h2>Sign in to Proton Drive</h2>
  ${msg ? `<p class="err">${esc(msg)}</p>` : ''}
  <p>Signing in happens in your web browser on Proton's own page, so your password never passes through this app. Proton then keeps the session in this computer's keyring.</p>
  <div class="row2"><button class="pri" id="login">Sign in with Proton</button></div>
  <div id="loginwait" hidden><p><span class="spin" style="display:inline-block;vertical-align:middle"></span> Waiting for you to finish signing in in the browser…</p>
  <p id="loginurl"></p><button id="logincancel">Cancel</button></div>
  <p class="mut small">Using ${esc(S.version || 'proton-drive')} at <code>${esc(S.cli)}</code>.</p>
  <h3>How this app keeps things safe</h3>${GUARDS}</div>`);
  $('login').onclick = signIn;
}
function signIn() {
  $('login').disabled = true; $('loginwait').hidden = false;
  const job = { onOut: d => { for (const l of String(d).split('\n')) { try { const o = JSON.parse(l); if (typeof o.signInUrl === 'string' && o.signInUrl.startsWith('https://')) $('loginurl').innerHTML = 'If the browser didn\'t open, open this link (it can be on another device):<br><a href="' + esc(o.signInUrl) + '" target="_blank" rel="noopener">' + esc(o.signInUrl) + '</a>'; } catch { } } } };
  $('logincancel').onclick = () => { job.cancelled = true; job.proc?.kill(); };
  loginProc = runCli(['auth', 'login', '--json'], job).then(r => {
    loginProc = null;
    if (r.code === 0) { toast('Signed in'); return start(); }
    setupLogin(job.cancelled ? '' : cliError(r).message);
  }).catch(e => setupLogin(e.message));
}
function signedOut() { $('acct').textContent = 'Signed out'; $('signout').hidden = true; setupLogin('You\'re signed out of Proton Drive. Sign in again to continue.'); }
$('signout').onclick = () => ask({
  title: 'Sign out of Proton Drive?', body: '<p>This removes the Proton session from this computer\'s keyring. Your files stay in Proton Drive.</p>', ok: 'Sign out',
  run: async () => { const r = await runCli(['auth', 'logout']); if (r.code !== 0) throw cliError(r); signedOut(); }
});

/* ---------- start ---------- */
async function start() {
  hideBanner();
  if (!await findCli()) return setupCli();
  $('acct').textContent = 'Checking sign-in…';
  try { S.section = 'my-files'; S.trail = []; await showList(); }
  catch (e) { if (e.auth) return; $('acct').textContent = 'Not connected'; return showSetup(`<div class="card setupcard"><h2>Couldn't reach Proton Drive</h2><p class="err">${esc(e.message)}</p><div class="row2"><button class="pri" id="again">Try again</button></div></div>`), $('again').onclick = start; }
}
function ready() { $('setup').hidden = true; $('app').hidden = false; $('acct').textContent = S.preview ? 'Preview (sample files)' : 'Signed in'; $('signout').hidden = S.preview; }

/* ---------- listing ---------- */
const top0 = () => S.trail[0];
function listPath() {
  const t = S.trail, last = t[t.length - 1];
  switch (S.section) {
    case 'my-files': return t.length ? '/my-files/' + last.uid : '/my-files';
    case 'shared-with-me': return !t.length ? '/shared-with-me' : t.length === 1 ? '/shared-with-me/' + seg(t[0].name) : '/shared-with-me/' + seg(t[0].name) + '/' + last.uid;
    case 'devices': return !t.length ? '/devices' : t.length === 1 ? '/devices/' + seg(t[0].name) : '/devices/' + seg(t[0].name) + '/' + last.uid;
    default: return '/' + S.section;
  }
}
function nodePath(it) {
  switch (S.section) {
    case 'trash': return '/trash/' + seg(it.name);
    case 'shared-with-me': return S.trail.length ? '/shared-with-me/' + seg(top0().name) + '/' + it.uid : '/shared-with-me/' + seg(it.name);
    case 'devices': return S.trail.length ? '/devices/' + seg(top0().name) + '/' + it.uid : null;
    default: return '/my-files/' + it.uid; // a node id works as a path step anywhere in your own volume
  }
}
function norm(n) {
  if (S.section === 'devices' && !S.trail.length) return { uid: n.rootFolderUid || n.uid || '', name: n.name?.ok ? n.name.value : (n.name?.error?.name || 'Computer'), type: 'device' };
  const name = n.name?.ok ? n.name.value : (typeof n.name === 'string' ? n.name : '');
  const rev = n.activeRevision || {};
  return {
    uid: n.uid, name: name || n.uid, badName: !name, type: n.type === 'folder' ? 'folder' : 'file',
    size: n.type === 'folder' ? null : (rev.claimedSize ?? rev.storageSize ?? null),
    mtime: rev.claimedModificationTime || n.modificationTime || n.creationTime, trashTime: n.trashTime,
    shared: !!n.isShared, link: !!n.isSharedByUrl, role: n.directRole, owner: n.ownedBy?.email, mime: n.mediaType,
  };
}
async function showList() {
  const seq = ++S.loadSeq;
  $('rows').innerHTML = ''; $('emptymsg').hidden = false; $('emptymsg').textContent = 'Loading…';
  drawChrome();
  const data = await drive(['filesystem', 'list', listPath()]);
  if (seq !== S.loadSeq) return;
  ready();
  S.items = (Array.isArray(data) ? data : []).map(norm).sort((a, b) => (a.type === 'file') - (b.type === 'file') || a.name.localeCompare(b.name, undefined, { numeric: true }));
  S.sel.clear(); drawRows();
}
function load() { return showList().catch(e => { if (!e.auth) { $('emptymsg').hidden = false; $('emptymsg').textContent = 'Couldn\'t load this folder: ' + e.message; } }); }
function go(section, trail = []) { S.section = section; S.trail = trail; $('filter').value = ''; load(); }

function drawChrome() {
  for (const b of $('nav').querySelectorAll('button')) b.setAttribute('aria-current', b.dataset.s === S.section);
  const crumbs = [{ label: SECTIONS[S.section], i: -1 }, ...S.trail.map((t, i) => ({ label: t.name, i }))];
  $('crumbs').innerHTML = crumbs.map(c => `<li><button data-i="${c.i}">${esc(c.label)}</button></li>`).join('');
  const canUpload = writable();
  $('upbtn').hidden = $('uppath').hidden = $('mkdir').hidden = !canUpload;
  $('empty').hidden = S.section !== 'trash';
  $('where').textContent = S.section === 'shared-by-me' ? 'Everything you share, wherever it lives. Open its folder from My files to browse inside it.'
    : S.section === 'trash' ? 'Items here can be restored. Deleting for good can\'t be undone.'
    : S.section === 'devices' && !S.trail.length ? 'Computers backed up with Proton Drive\'s desktop apps.' : '';
}
const writable = () => (S.section === 'my-files') || (S.section === 'devices' && S.trail.length > 0) || (S.section === 'shared-with-me' && S.trail.length > 0 && ['editor', 'admin'].includes(top0().role));
$('crumbs').onclick = e => { const b = e.target.closest('button'); if (!b) return; const i = +b.dataset.i; go(S.section, S.trail.slice(0, i + 1)); };
$('nav').onclick = e => { const b = e.target.closest('button[data-s]'); if (b) go(b.dataset.s); };
$('refresh').onclick = load;
$('filter').oninput = drawRows;

function drawRows() {
  const q = $('filter').value.trim().toLowerCase();
  const list = S.items.filter(it => !q || it.name.toLowerCase().includes(q));
  const trash = S.section === 'trash', dev = S.section === 'devices' && !S.trail.length;
  $('rows').innerHTML = list.map(it => {
    const i = S.items.indexOf(it), sel = S.sel.has(i);
    const open = it.type === 'folder' || it.type === 'device';
    const canOpen = open && !trash && S.section !== 'shared-by-me';
    const badges = [it.link ? '<span class="badge link">Public link</span>' : it.shared ? '<span class="badge">Shared</span>' : '', it.role && it.role !== 'admin' && it.role !== 'inherited' && S.section === 'shared-with-me' ? `<span class="badge">${esc(it.role)}</span>` : ''].join('');
    const acts = dev ? '' : trash
      ? `<button class="sm" data-act="restore" data-i="${i}">Restore</button>`
      : `<button class="sm" data-act="download" data-i="${i}">Download</button>${S.section !== 'shared-with-me' || S.trail.length ? `<button class="sm" data-act="share" data-i="${i}">Share</button>` : ''}${writable() || S.section === 'shared-by-me' ? `<button class="sm" data-act="more" data-i="${i}" aria-label="More for ${esc(it.name)}">More</button>` : ''}`;
    return `<tr aria-selected="${sel}"><td class="ck">${dev ? '' : `<input type="checkbox" data-ck="${i}" ${sel ? 'checked' : ''} aria-label="Select ${esc(it.name)}">`}</td>
      <td><div class="nm">${IC[it.type]}${canOpen ? `<button data-open="${i}">${esc(it.name)}</button>` : `<span class="t">${esc(it.name)}</span>`}${badges}</div></td>
      <td class="num">${it.type === 'file' ? fmtSize(it.size) : ''}</td><td class="mod">${fmtDate(trash ? it.trashTime || it.mtime : it.mtime)}</td><td class="acts">${acts}</td></tr>`;
  }).join('');
  $('emptymsg').hidden = list.length > 0;
  $('emptymsg').textContent = q ? 'Nothing here matches "' + q + '".' : trash ? 'Trash is empty.' : S.section === 'shared-with-me' && !S.trail.length ? 'Nobody has shared anything with you yet.' : S.section === 'shared-by-me' ? 'You aren\'t sharing anything yet.' : dev ? 'No computers are backed up to this account.' : writable() ? 'This folder is empty. Drop files here or use Upload files.' : 'This folder is empty.';
  $('ckall').checked = list.length > 0 && list.every(it => S.sel.has(S.items.indexOf(it)));
  $('ckall').disabled = dev;
  drawSel();
}
function drawSel() {
  const n = S.sel.size; $('selbar').hidden = !n; if (!n) return;
  $('selcount').textContent = n + ' selected';
  const trash = S.section === 'trash';
  $('selacts').innerHTML = trash
    ? '<button class="sm" data-sel="restore">Restore</button><button class="sm" data-sel="delete">Delete for good</button>'
    : '<button class="sm" data-sel="download">Download</button>' + (S.section === 'my-files' ? '<button class="sm" data-sel="move">Move</button>' : '') + (writable() ? '<button class="sm" data-sel="trash">Move to trash</button>' : '');
}
const selected = () => [...S.sel].map(i => S.items[i]).filter(Boolean);
$('rows').onclick = e => {
  const o = e.target.closest('[data-open]'); if (o) { const it = S.items[+o.dataset.open]; return go(S.section, [...S.trail, { uid: it.uid, name: it.name, role: it.role }]); }
  const a = e.target.closest('[data-act]'); if (!a) return; const it = S.items[+a.dataset.i];
  ({ download: () => download([it]), share: () => share(it), restore: () => restore([it]), more: () => more(it, a) })[a.dataset.act]?.();
};
$('rows').onchange = e => { const c = e.target.dataset?.ck; if (c === undefined) return; e.target.checked ? S.sel.add(+c) : S.sel.delete(+c); e.target.closest('tr').setAttribute('aria-selected', e.target.checked); drawSel(); };
$('ckall').onchange = e => { const q = $('filter').value.trim().toLowerCase(); S.items.forEach((it, i) => { if (!q || it.name.toLowerCase().includes(q)) e.target.checked ? S.sel.add(i) : S.sel.delete(i); }); drawRows(); };
$('selclear').onclick = () => { S.sel.clear(); drawRows(); };
$('selacts').onclick = e => { const b = e.target.closest('[data-sel]'); if (!b) return; const its = selected();
  ({ download: () => download(its), move: () => move(its), trash: () => trash(its), restore: () => restore(its), delete: () => delForever(its) })[b.dataset.sel]?.(); };

/* ---------- dialog ---------- */
// One dialog for every question. run() does the work; an error stays in the dialog.
function ask({ title, body, ok = 'OK', danger, run, onOpen }) {
  const d = $('dlg'); $('dh').textContent = title; $('db').innerHTML = body; $('derr').hidden = true;
  $('dok').textContent = ok; $('dok').className = danger ? 'pri danger' : 'pri'; $('dok').hidden = !run; $('dno').textContent = run ? 'Cancel' : 'Close';
  $('dform').onsubmit = async e => {
    if (e.submitter?.value !== 'ok' || !run) return;
    e.preventDefault(); $('dok').disabled = true; $('derr').hidden = true;
    try { const keep = await run(); if (keep !== 'keep') d.close(); } catch (x) { $('derr').textContent = x.message; $('derr').hidden = false; }
    $('dok').disabled = false;
  };
  d.showModal(); onOpen?.();
}

/* ---------- actions ---------- */
function more(it, btn) {
  const path = nodePath(it);
  const rows = [];
  if (writable()) rows.push(['Rename', () => rename(it)]);
  if (S.section === 'my-files') rows.push(['Move', () => move([it])]);
  if (writable()) rows.push(['Move to trash', () => trash([it])]);
  if (S.section === 'shared-by-me') rows.push(['Sharing settings', () => share(it)]);
  rows.push(['Details', () => details(it, path)]);
  ask({ title: it.name, body: '<div class="picklist" id="mlist">' + rows.map((r, i) => `<button type="button" data-m="${i}">${esc(r[0])}</button>`).join('') + '</div>' });
  $('mlist').onclick = e => { const b = e.target.closest('[data-m]'); if (!b) return; $('dlg').close(); rows[+b.dataset.m][1](); };
}
async function details(it, path) {
  ask({ title: it.name, body: '<p class="mut">Loading…</p>' });
  try {
    const n = await drive(['filesystem', 'info', path]);
    const rev = n?.activeRevision || {};
    const rowsH = [['Type', it.type === 'folder' ? 'Folder' : (n?.mediaType || 'File')], ['Size', it.type === 'file' ? fmtSize(rev.claimedSize ?? rev.storageSize) : ''], ['Modified', fmtDate(rev.claimedModificationTime || n?.modificationTime)], ['Created', fmtDate(n?.creationTime)], ['Owner', n?.ownedBy?.email || ''], ['Shared', n?.isSharedByUrl ? 'Public link' : n?.isShared ? 'With people' : 'No'], ['SHA-1', rev.claimedDigests?.sha1 || '']].filter(r => r[1]);
    $('db').innerHTML = '<table class="files">' + rowsH.map(r => `<tr><td class="mut">${esc(r[0])}</td><td style="overflow-wrap:anywhere">${esc(r[1])}</td></tr>`).join('') + '</table>';
  } catch (e) { $('db').innerHTML = `<p class="err">${esc(e.message)}</p>`; }
}
function rename(it) {
  ask({ title: 'Rename', ok: 'Rename', body: `<label for="rn">New name</label><input id="rn" value="${esc(it.name)}" required>`,
    onOpen: () => { const r = $('rn'); r.focus(); const dot = it.type === 'file' ? it.name.lastIndexOf('.') : -1; r.setSelectionRange(0, dot > 0 ? dot : it.name.length); },
    run: async () => { const v = $('rn').value.trim(); if (v === it.name) return; if (badName(v)) throw new Error('Use a name without / or \\, not starting with -.'); await drive(['filesystem', 'rename', nodePath(it), v]); toast('Renamed to ' + v); load(); } });
}
$('mkdir').onclick = () => ask({ title: 'New folder', ok: 'Create', body: '<label for="mk">Folder name</label><input id="mk" required>', onOpen: () => $('mk').focus(),
  run: async () => { const v = $('mk').value.trim(); if (badName(v)) throw new Error('Use a name without / or \\, not starting with -.'); if (S.items.some(i => i.name === v)) throw new Error('Something here already has that name.'); await drive(['filesystem', 'create-folder', listPath(), v]); toast('Created ' + v); load(); } });
async function trash(its) {
  await drive(['filesystem', 'trash', ...its.map(nodePath)]).then(() => {
    const names = its.map(i => i.name);
    toast((its.length === 1 ? names[0] : its.length + ' items') + ' moved to Trash', 'Undo', () => drive(['filesystem', 'restore', ...names.map(n => '/trash/' + seg(n))]).then(() => { toast('Restored'); load(); }, e => toast(e.message)));
    load();
  }, e => toast(e.message));
}
async function restore(its) { try { await drive(['filesystem', 'restore', ...its.map(nodePath)]); toast(its.length === 1 ? its[0].name + ' restored' : its.length + ' items restored'); load(); } catch (e) { toast(e.message); } }
function delForever(its) {
  ask({ title: 'Delete for good?', ok: its.length === 1 ? 'Delete for good' : 'Delete ' + its.length + ' items for good', danger: true,
    body: `<p class="warnbox">This can't be undone. These items will be removed from Proton Drive permanently:</p><ul>${its.slice(0, 12).map(i => `<li>${esc(i.name)}</li>`).join('')}${its.length > 12 ? `<li>and ${its.length - 12} more</li>` : ''}</ul>`,
    run: async () => { await drive(['filesystem', 'delete', ...its.map(nodePath)]); toast('Deleted for good'); load(); } });
}
$('empty').onclick = () => ask({ title: 'Empty Trash?', ok: 'Empty Trash', danger: true,
  body: `<p class="warnbox">Everything in Trash (${S.items.length} item${S.items.length === 1 ? '' : 's'}) will be deleted for good. This can't be undone. Photos trash isn't affected.</p>`,
  run: async () => { await drive(['filesystem', 'empty-trash']); toast('Trash is being emptied'); setTimeout(load, 1500); } });

// Move: pick a folder in My files.
function move(its) {
  let trail = [];
  const ids = new Set(its.map(i => i.uid));
  async function draw() {
    $('mvwhere').textContent = 'My files' + trail.map(t => ' › ' + t.name).join('');
    $('mvlist').innerHTML = '<p class="mut" style="padding:8px 12px">Loading…</p>';
    try {
      const data = await drive(['filesystem', 'list', trail.length ? '/my-files/' + trail[trail.length - 1].uid : '/my-files', '--type', 'folder']);
      const fs = (data || []).map(n => ({ uid: n.uid, name: n.name?.ok ? n.name.value : n.uid })).filter(f => !ids.has(f.uid)).sort((a, b) => a.name.localeCompare(b.name));
      $('mvlist').innerHTML = (trail.length ? '<button type="button" data-up="1">↑ Up one level</button>' : '') + fs.map((f, i) => `<button type="button" data-f="${i}">${IC.folder} ${esc(f.name)}</button>`).join('') || '<p class="mut" style="padding:8px 12px">No folders inside.</p>';
      $('mvlist').onclick = e => { const b = e.target.closest('button'); if (!b) return; if (b.dataset.up) trail.pop(); else trail.push(fs[+b.dataset.f]); draw(); };
    } catch (e) { $('mvlist').innerHTML = `<p class="err">${esc(e.message)}</p>`; }
  }
  ask({ title: 'Move ' + (its.length === 1 ? its[0].name : its.length + ' items'), ok: 'Move here', body: '<p>To: <b id="mvwhere"></b></p><div class="picklist" id="mvlist"></div>', onOpen: draw,
    run: async () => { const dest = trail.length ? '/my-files/' + trail[trail.length - 1].uid : '/my-files'; if (dest === listPath()) throw new Error('They\'re already in this folder.'); await drive(['filesystem', 'move', ...its.map(nodePath), dest]); toast('Moved to ' + (trail.length ? trail[trail.length - 1].name : 'My files')); load(); } });
}

// Sharing: public links.
function share(it) {
  const path = nodePath(it);
  ask({ title: 'Share ' + it.name, body: '<p class="mut">Loading sharing settings…</p>' });
  const render = info => {
    const u = info?.urlAccess, members = (info?.members || []).length, inv = (info?.protonInvitations || []).length + (info?.nonProtonInvitations || []).length;
    const url = u && typeof u.url === 'string' && u.url.startsWith('https://') ? u.url : '';
    $('db').innerHTML = `${url ? `<p><b>Public link is on</b> (${esc(u.role === 'editor' ? 'anyone with the link can edit' : 'anyone with the link can view')}${u.expirationTime ? ', expires ' + esc(fmtDate(u.expirationTime)) : ''}${u.customPassword ? ', password set' : ''}).</p>
      <div class="linkbox"><input id="lnk" readonly value="${esc(url)}" aria-label="Public link"><button type="button" id="cpy">Copy</button></div>
      <p class="small mut">${u.numberOfInitializedDownloads ?? 0} download${u.numberOfInitializedDownloads === 1 ? '' : 's'} so far.</p>` : '<p>No public link yet. Anyone who has a public link can open this without a Proton account.</p>'}
      ${members || inv ? `<p class="small mut">Also shared with ${members} ${members === 1 ? 'person' : 'people'}${inv ? ' and ' + inv + ' pending invitation' + (inv === 1 ? '' : 's') : ''}. Manage people in Proton Drive on the web.</p>` : ''}
      <h3>${url ? 'Change the link' : 'Create a public link'}</h3>
      <label for="lrole">People with the link can</label><select id="lrole"><option value="viewer">View and download</option><option value="editor" ${u?.role === 'editor' ? 'selected' : ''}>Edit</option></select>
      <label for="lexp">Expires on (optional)</label><input id="lexp" type="date" value="${u?.expirationTime ? new Date(u.expirationTime).toISOString().slice(0, 10) : ''}">
      <label for="lpw">Extra password (optional)</label><input id="lpw" type="password" autocomplete="new-password">
      <p class="small mut">The password is passed to proton-drive while it runs. Leave it empty for a link without one.</p>
      ${url ? '<div class="row2"><button type="button" id="lrm" class="danger">Turn off public link</button></div>' : ''}`;
    $('dok').hidden = false; $('dok').textContent = url ? 'Update link' : 'Create link';
    if (url) {
      $('cpy').onclick = () => { $('lnk').select(); (navigator.clipboard?.writeText(url) || Promise.reject()).then(() => toast('Link copied'), () => { document.execCommand?.('copy'); toast('Link selected; press Ctrl+C'); }); };
      $('lrm').onclick = async () => { $('lrm').disabled = true; try { await drive(['sharing', 'remove-url', path]); toast('Public link turned off'); $('dlg').close(); load(); } catch (e) { $('derr').textContent = e.message; $('derr').hidden = false; $('lrm').disabled = false; } };
    }
  };
  $('dform').onsubmit = async e => {
    if (e.submitter?.value !== 'ok') return; e.preventDefault(); $('dok').disabled = true; $('derr').hidden = true;
    try {
      const args = ['sharing', 'set-url', path, '--role', $('lrole').value];
      if ($('lexp').value) args.push('--expiration', $('lexp').value);
      if ($('lpw').value) args.push('--password', $('lpw').value);
      const info = await drive(args); render(info); toast('Public link ready'); if (!it.link) load();
    } catch (x) { $('derr').textContent = x.message; $('derr').hidden = false; }
    $('dok').disabled = false;
  };
  $('dok').hidden = true;
  drive(['sharing', 'status', path]).then(render, e => { $('db').innerHTML = `<p class="err">${esc(e.message)}</p>`; });
}

/* ---------- transfers ---------- */
function addJob(label) { const j = { id: ++S.jobSeq, label, state: 'running', detail: 'Starting…' }; S.jobs.unshift(j); drawJobs(); return j; }
function drawJobs() {
  S.jobs = S.jobs.slice(0, 12); $('jobs').hidden = !S.jobs.length;
  $('joblist').innerHTML = S.jobs.map(j => `<div class="job ${j.state}">${j.state === 'running' ? '<span class="spin" aria-hidden="true"></span>' : ''}<div class="jl"><div>${esc(j.label)}</div><div class="jd">${esc(j.detail)}</div></div>
    ${j.state === 'running' ? `<button class="sm" data-cancel="${j.id}">Cancel</button>` : ''}${j.state === 'done' && j.folder ? `<button class="sm" data-show="${j.id}">Show in folder</button>` : ''}${j.state !== 'running' ? `<button class="sm ghost" data-clear="${j.id}" aria-label="Clear">✕</button>` : ''}</div>`).join('');
}
$('joblist').onclick = e => {
  const b = e.target.closest('button'); if (!b) return; const j = S.jobs.find(x => x.id === +(b.dataset.cancel || b.dataset.show || b.dataset.clear)); if (!j) return;
  if (b.dataset.cancel) { j.cancelled = true; j.proc?.kill(); }
  if (b.dataset.show) S.dk.shell.showItemInFolder(j.folder).catch(e => toast(e.message));
  if (b.dataset.clear) { S.jobs = S.jobs.filter(x => x !== j); drawJobs(); }
};
async function transfer(job, args, after) {
  if (S.preview) { await new Promise(r => setTimeout(r, 700)); job.state = 'done'; job.detail = 'Preview: nothing was transferred.'; drawJobs(); return; }
  try {
    const r = await runCli([...args, '--json'], job);
    let sum = null; try { sum = parseJson(r.out); } catch { }
    if (job.cancelled) { job.state = 'failed'; job.detail = 'Cancelled'; }
    else if (r.code !== 0 && !sum) { const e = cliError(r); job.state = 'failed'; job.detail = e.message; if (e.auth) signedOut(); }
    else {
      const verb = args[1] === 'upload' ? 'Uploaded' : 'Downloaded';
      const f = sum?.failures || [];
      job.state = f.length ? 'failed' : 'done';
      job.detail = `${verb} ${sum?.transferredItems ?? 0} item${sum?.transferredItems === 1 ? '' : 's'} (${fmtSize(sum?.transferredBytes || 0)})` + (sum?.skippedItems ? `, skipped ${sum.skippedItems}` : '') + (f.length ? `. ${f.length} failed: ${f.slice(0, 2).map(x => x.name + ' (' + x.error + ')').join('; ')}` : '');
    }
  } catch (e) { job.state = 'failed'; job.detail = e.message; }
  drawJobs(); await after?.();
}
async function download(its) {
  const paths = its.map(nodePath).filter(Boolean); if (!paths.length) return;
  const dir = expand(conf.dl);
  if (!S.preview) { try { await S.dk.fs.mkdir(dir, { recursive: true }); } catch (e) { return toast('Couldn\'t make ' + dir + ': ' + e.message); } }
  const job = addJob('Downloading ' + (its.length === 1 ? its[0].name : its.length + ' items') + ' to ' + conf.dl);
  job.folder = its.length === 1 ? dir + '/' + its[0].name : dir;
  // Never overwrite: a file or folder that's already there gets a new name.
  transfer(job, ['filesystem', 'download', ...paths, dir, '--file-conflict-strategy', 'rename', '--folder-conflict-strategy', 'rename']);
}
const RULES = { rename: 'Keep both (add a number to the new one)', 'create-new-revision': 'Save as a new version of the existing file', replace: 'Replace it (the old one goes to Trash)', skip: 'Skip it' };
function uploadRuleField() { return `<label for="urule">If a file with the same name is already here</label><select id="urule">${Object.entries(RULES).map(([k, v]) => `<option value="${k}" ${k === conf.fileRule ? 'selected' : ''}>${esc(v)}</option>`).join('')}</select><p class="small mut">Folders with the same name are merged. Files with identical content are skipped automatically.</p>`; }
function startUpload(localPaths, label, cleanup) {
  const dest = listPath(), destName = S.trail.length ? S.trail[S.trail.length - 1].name : SECTIONS[S.section];
  const job = addJob('Uploading ' + label + ' to ' + destName);
  const here = () => listPath() === dest;
  transfer(job, ['filesystem', 'upload', ...localPaths, dest, '--file-conflict-strategy', conf.fileRule, '--folder-conflict-strategy', 'merge'], async () => { await cleanup?.(); if (here()) load(); });
}
// Picked or dropped files are copied to a private staging folder first, because the page only sees their contents.
const MAX_STAGE = 1024 * 1024 * 1024;
async function uploadFiles(files) {
  files = [...files]; if (!files.length || !writable()) return;
  const big = files.filter(f => f.size > MAX_STAGE);
  if (big.length) return toast(big[0].name + ' is over 1 GB. Use "Upload from a path" for big files.');
  ask({ title: 'Upload ' + (files.length === 1 ? files[0].name : files.length + ' files'), ok: 'Upload', body: `<p>To <b>${esc(S.trail.length ? S.trail[S.trail.length - 1].name : SECTIONS[S.section])}</b>, ${fmtSize(files.reduce((a, f) => a + f.size, 0))} in all.</p>` + uploadRuleField(),
    run: async () => {
      conf.fileRule = $('urule').value; saveConf();
      if (S.preview) return startUpload([], files.length + ' files');
      const dir = S.home + '/.cache/symbiote-drive/staging/' + Date.now();
      await S.dk.fs.mkdir(dir, { recursive: true });
      const paths = [];
      for (const f of files) { const p = dir + '/' + f.name.replace(/[\/\\]/g, '_'); await S.dk.fs.writeFile(p, new Uint8Array(await f.arrayBuffer())); paths.push(p); }
      startUpload(paths, files.length === 1 ? files[0].name : files.length + ' files', () => S.dk.fs.rm(dir, { recursive: true, force: true }).catch(() => { }));
    } });
}
$('upbtn').onclick = () => $('picker').click();
$('picker').onchange = e => { uploadFiles(e.target.files); e.target.value = ''; };
$('uppath').onclick = () => ask({ title: 'Upload from a path', ok: 'Upload',
  body: `<p>Upload a file or a whole folder from this computer without copying it first. Good for big files and folders.</p><label for="upth">File or folder path</label><input id="upth" placeholder="~/Documents/Project" required>` + uploadRuleField(),
  onOpen: () => $('upth').focus(),
  run: async () => {
    const p = expand($('upth').value.trim().replace(/\/+$/, '')); if (!p.startsWith('/')) throw new Error('Give a full path, starting with / or ~/.');
    conf.fileRule = $('urule').value; saveConf();
    if (!S.preview) { const st = await S.dk.fs.stat(p).catch(() => null); if (!st) throw new Error('Nothing found at ' + p + '.'); }
    startUpload([p], p.split('/').pop() || p);
  } });
const drop = $('drop'); let dragN = 0;
drop.addEventListener('dragenter', e => { if (!writable() || !e.dataTransfer?.types?.includes('Files')) return; e.preventDefault(); dragN++; drop.classList.add('over'); $('dropmsg').hidden = false; });
drop.addEventListener('dragover', e => { if (writable() && e.dataTransfer?.types?.includes('Files')) e.preventDefault(); });
drop.addEventListener('dragleave', () => { if (--dragN <= 0) { dragN = 0; drop.classList.remove('over'); $('dropmsg').hidden = true; } });
drop.addEventListener('drop', e => { e.preventDefault(); dragN = 0; drop.classList.remove('over'); $('dropmsg').hidden = true; if (writable()) uploadFiles(e.dataTransfer.files); });

/* ---------- settings ---------- */
$('setbtn').onclick = () => ask({ title: 'Drive settings', ok: 'Save',
  body: `<label for="sdl">Save downloads to</label><input id="sdl" value="${esc(conf.dl)}">
  <label for="scli">proton-drive program</label><input id="scli" value="${esc(S.cli || conf.cli)}" placeholder="~/.local/bin/proton-drive">
  <p class="small mut">${esc(S.version || '')}</p><h3>Guardrails</h3>${GUARDS}`,
  run: async () => {
    const dl = $('sdl').value.trim(); if (!dl.startsWith('/') && !dl.startsWith('~/')) throw new Error('Downloads need a full folder path, starting with / or ~/.');
    conf.dl = dl; const c = expand($('scli').value.trim());
    if (c && c !== S.cli && !S.preview) { const v = await tryCli(c); if (!v) throw new Error('That path doesn\'t run as proton-drive.'); conf.cli = c; S.cli = c; S.version = v; }
    saveConf(); toast('Saved');
  } });

/* ---------- browser preview with sample files ---------- */
const Preview = {
  tree: {
    '/my-files': [['SymbioteOS', 'folder', 'f1'], ['Wallpapers', 'folder', 'f2'], ['Proton Mail Routing Checklist.pdf', 'file', 'a1', 184320, true], ['budget-2027.xlsx', 'file', 'a2', 52224]],
    '/my-files/f1': [['Network Phase Tracker.md', 'file', 'b1', 8800], ['SymbioteOS Master System.md', 'file', 'b2', 76800], ['backups', 'folder', 'f3']],
    '/my-files/f2': [['symbioteos-orchid-3840x2160.png', 'file', 'c1', 7235174, false, true], ['symbioteos-meet-3840x2160.png', 'file', 'c2', 6186598]],
    '/my-files/f3': [],
    '/shared-with-me': [['Studio assets', 'folder', 's1', null, false, false, 'viewer']], '/shared-with-me/Studio assets': [['logo-pack.zip', 'file', 's2', 9123456]],
    '/shared-by-me': [['symbioteos-orchid-3840x2160.png', 'file', 'c1', 7235174, false, true], ['Proton Mail Routing Checklist.pdf', 'file', 'a1', 184320, true]],
    '/devices': [], '/trash': [['old-notes.txt', 'file', 't1', 2048]],
  },
  node([name, type, uid, size, shared, link, role]) { const t = '2026-12-1' + (uid.charCodeAt(1) % 6) + 'T1' + (uid.length) + ':24:00Z'; return { uid, name: { ok: true, value: name }, type, isShared: !!(shared || link), isSharedByUrl: !!link, directRole: role || 'admin', modificationTime: t, creationTime: t, trashTime: uid === 't1' ? '2026-12-14T09:00:00Z' : undefined, activeRevision: type === 'file' ? { claimedSize: size } : undefined }; },
  async run(args) {
    await new Promise(r => setTimeout(r, 250));
    const [g, c, p] = args;
    if (g === 'filesystem' && c === 'list') { let k = p; const m = p.match(/^\/shared-with-me\/[^/]+\/(.+)$/); if (m) k = '/my-files/' + m[1]; let rows = this.tree[k] || []; if (args.includes('folder')) rows = rows.filter(r => r[1] === 'folder'); return rows.map(r => this.node(r)); }
    if (g === 'sharing' && c === 'status') return p.endsWith('c1') ? { members: [], protonInvitations: [], nonProtonInvitations: [], urlAccess: { role: 'viewer', url: 'https://drive.proton.me/urls/EXAMPLE#preview', numberOfInitializedDownloads: 3 } } : { members: [], protonInvitations: [], nonProtonInvitations: [] };
    if (g === 'filesystem' && c === 'info') { const all = Object.values(this.tree).flat(); const r = all.find(x => p.endsWith(x[2])) || all[0]; return { ...this.node(r), ownedBy: { email: 'you@proton.me' }, mediaType: r[1] === 'file' ? 'application/octet-stream' : undefined }; }
    if (g === 'sharing' && c === 'set-url') return { members: [], protonInvitations: [], nonProtonInvitations: [], urlAccess: { role: args[4] || 'viewer', url: 'https://drive.proton.me/urls/EXAMPLE#preview', numberOfInitializedDownloads: 0 } };
    throw new Error('Preview only: nothing is changed in the sample files.');
  },
};

/* ---------- boot ---------- */
(async function boot() {
  const hi = $('hicon'); hi.getContext('2d').drawImage(orchidIcon('drive', 128), 0, 0, hi.width, hi.height);
  let dk = null;
  if (EMB) dk = window.parent.__sosDk || null; else { try { dk = await claude.use('desktop'); } catch { } }
  S.dk = dk;
  if (!EMB && dk?.app) dk.app.dock.setIcon(orchidIcon('drive').toDataURL('image/png')).catch(() => { });
  if (dk?.childProcess && dk?.fs) {
    const begin = async () => { S.home = await dk.os.homedir(); S.live = true; start(); };
    let st = 'prompt'; try { st = await dk.permissions.state('full-access'); } catch { }
    if (st === 'granted') return begin();
    showSetup('<div class="card setupcard"><h2>Drive needs permission to run Proton\'s drive tool</h2><p>It runs the <code>proton-drive</code> program on this computer and saves downloads to your Downloads folder.</p>' + GUARDS + '<div class="row2"><button class="pri" id="perm">Allow access</button></div></div>');
    $('perm').onclick = async () => { let r = {}; try { r = await dk.permissions.request(['full-access']); } catch { } if (r['full-access'] === 'granted') begin(); else if (r['full-access'] === 'denied') dk.permissions.manage().then(begin, () => { }); };
    return;
  }
  // Browser preview: sample files, nothing real.
  S.preview = true; S.home = '/home/you'; S.cli = 'proton-drive (preview)';
  await showList();
  const pre = 'Preview with sample files; nothing here is real. ';
  if (EMB) return banner(pre + 'Open Symbiote Hypha as the installed app to use your Proton Drive.');
  const ist = await dk?.install?.state().catch(() => 'unavailable');
  if (ist === 'available') banner(pre + 'Install it to use your Proton Drive.', 'Install as app', async () => { let r; try { r = await dk.install.request(); } catch (e) { r = 'failed'; } banner(pre + (r === 'installed' ? 'Installing. Look for it in your apps.' : 'Install answered: ' + esc(r) + '.')); });
  else if (ist === 'installed' && dk.install.open) banner(pre + 'It\'s installed on this computer.', 'Open app', () => dk.install.open().catch(() => { }));
  else banner(pre + 'It works in the installed desktop app (or inside Symbiote Hypha\'s Apps panel).');
})();
