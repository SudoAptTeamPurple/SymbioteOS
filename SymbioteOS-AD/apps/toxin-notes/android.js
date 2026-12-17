'use strict';
/* Toxin Notes inside the Android app: vault folder through the system picker, auto sync with it,
   feeds fetched by the phone, the phone's own voice, and the home-screen launcher (phone apps). */
(() => {
  const A = window.ToxinAndroid; if (!A) return;
  document.documentElement.classList.add('android');
  const ROOT = '/vault';
  try { localStorage.setItem('toxin.vault', ROOT); } catch {}
  const rel = p => { p = String(p).replace(/\/+$/, ''); if (p === ROOT) return ''; if (!p.startsWith(ROOT + '/')) throw Object.assign(new Error('ENOENT: ' + p), { code: 'ENOENT' }); return p.slice(ROOT.length + 1); };
  const J = s => { try { return JSON.parse(s); } catch { return null; } };
  const fs = {
    async exists(p) { if (!A.vaultName()) return false; try { return J(A.stat(rel(p))) !== null; } catch { return false; } },
    async stat(p) { const s = J(A.stat(rel(p))); if (!s) throw new Error('ENOENT: ' + p); return { isDirectory: s.dir, isFile: !s.dir, mtimeMs: s.mtime, size: s.size }; },
    async readdir(p) { const l = J(A.list(rel(p))); if (!l) throw new Error('ENOENT: ' + p); return l.map(e => ({ name: e.name, isDirectory: e.dir, isFile: !e.dir, mtimeMs: e.mtime })); },
    async readFile(p) { const t = A.read(rel(p)); if (t === null || t === undefined) throw new Error('ENOENT: ' + p); return t; },
    async writeFile(p, t) { const r = A.write(rel(p), String(t)); if (r && !r.startsWith('saved as')) throw new Error(r); },
    async mkdir(p) { const r = rel(p); if (r) { const e = A.mkdirs(r); if (e) throw new Error(e); } },
    async rename(a, b) { const e = A.rename(rel(a), rel(b)); if (e) throw new Error(e); },
    async readBytes(p) { const b = A.readB64 ? A.readB64(rel(p)) : null; if (b === null || b === undefined) throw new Error('ENOENT: ' + p); return Uint8Array.from(atob(b), c => c.charCodeAt(0)); },
  };
  S.dk = { fs, childProcess: { android: true } };

  /* feeds: fetched by the phone itself */
  const waiting = new Map(); let seq = 0;
  window.__toxinHttp = (id, text) => { const w = waiting.get(id); if (!w) return; waiting.delete(id); if (String(text).startsWith('!')) w.rej(new Error(String(text).slice(1))); else w.res(text); };
  curl = url => new Promise((res, rej) => { const id = 'h' + (++seq); waiting.set(id, { res, rej }); A.httpGetAsync(url, id); });

  /* voice: Android text-to-speech */
  const spoke = new Map();
  window.__toxinSpoke = (id, err) => { const w = spoke.get(id); if (!w) return; spoke.delete(id); err ? w.rej(new Error(err)) : w.res(); };
  const _pick = pickEngine, _speak = speakOne, _stop = stopVoice;
  pickEngine = async () => A.ttsReady() ? 'android' : _pick();
  speakOne = (text, eng) => eng !== 'android' ? _speak(text, eng) : new Promise((res, rej) => { const id = 's' + (++seq); spoke.set(id, { res, rej }); A.speak(text.slice(0, 3900), V.rate, id); });
  stopVoice = () => { try { A.stopSpeaking(); } catch {} for (const w of spoke.values()) w.res(); spoke.clear(); _stop(); };

  /* auto sync with the vault folder */
  let syncing = false, again = false, timer = null, lastLog = [];
  async function autoSync(why) {
    if (!A.vaultName() || !S.ready) return;
    if (syncing) { again = true; return; }
    syncing = true; lastLog = [];
    try { A.forget(); const c = await syncVault(m => lastLog.push(m)); S.lastSync = { at: Date.now(), c, why }; if (c.toApp || c.moved || c.conflicts) refresh(); if (c.conflicts) toast(`${c.conflicts} note${c.conflicts > 1 ? 's' : ''} changed in two places. Both versions are kept.`, 4500); }
    catch (e) { S.lastSync = { at: Date.now(), err: e.message }; }
    syncing = false; if (again) { again = false; autoSync('again'); }
  }
  const _put = putNote;
  putNote = async (...a) => { const r = await _put(...a); clearTimeout(timer); timer = setTimeout(() => autoSync('edit'), 4000); return r; };
  window.__toxinResume = () => { packCheck(); autoSync('resume'); if (!S.view) renderLauncher(); };
  window.__toxinPause = () => { saveEditor?.(); clearTimeout(timer); autoSync('pause'); };
  window.__toxinVault = name => { if (name) { toast('Vault: ' + name); localStorage.removeItem('toxin.sync'); autoSync('picked'); } else toast('No folder chosen'); render?.(); };
  setInterval(() => autoSync('timer'), 5 * 60 * 1000);

  /* Sync screen for the phone */
  vSync = function (b) {
    setBar('Sync');
    const name = A.vaultName();
    const log = el('div', { class: 'log', text: lastLog.join('\n') });
    b.append(el('div', { class: 'pad' },
      el('p', { text: name ? 'Toxin Notes reads and writes your vault folder directly, and syncs on open, after edits and every few minutes. Syncthing keeps that folder matched with the desktop.' : 'Pick your Mobile vault folder (the one Syncthing keeps in sync with the desktop). Toxin Notes then works on those notes directly.' }),
      el('dl', { class: 'kv' }, el('dt', { text: 'Vault folder' }), el('dd', { text: name || 'not chosen' }), el('dt', { text: 'Last sync' }), el('dd', { text: S.lastSync ? ago(S.lastSync.at) + (S.lastSync.err ? ' (failed: ' + S.lastSync.err + ')' : '') : 'not yet' }), el('dt', { text: 'Notes' }), el('dd', { text: S.notes.size })),
      el('div', { class: 'btns' }, el('button', { class: name ? 'btn alt' : 'btn', text: name ? 'Choose another folder' : 'Choose vault folder', onclick: () => A.pickVault() }), name ? el('button', { class: 'btn', text: 'Sync now', onclick: async () => { await autoSync('button'); toast('Synced'); render(); } }) : null),
      el('p', { class: 'hint', text: 'Nothing in the vault is ever deleted. If a note changed both here and on the desktop, the folder keeps its text and this phone’s text is saved beside it as a “Toxin conflict” note.' }), log));
  };

  /* launcher: phone apps */
  const favs = () => lsGet('toxin.favApps', []);
  let appList = null; const iconCache = new Map();
  // Toxin OS icon pack: when me.toxin.icons is installed, app icons come from it and the launcher tiles take the orchid plate look
  let packOn = null;
  const packCheck = () => { const on = !!(A.iconPack && A.iconPack()); document.documentElement.classList.toggle('orchid-pack', on); if (packOn !== null && on !== packOn) { iconCache.clear(); if (S.view === 'apps' && typeof render === 'function') render(); } packOn = on; };
  packCheck();
  const loadApps = () => appList ||= (J(A.apps()) || []).sort((a, b) => a.label.localeCompare(b.label));
  const iconImg = a => { const img = el('img', { class: 'aicon', alt: '' }); const k = a.pkg + '/' + a.cls; if (iconCache.has(k)) img.src = iconCache.get(k); else setTimeout(() => { const d = A.icon(a.pkg, a.cls); if (d) { iconCache.set(k, d); img.src = d; } }, 0); return img; };
  function vApps(b) {
    setBar('Apps', [ib('settings', 'Home screen settings', () => A.homeSettings())]);
    const list = loadApps(); const f = new Set(favs());
    const q = el('input', { type: 'search', placeholder: 'Search apps', 'aria-label': 'Search apps' });
    const grid = el('div', { class: 'agrid' });
    const draw = () => { const s = q.value.trim().toLowerCase(); grid.replaceChildren(...list.filter(a => !s || a.label.toLowerCase().includes(s)).map(a => { let t; const btn = el('button', { class: 'papp', 'aria-label': a.label }, iconImg(a), el('span', { text: a.label }), f.has(a.pkg + '/' + a.cls) ? el('i', { class: 'fav', text: '★' }) : null);
      btn.addEventListener('click', () => { if (btn.dataset.long) { delete btn.dataset.long; return; } A.launch(a.pkg, a.cls); });
      btn.addEventListener('contextmenu', e => e.preventDefault());
      btn.addEventListener('pointerdown', () => { t = setTimeout(() => { btn.dataset.long = '1'; const k = a.pkg + '/' + a.cls; const all = favs(); const i = all.indexOf(k); if (i >= 0) all.splice(i, 1); else all.push(k); lsSet('toxin.favApps', all); f.has(k) ? f.delete(k) : f.add(k); toast(i >= 0 ? a.label + ' removed from home' : a.label + ' added to home'); draw(); }, 550); });
      ['pointerup', 'pointerleave', 'pointercancel'].forEach(ev => btn.addEventListener(ev, () => clearTimeout(t)));
      return btn; })); };
    q.addEventListener('input', draw); draw();
    b.append(el('div', { class: 'pad addev' }, q), grid, el('p', { class: 'hint', style: 'padding:4px 18px', text: 'Tap to open. Press and hold to add an app to (or remove it from) your home screen.' }));
  }
  VIEWS.apps = vApps;
  if (!(A.single && A.single())) APPS.push({ id: 'apps', name: 'Apps', icon: 'launcher', bg: 'linear-gradient(140deg,#8a7590,#3a2a48)', run: () => go('apps') });
  P.launcher = '<rect x="4" y="4" width="6.5" height="6.5" rx="2"/><rect x="13.5" y="4" width="6.5" height="6.5" rx="2"/><rect x="4" y="13.5" width="6.5" height="6.5" rx="2"/><rect x="13.5" y="13.5" width="6.5" height="6.5" rx="2"/>';
  if (!(A.single && A.single())) DOCK.splice(0, DOCK.length, 'notes', 'today', 'capture', 'apps');
  const _rl = renderLauncher;
  renderLauncher = function () {
    _rl();
    let box = $('#wapps');
    if (!box) { box = el('div', { class: 'wcard', id: 'wapps' }, el('h2', { text: 'Your apps' }), el('div', { class: 'favrow' })); $('.widgets').prepend(box); }
    const list = loadApps(); const fs2 = favs().map(k => list.find(a => a.pkg + '/' + a.cls === k)).filter(Boolean);
    box.hidden = !fs2.length;
    box.querySelector('.favrow').replaceChildren(...fs2.map(a => el('button', { class: 'papp', 'aria-label': a.label, onclick: () => A.launch(a.pkg, a.cls) }, iconImg(a), el('span', { text: a.label }))));
  };

  /* settings: home screen */
  const _vs = vSettings;
  vSettings = function (b) { _vs(b); if (A.single && A.single()) return; b.firstChild.append(el('div', { class: 'btns' }, el('button', { class: 'btn alt', text: A.isHome() ? 'Toxin is your home screen ✓' : 'Make Toxin my home screen', onclick: () => A.homeSettings() })));
    if (A.hasWallpapers && A.hasWallpapers()) {
      const setW = (w, msg) => { const e = A.setWallpaper(w); toast(e ? 'Could not set the wallpaper: ' + e : msg, 4000); };
      b.firstChild.append(el('div', { class: 'sec', text: 'Wallpaper' }), el('p', { class: 'hint', text: 'Orchid wallpapers for Toxin OS. On Android 12 and later, the system colours follow the wallpaper, so the whole phone turns orchid.' }),
        el('div', { class: 'btns' }, el('button', { class: 'btn', text: 'Set home and lock screen', onclick: () => setW('both', 'Wallpapers set') }), el('button', { class: 'btn alt', text: 'Home only', onclick: () => setW('home', 'Home wallpaper set') }), el('button', { class: 'btn alt', text: 'Lock only', onclick: () => setW('lock', 'Lock screen wallpaper set') })));
    }
  };

  /* back button, app icons opening a view, toasts from Java */
  window.__toxinBack = () => { if (!$('#appview').hidden) { $('#back').click(); return 'yes'; } if (!$('#lresults').hidden) { $('#lsearch').value = ''; $('#lresults').hidden = true; return 'yes'; } return 'no'; };
  window.__toxinToast = m => toast(m);
  // a document opened or shared from another app (Docs & Sheets APK)
  window.__toxinPending = () => { const j = A.pendingFile ? A.pendingFile() : ''; if (!j) return; const o = J(j); if (o && window.__toxinOpenBytes) __toxinOpenBytes(o.name, o.b64); };
  const OPEN = { home: () => showLauncher(), notes: () => go('folder', ''), folder: () => go('folder', ''), today: () => openToday(), calendar: () => go('calendar', ymd()), docs: () => go('docs', 'library') };
  window.__toxinOpen = v => { stopVoice(); if (!v) return; const f = OPEN[v] || (VIEWS[v] ? () => { S.hist = []; S.view = null; go(v); } : null); if (!f) return; if (S.ready) { S.hist = []; f(); } else { const w = setInterval(() => { if (S.ready) { clearInterval(w); f(); } }, 100); } };
  const start = (location.hash || '').slice(1) || A.startView();
  /* one-app mode: each app is its own APK; no home screen, Back at the top leaves the app */
  const single = !!(A.single && A.single());
  if (single) {
    document.documentElement.classList.add('single');
    const openStart = () => { S.hist = []; S.view = null; (OPEN[start] || (() => go(start)))(); };
    showLauncher = () => openStart();
    window.__toxinBack = () => { if (!$('#lresults').hidden) { $('#lresults').hidden = true; return 'yes'; } if (S.hist.length) { $('#back').click(); return 'yes'; } return 'no'; };
    const _r = render;
    render = function () { _r(); const root = !S.hist.length; $('#back').hidden = root; if (root && !['sync', 'settings'].includes(S.view?.view)) $('#aactions').append(ib('sync', 'Vault folder and sync', () => go('sync')), ib('settings', 'Settings', () => go('settings'))); };
  } else {
    // In the launcher, an app whose own APK is installed opens in that app.
    const PKG = { notes: 'notes', calendar: 'calendar', tasks: 'tasks', journal: 'journal', capture: 'capture', docs: 'docs', storydeck: 'storydeck', feeds: 'feeds', reader: 'reader', maps: 'maps', mail: 'mail' };
    for (const a of APPS) if (PKG[a.id]) { const run = a.run; a.run = () => { if (!A.openToxinApp || !A.openToxinApp('me.toxin.' + PKG[a.id])) run(); }; }
  }
  window.addEventListener('DOMContentLoaded', () => {
    const w = setInterval(() => { if (!S.ready) return; clearInterval(w); if (start) __toxinOpen(start); __toxinPending(); if (!A.vaultName()) toast('Open Sync to choose your vault folder', 4000); autoSync('start'); }, 100);
  });
})();
