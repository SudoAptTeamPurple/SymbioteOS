// Symbiote Reader: import a book, read it on screen, have it read aloud with the current sentence and word lit up.
const $ = id => document.getElementById(id);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const EMB = (() => { try { return window.parent !== window && !!window.parent.document; } catch { return false; } })();
if (EMB) document.documentElement.classList.add('emb');
const CONF_KEY = 'symbiote-reader.v1';
const conf = Object.assign({ engine: 'piper', piperVoice: '', sysVoice: '', rate: 1, fs: 20, rt: 'paper' }, (() => { try { return JSON.parse(localStorage.getItem(CONF_KEY)) || {}; } catch { return {}; } })());
const saveConf = () => { try { localStorage.setItem(CONF_KEY, JSON.stringify(conf)); } catch { } };
const S = { dk: null, home: '', book: null, ch: 0, i: 0, playing: false, run: 0, sents: [], piperOk: false, piperVoices: [], sleepAt: 0, sleepCh: false, userScroll: 0, busy: false };

function toast(m, ms = 3200) { const t = $('toast'); t.textContent = m; t.hidden = false; clearTimeout(toast.t); toast.t = setTimeout(() => t.hidden = true, ms); }
function banner(m, btn, fn) { $('banner').hidden = !m; $('bmsg').textContent = m || ''; $('bbtn').hidden = !btn; if (btn) { $('bbtn').textContent = btn; $('bbtn').onclick = fn; } }

/* ---------- library storage (IndexedDB, this computer only) ---------- */
const DB = {
  db: null,
  open() { return this.db ||= new Promise((res, rej) => { const r = indexedDB.open('symbiote-reader', 1); r.onupgradeneeded = () => { r.result.createObjectStore('meta', { keyPath: 'id' }); r.result.createObjectStore('books', { keyPath: 'id' }); }; r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); }); },
  async tx(store, mode, fn) { const db = await this.open(); return new Promise((res, rej) => { const t = db.transaction(store, mode), s = t.objectStore(store); const r = fn(s); t.oncomplete = () => res(r?.result); t.onerror = () => rej(t.error); }); },
  all: () => DB.tx('meta', 'readonly', s => s.getAll()),
  get: id => DB.tx('books', 'readonly', s => s.get(id)),
  meta: id => DB.tx('meta', 'readonly', s => s.get(id)),
  putMeta: m => DB.tx('meta', 'readwrite', s => s.put(m)),
  async add(book) {
    const db = await this.open();
    return new Promise((res, rej) => { const t = db.transaction(['meta', 'books'], 'readwrite'); t.objectStore('books').put({ id: book.id, chapters: book.chapters }); t.objectStore('meta').put(metaOf(book)); t.oncomplete = res; t.onerror = () => rej(t.error); });
  },
  async remove(id) { const db = await this.open(); return new Promise((res, rej) => { const t = db.transaction(['meta', 'books'], 'readwrite'); t.objectStore('books').delete(id); t.objectStore('meta').delete(id); t.oncomplete = res; t.onerror = () => rej(t.error); }); },
};
const metaOf = b => ({ id: b.id, title: b.title, author: b.author, cover: b.cover, format: b.format, added: b.added, last: b.last || 0, pos: b.pos || { ch: 0, i: 0 }, pct: b.pct || 0, lens: b.chapters.map(c => c.blocks.length), titles: b.chapters.map(c => c.title) });

/* ---------- sentences ---------- */
const SEG = typeof Intl !== 'undefined' && Intl.Segmenter ? new Intl.Segmenter(undefined, { granularity: 'sentence' }) : null;
function splitSentences(t) {
  let parts = SEG ? [...SEG.segment(t)].map(s => s.segment) : t.match(/[^.!?…]+[.!?…]+["'”’)\]]*\s*|[^.!?…]+$/g) || [t];
  const out = [];
  for (let p of parts) {
    if (out.length && p.trim().length < 4) { out[out.length - 1] += p; continue; }
    while (p.length > 320) { const cut = Math.max(p.lastIndexOf(', ', 260), p.lastIndexOf('; ', 260), p.lastIndexOf(' ', 300)); if (cut < 60) break; out.push(p.slice(0, cut + 1)); p = p.slice(cut + 1); }
    out.push(p);
  }
  return out.filter(s => s.trim());
}
const chCache = new Map();
function chapterSents(ch) { // [{ text, b }] for chapter ch of the open book
  const k = S.book.id + ':' + ch; if (chCache.has(k)) return chCache.get(k);
  const out = []; (S.book.chapters[ch]?.blocks || []).forEach((bl, b) => splitSentences(bl.text).forEach(t => out.push({ text: t, b })));
  if (chCache.size > 6) chCache.delete(chCache.keys().next().value);
  chCache.set(k, out); return out;
}
const sentenceText = (ch, i) => chapterSents(ch)[i]?.text?.trim();
function nextSentences(ch, i, n) {
  const out = []; let c = ch, j = i + 1;
  while (out.length < n && c < S.book.chapters.length) { const L = chapterSents(c).length; if (j < L) out.push([c, j++]); else { c++; j = 0; } }
  return out;
}

/* ---------- library view ---------- */
async function showLib() {
  pause(); S.book = null; document.body.classList.remove('reading'); $('reader').hidden = true; $('lib').hidden = false;
  const list = (await DB.all()).sort((a, b) => (b.last || b.added) - (a.last || a.added));
  const f = $('filter').value.trim().toLowerCase();
  const shown = list.filter(b => !f || (b.title + ' ' + b.author).toLowerCase().includes(f));
  $('books').innerHTML = shown.length ? shown.map(b => `<div class="book" data-id="${esc(b.id)}">
    <button class="open" aria-label="${esc((b.pct ? 'Continue ' : 'Start ') + b.title)}"><div class="cover">${b.cover && /^data:image\//.test(b.cover) ? `<img alt="" src="${esc(b.cover)}">` : ''}<span class="fmt">${esc(b.format)}</span>${b.cover ? '' : `<b>${esc(b.title)}</b><small>${esc(b.author)}</small>`}</div>
    <span class="t">${esc(b.title)}</span>${b.author ? `<span class="a">${esc(b.author)}</span>` : ''}</button>
    <div class="bar" title="${Math.round(b.pct * 100)}% read"><i style="width:${(b.pct * 100).toFixed(1)}%"></i></div>
    <button class="rm ghost">Remove</button></div>`).join('') : `<div class="empty">${list.length ? 'No books match the filter.' : 'No books yet. Import an EPUB, PDF or text file to start listening.'}</div>`;
}
$('books').onclick = e => {
  const card = e.target.closest('.book'); if (!card) return;
  if (e.target.closest('.open')) return openBook(card.dataset.id);
  const rm = e.target.closest('.rm'); if (!rm) return;
  if (!rm.classList.contains('arm')) { rm.classList.add('arm'); rm.textContent = 'Press again to remove from library'; setTimeout(() => { rm.classList.remove('arm'); rm.textContent = 'Remove'; }, 4000); return; }
  DB.remove(card.dataset.id).then(() => { toast('Removed from your library. The original file is untouched.'); showLib(); });
};
$('filter').oninput = () => showLib();

async function importFiles(files) {
  for (const f of files) {
    toast('Opening ' + f.name + '…', 60000);
    try {
      const b = await Parse.file(f, p => toast('Reading ' + f.name + ': ' + Math.round(p * 100) + '%', 60000));
      b.id = 'b' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6); b.added = Date.now();
      await DB.add(b);
      const words = b.chapters.reduce((n, c) => n + c.blocks.reduce((m, x) => m + x.text.split(/\s+/).length, 0), 0);
      const mins = Math.max(1, Math.round(words / 155)); toast(`Added "${b.title}": ${b.chapters.length} chapter${b.chapters.length === 1 ? '' : 's'}, about ${mins < 60 ? mins + ' minute' + (mins === 1 ? '' : 's') : Math.round(mins / 6) / 10 + ' hours'} of listening.`, 5000);
    } catch (e) { console.error(e); toast(e.message || String(e), 8000); }
  }
  showLib();
}
$('imp').onclick = () => $('file').click();
$('drop').onclick = () => $('file').click();
$('drop').onkeydown = e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); $('file').click(); } };
$('file').onchange = () => { const fl = [...$('file').files]; $('file').value = ''; importFiles(fl); };
for (const ev of ['dragenter', 'dragover']) document.addEventListener(ev, e => { if (S.book) return; e.preventDefault(); $('drop').classList.add('over'); });
for (const ev of ['dragleave', 'drop']) document.addEventListener(ev, e => { if (ev === 'dragleave' && e.relatedTarget) return; $('drop').classList.remove('over'); });
document.addEventListener('drop', e => { if (S.book) return; e.preventDefault(); const fl = [...(e.dataTransfer?.files || [])]; if (fl.length) importFiles(fl); });

/* ---------- reading view ---------- */
async function openBook(id) {
  const [m, body] = await Promise.all([DB.meta(id), DB.get(id)]);
  if (!m || !body) { toast('That book could not be opened.'); return showLib(); }
  S.book = { ...m, chapters: body.chapters }; S.ch = Math.min(m.pos?.ch || 0, body.chapters.length - 1); S.i = m.pos?.i || 0;
  document.body.classList.add('reading'); $('lib').hidden = true; $('reader').hidden = false;
  $('rbook').textContent = $('nbook').textContent = m.title;
  $('ncover').style.backgroundImage = m.cover && /^data:image\//.test(m.cover) ? `url("${m.cover}")` : '';
  $('tocl').innerHTML = body.chapters.map((c, i) => `<li><button data-ch="${i}">${esc(c.title)}</button></li>`).join('');
  renderChapter(S.ch); setCur(S.ch, Math.min(S.i, S.sents.length - 1), true);
  S.book.last = Date.now(); savePos(true);
  if ('mediaSession' in navigator) navigator.mediaSession.metadata = new MediaMetadata({ title: m.title, artist: m.author || '', artwork: m.cover ? [{ src: m.cover }] : [] });
}
function renderChapter(ch) {
  S.ch = ch; const c = S.book.chapters[ch], sents = chapterSents(ch);
  const byBlock = []; sents.forEach((s, i) => (byBlock[s.b] ||= []).push(i));
  let html = `<p class="chtitle">${esc(S.book.title)} · ${ch + 1} of ${S.book.chapters.length}</p>`;
  c.blocks.forEach((bl, b) => { const tag = bl.h ? 'h' + Math.min(6, Math.max(1, bl.h)) : 'p'; html += `<${tag}>${(byBlock[b] || []).map(i => `<span class="s" data-i="${i}">${esc(sents[i].text)}</span>`).join('')}</${tag}>`; });
  $('page').innerHTML = html;
  S.sents = sents.map((s, i) => ({ text: s.text, el: $('page').querySelector(`.s[data-i="${i}"]`) }));
  S.onEl = null;
  $('rch').textContent = $('nch').textContent = c.title;
  $('seek').max = Math.max(0, S.sents.length - 1);
  $('tocl').querySelectorAll('button').forEach(b => b.setAttribute('aria-current', +b.dataset.ch === ch));
  $('chprev').disabled = $('chprev2').disabled = ch === 0; $('chnext').disabled = $('chnext2').disabled = ch >= S.book.chapters.length - 1;
  $('scroller').scrollTop = 0;
}
function setCur(ch, i, jump) {
  if (ch !== S.ch) renderChapter(ch);
  i = Math.max(0, Math.min(i, S.sents.length - 1)); S.i = i;
  if (S.onEl) { S.onEl.classList.remove('on'); S.onEl.textContent = S.onText; }
  const s = S.sents[i]; if (!s) return;
  S.onEl = s.el; S.onText = s.text; S.onWord = null;
  s.el.classList.add('on');
  s.el.innerHTML = s.text.split(/(\s+)/).map(p => /^\s*$/.test(p) ? p : `<span class="w">${esc(p)}</span>`).join('');
  S.words = [...s.el.querySelectorAll('.w')];
  $('seek').value = i; posLabel();
  if (Date.now() - S.userScroll > 5000 || jump) { const r = s.el.getBoundingClientRect(), sr = $('scroller').getBoundingClientRect(); if (jump || r.top < sr.top + 40 || r.bottom > sr.bottom - 60) s.el.scrollIntoView({ block: 'center', behavior: jump || matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' }); }
  savePos();
}
function markWord(w) { if (!w || !S.words) return; const el = S.words[w.i]; if (el === S.onWord) return; S.onWord?.classList.remove('on'); el?.classList.add('on'); S.onWord = el; }
function pct() { const lens = S.book.lens || S.book.chapters.map(c => c.blocks.length), tot = lens.reduce((a, b) => a + b, 0) || 1; const before = lens.slice(0, S.ch).reduce((a, b) => a + b, 0); return Math.min(1, (before + (S.sents[S.i] ? chapterSents(S.ch)[S.i].b : 0)) / tot); }
function posLabel() {
  const left = S.sents.slice(S.i).reduce((n, s) => n + s.text.split(/\s+/).length, 0) / (155 * conf.rate);
  $('tpos').textContent = `${S.i + 1} / ${S.sents.length}`;
  $('tpct').textContent = `${Math.round(pct() * 100)}% · ${left < 1 ? '<1' : Math.round(left)} min left`;
}
let saveT = 0;
function savePos(now) {
  clearTimeout(saveT);
  const f = () => { if (!S.book) return; const { chapters, ...m } = S.book; m.pos = { ch: S.ch, i: S.i }; m.pct = pct(); m.last = Date.now(); DB.putMeta(m).catch(() => { }); };
  now ? f() : saveT = setTimeout(f, 800);
}

/* ---------- playing ---------- */
async function play(from) {
  if (!S.book) return;
  const eng = Speaker.engine();
  if (eng === 'system' && !SysVoice.list().length) { openVoices(S.dk?.fs ? 'Choose a voice first: install Piper below, then download a voice (one-time download, then it works offline).' : 'No voice was found in this browser. Natural Piper voices work in the installed Symbiote Hypha app.'); return; }
  const run = ++S.run; S.playing = true; playUi();
  let ch = S.ch, i = from ?? S.i;
  while (S.run === run) {
    const L = chapterSents(ch).length;
    if (i >= L) {
      if (ch + 1 >= S.book.chapters.length) { pause(); toast('That\'s the end of the book.'); return; }
      ch++; i = 0;
      if (S.sleepCh) { setCur(ch, 0, true); pause(); setSleep(''); toast('Sleep timer: stopped at the end of the chapter.'); return; }
      setCur(ch, 0, true); continue;
    }
    setCur(ch, i);
    const t = S.sents[i].text.trim();
    if (!/[\p{L}\p{N}]/u.test(t)) { i++; continue; }
    $('play').classList.toggle('busy', Speaker.engine() === 'piper' && !Speaker.cache.has(Speaker.key(ch, i)));
    try { await Speaker.speak(ch, i, t, w => { $('play').classList.remove('busy'); markWord(w); }); }
    catch (e) { if (S.run !== run || e.message === 'cancelled') return; pause(); showVoiceError(e); return; }
    $('play').classList.remove('busy');
    if (S.run !== run) return;
    if (S.sleepAt && Date.now() >= S.sleepAt) { pause(); setSleep(''); toast('Sleep timer: reading stopped.'); setCur(ch, i + 1); return; }
    i++;
  }
}
function pause() { S.run++; S.playing = false; Speaker.cancel(); $('play')?.classList.remove('busy'); playUi(); }
function playUi() { $('iplay').hidden = S.playing; $('ipause').hidden = !S.playing; $('play').setAttribute('aria-label', S.playing ? 'Pause' : 'Play'); if ('mediaSession' in navigator) navigator.mediaSession.playbackState = S.playing ? 'playing' : 'paused'; }
function goto(ch, i) { const was = S.playing; pause(); Speaker.flush(); setCur(ch, i, true); if (was) play(S.i); }
function showVoiceError(e) {
  const m = e?.message || String(e);
  if (/not installed|ENOENT/i.test(m)) openVoices('The natural voice isn\'t installed yet. Install it below, or pick a system voice.');
  else openVoices('The voice stopped: ' + m);
}
const toggle = () => S.playing ? pause() : play();
$('play').onclick = toggle;
$('sback').onclick = () => S.i > 0 ? goto(S.ch, S.i - 1) : S.ch > 0 && goto(S.ch - 1, chapterSents(S.ch - 1).length - 1);
$('snext').onclick = () => S.i < S.sents.length - 1 ? goto(S.ch, S.i + 1) : S.ch < S.book.chapters.length - 1 && goto(S.ch + 1, 0);
$('chprev').onclick = $('chprev2').onclick = () => S.i > 2 ? goto(S.ch, 0) : S.ch > 0 && goto(S.ch - 1, 0);
$('chnext').onclick = $('chnext2').onclick = () => S.ch < S.book.chapters.length - 1 && goto(S.ch + 1, 0);
$('seek').oninput = () => { const was = S.playing; pause(); setCur(S.ch, +$('seek').value, true); S.resume = was; };
$('seek').onchange = () => { if (S.resume) play(S.i); S.resume = false; };
$('page').onclick = e => { const s = e.target.closest('.s'); if (!s || getSelection().toString()) return; goto(S.ch, +s.dataset.i); if (!S.playing) play(S.i); };
$('tocl').onclick = e => { const b = e.target.closest('button[data-ch]'); if (!b) return; goto(+b.dataset.ch, 0); if (matchMedia('(max-width:760px)').matches) toggleToc(false); };
$('back').onclick = () => showLib();
const toggleToc = v => { $('toc').hidden = !(v ?? $('toc').hidden); $('tocbtn').setAttribute('aria-expanded', !$('toc').hidden); };
$('tocbtn').onclick = () => toggleToc();
$('scroller').addEventListener('wheel', () => S.userScroll = Date.now(), { passive: true });
$('scroller').addEventListener('touchmove', () => S.userScroll = Date.now(), { passive: true });
const applyLook = () => { $('page').style.setProperty('--fs', conf.fs + 'px'); $('scroller').dataset.rt = conf.rt; $('theme').textContent = { paper: 'Paper', sepia: 'Sepia', night: 'Night' }[conf.rt]; };
$('fminus').onclick = () => { conf.fs = Math.max(14, conf.fs - 2); saveConf(); applyLook(); };
$('fplus').onclick = () => { conf.fs = Math.min(34, conf.fs + 2); saveConf(); applyLook(); };
$('theme').onclick = () => { conf.rt = { paper: 'sepia', sepia: 'night', night: 'paper' }[conf.rt] || 'paper'; saveConf(); applyLook(); };
const RATES = [0.75, 0.9, 1, 1.1, 1.25, 1.5, 1.75, 2, 2.5];
$('rate').innerHTML = RATES.map(r => `<option value="${r}">${r}×</option>`).join('');
$('rate').value = conf.rate;
$('rate').onchange = () => { conf.rate = +$('rate').value; saveConf(); Speaker.setRate(conf.rate); posLabel(); if (S.playing && Speaker.engine() === 'system') play(S.i); };
function setSleep(v) {
  $('sleep').value = v; S.sleepCh = v === 'ch'; S.sleepAt = v && v !== 'ch' ? Date.now() + v * 60000 : 0;
}
$('sleep').onchange = () => { setSleep($('sleep').value); if ($('sleep').value) toast($('sleep').value === 'ch' ? 'Reading will stop at the end of this chapter.' : 'Reading will stop in ' + $('sleep').selectedOptions[0].text + '.'); };
setInterval(() => { if (S.sleepAt && S.playing && Date.now() >= S.sleepAt + 20000) { pause(); setSleep(''); toast('Sleep timer: reading stopped.'); } }, 5000);
document.addEventListener('keydown', e => {
  if (!S.book || $('vdlg').open || /INPUT|SELECT|TEXTAREA/.test(e.target.tagName)) return;
  if (e.key === ' ' || e.key === 'k') { e.preventDefault(); toggle(); }
  else if (e.key === 'ArrowLeft' || e.key === 'j') { e.preventDefault(); (e.shiftKey ? $('chprev') : $('sback')).click(); }
  else if (e.key === 'ArrowRight' || e.key === 'l') { e.preventDefault(); (e.shiftKey ? $('chnext') : $('snext')).click(); }
});
if ('mediaSession' in navigator) {
  const ms = navigator.mediaSession, h = (a, f) => { try { ms.setActionHandler(a, f); } catch { } };
  h('play', () => play()); h('pause', pause); h('previoustrack', () => $('chprev').click()); h('nexttrack', () => $('chnext').click()); h('seekbackward', () => $('sback').click()); h('seekforward', () => $('snext').click());
}

/* ---------- voice settings ---------- */
function voiceLabel() {
  if (Speaker.engine() === 'piper') { const v = PIPER_VOICES.find(x => x.id === conf.piperVoice); return (v?.label || conf.piperVoice) + ' · natural'; }
  const v = SysVoice.list().find(x => x.voiceURI === conf.sysVoice) || SysVoice.list()[0];
  return v ? v.name.replace(/\s*\(.*\)$/, '') + ' · system' : 'No voice yet';
}
function voiceUi() { $('vname').textContent = voiceLabel(); $('vstat').textContent = 'Voice: ' + voiceLabel(); }
async function refreshPiper() {
  if (!S.dk?.fs) { S.piperOk = false; S.piperVoices = []; return; }
  S.piperOk = await Piper.installed().catch(() => false);
  S.piperVoices = S.piperOk ? await Piper.voices() : [];
  for (const id of [...S.piperVoices]) if (!await Piper.compatible(id)) S.piperVoices.splice(S.piperVoices.indexOf(id), 1);
  if (conf.piperVoice && !S.piperVoices.includes(conf.piperVoice)) conf.piperVoice = '';
  if (!conf.piperVoice && S.piperVoices.length) conf.piperVoice = S.piperVoices[0];
  if (!S.piperVoices.length) S.piperOk = false;
}
async function openVoices(msg) {
  $('vmsg').hidden = !msg; $('vmsg').textContent = msg || '';
  if (!$('vdlg').open) $('vdlg').showModal();
  await drawVoices();
}
async function drawVoices() {
  const ps = $('pstate'), pl = $('plist');
  if (!S.dk?.fs) {
    ps.innerHTML = `<p class="mut">${EMB || S.dk ? 'Natural voices need access to this computer.' : 'Natural voices work in the installed Symbiote Hypha app (Apps, then Reader). This preview can only use system voices.'}</p>${S.dk?.permissions ? '<button class="pri" id="perm">Allow access</button>' : ''}`;
    pl.innerHTML = '';
    $('perm') && ($('perm').onclick = async () => { let r = {}; try { r = await S.dk.permissions.request(['full-access']); } catch { } if (r['full-access'] === 'granted') { S.dk = S.dk._full || S.dk; banner(''); await desktopReady(); drawVoices(); } else if (r['full-access'] === 'denied') S.dk.permissions.manage().catch(() => { }); });
  } else {
    const eng = await Piper.installed().catch(() => false), have = eng ? await Piper.voices() : [];
    for (const id of have) await Piper.compatible(id);
    ps.innerHTML = eng ? `<p class="mut small">Piper is installed. Download a voice, then press <b>Use</b>.</p>` : `<p>Piper reads with natural, human-sounding voices and runs fully on this computer. Install the engine once (about 25 MB), then add one or more voices (about 60 MB each).</p><button class="pri" id="pinst">Install Piper</button>`;
    const extra = have.filter(id => !PIPER_VOICES.some(v => v.id === id)).map(id => ({ id, label: id, note: Piper.spk.has(id) ? 'Added by you · pick a speaking style' : 'Added by you', mb: 0 }));
    pl.innerHTML = eng ? [...PIPER_VOICES, ...extra].map(v => {
      const got = have.includes(v.id), cur = got && conf.engine === 'piper' && conf.piperVoice === v.id;
      if (got && Piper.bad.get(v.id)) return `<div class="vrow"><div class="vn"><b>${esc(v.label)}</b><span>Made for a newer version of Piper, so it can't play here. Pick another voice.</span></div><button class="ghost" data-rm="${esc(v.id)}">Remove</button></div>`;
      const sm = got && Piper.spk.get(v.id), spSel = sm ? `<select data-spk="${esc(v.id)}" aria-label="Speaking style" style="width:auto;min-height:38px;padding:4px 8px">${Object.entries(sm).map(([n, k]) => `<option value="${esc(k)}"${String(conf.speakers?.[v.id] ?? Object.values(sm)[0]) === String(k) ? ' selected' : ''}>${esc(n)}</option>`).join('')}</select>` : '';
      return `<div class="vrow${cur ? ' cur' : ''}"><div class="vn"><b>${esc(v.label)}${cur ? ' · in use' : ''}</b><span>${esc(v.note)}${got ? '' : ' · ' + v.mb + ' MB download'}</span></div>${spSel}${got ? `${cur ? '' : `<button class="pri" data-use="${esc(v.id)}">Use</button>`}<button class="ghost" data-rm="${esc(v.id)}">Remove</button>` : `<button data-get="${esc(v.id)}">Download</button>`}</div>`;
    }).join('') : '';
    const found = await Piper.found().catch(() => []);
    if (found.length) pl.innerHTML += `<h3>Found in your Downloads folder</h3>` + found.map(f => `<div class="vrow"><div class="vn"><b>${esc(f.id)}</b><span>${eng ? 'A Piper voice you downloaded. Add copies it into Reader' + (f.json ? '.' : ' and fetches its small settings file.') : 'Install Piper first, then add this voice.'}</span></div>${eng ? `<button class="pri" data-add="${esc(f.id)}">Add</button>` : ''}</div>`).join('');
    S.found = found;
    $('pinst') && ($('pinst').onclick = () => withProgress('Installing Piper', p => Piper.installEngine(p)).then(async ok => { if (ok) { toast('Piper is installed. Now download a voice.'); await drawVoices(); } }));
  }
  const sv = SysVoice.list();
  $('slist').innerHTML = sv.length ? `<div class="vrow${conf.engine === 'system' || !S.piperOk ? ' cur' : ''}"><div class="vn"><select id="ssel" aria-label="System voice">${sv.map(v => `<option value="${esc(v.voiceURI)}">${esc(v.name)} (${esc(v.lang)})</option>`).join('')}</select></div>${conf.engine === 'system' || !S.piperOk ? '' : '<button class="pri" id="suse">Use</button>'}</div>` : '<p class="mut small">No local system voices were found here (on Linux they come from speech-dispatcher with espeak-ng). Use a natural voice above.</p>';
  if ($('ssel')) { $('ssel').value = conf.sysVoice || sv[0].voiceURI; $('ssel').onchange = () => { conf.sysVoice = $('ssel').value; conf.engine = 'system'; saveConf(); voiceChanged(); }; }
  $('suse') && ($('suse').onclick = () => { conf.engine = 'system'; conf.sysVoice = $('ssel').value; saveConf(); voiceChanged(); });
  $('pdir').textContent = Piper.dir ? Piper.dir.replace(S.home, '~') : '~/.local/share/symbiote-reader';
  voiceUi();
}
$('plist').onchange = e => { const sel = e.target.closest('select[data-spk]'); if (!sel) return; (conf.speakers ||= {})[sel.dataset.spk] = +sel.value; saveConf(); if (conf.piperVoice === sel.dataset.spk) voiceChanged(); };
$('plist').onclick = async e => {
  const b = e.target.closest('button'); if (!b) return;
  if (b.dataset.use) { conf.engine = 'piper'; conf.piperVoice = b.dataset.use; saveConf(); await refreshPiper(); voiceChanged(); }
  else if (b.dataset.get) { const id = b.dataset.get; if (await withProgress('Downloading ' + (PIPER_VOICES.find(v => v.id === id)?.label || id), p => Piper.installVoice(id, p))) { conf.engine = 'piper'; conf.piperVoice = id; saveConf(); await refreshPiper(); voiceChanged(); toast('Voice ready.'); } }
  else if (b.dataset.add) { const f = S.found?.find(x => x.id === b.dataset.add); if (f && await withProgress('Adding ' + f.id, p => Piper.adoptVoice(f, p))) { Piper.bad.delete(f.id); if (!await Piper.compatible(f.id)) { await refreshPiper(); voiceChanged(); $('vmsg').hidden = false; $('vmsg').textContent = f.id + ' was made for a newer version of Piper and can\'t play here. Pick another voice.'; return; } conf.engine = 'piper'; conf.piperVoice = f.id; saveConf(); await refreshPiper(); voiceChanged(); toast('Voice added and in use. The file in Downloads is untouched.'); } }
  else if (b.dataset.rm) { if (!b.classList.contains('arm')) { b.classList.add('arm', 'pri'); b.textContent = 'Press again'; setTimeout(() => { b.classList.remove('arm', 'pri'); b.textContent = 'Remove'; }, 4000); return; } await Piper.removeVoice(b.dataset.rm).catch(e => toast('Could not move the voice to the Trash: ' + e.message)); if (conf.piperVoice === b.dataset.rm) Piper.stop(); await refreshPiper(); voiceChanged(); }
};
async function withProgress(label, fn) {
  $('pprog').hidden = false; $('pbar').style.width = '0%'; $('ptxt').textContent = label + '…';
  document.querySelectorAll('#vdlg button').forEach(b => b.disabled = b.id !== 'vclose');
  try { await fn(p => { $('pbar').style.width = Math.min(100, p) + '%'; $('ptxt').textContent = `${label}… ${Math.round(p)}%`; }); $('pprog').hidden = true; return true; }
  catch (e) { $('ptxt').textContent = label + ' failed: ' + e.message; return false; }
  finally { document.querySelectorAll('#vdlg button').forEach(b => b.disabled = false); }
}
function voiceChanged() { $('vmsg').hidden = true; const was = S.playing; pause(); Speaker.flush(); if (Speaker.engine() !== 'piper') Piper.stop(); voiceUi(); drawVoices(); if (was) play(S.i); }
$('vbtn').onclick = $('vbtn2').onclick = () => openVoices();
$('vclose').onclick = () => $('vdlg').close();
$('vdlg').addEventListener('close', () => { if (S.testing) { Speaker.cancel(); S.testing = false; } });
$('vtest').onclick = async () => {
  if (S.playing) pause();
  const t = $('sample').value.trim(); if (!t) return;
  if (Speaker.engine() === 'system' && !SysVoice.list().length) { $('vmsg').hidden = false; $('vmsg').textContent = 'There is no voice to try yet. Install Piper and download a voice.'; return; }
  $('vtest').disabled = true; $('vtest').textContent = 'Speaking…'; S.testing = true;
  try { await Speaker.speak(-1, Date.now(), t, () => { }); } catch (e) { if (e.message !== 'cancelled') { $('vmsg').hidden = false; $('vmsg').textContent = 'The voice failed: ' + e.message; } }
  S.testing = false; $('vtest').disabled = false; $('vtest').textContent = 'Try voice';
};

/* ---------- sample book for the first visit ---------- */
const SAMPLE = `# Welcome to Reader

Reader turns your books into something you can listen to. Import an EPUB, a PDF, or a plain text file, then press play.

As the voice reads, the sentence it is on lights up and the current word is marked, so you can follow along with your eyes or look away and just listen.

Click any sentence to start reading from there. The arrow keys move back and forward one sentence at a time, and the space bar plays and pauses.

# Voices

Natural voices come from Piper, a speech engine that runs entirely on your computer. Nothing you read is sent anywhere.

Open Voice settings to install Piper once, then download the voices you like. You can also use any voice your system already has.

# Listening well

Change the speed from three quarters to two and a half times normal. Set a sleep timer to stop after a while, or at the end of a chapter.

Your place is saved as you go. Close the book, come back tomorrow, and Reader picks up where you left off.`;

/* ---------- start ---------- */
async function desktopReady() {
  const dk = S.dk; if (!dk?.fs) return;
  try { S.home = await dk.os.homedir(); Piper.init(dk, S.home); await refreshPiper(); Piper.cleanTmp(); } catch (e) { console.warn(e); }
  if (!S.piperOk && conf.engine === 'piper' && SysVoice.list().length) conf.engine = 'system';
  voiceUi();
}
(async function boot() {
  const hi = $('hicon'); hi.getContext('2d').drawImage(orchidIcon('reader', 128), 0, 0, hi.width, hi.height);
  applyLook(); voiceUi();
  if (!(await DB.all()).length && !conf.seeded) { const b = Parse.text(SAMPLE, 'Welcome to Reader.md', true); b.id = 'welcome'; b.added = Date.now(); b.author = 'Symbiote Reader'; await DB.add(b); conf.seeded = true; saveConf(); }
  showLib();
  SysVoice.ready().then(() => { if (!S.piperOk && conf.engine === 'piper' && SysVoice.list().length && !S.dk?.fs) conf.engine = 'system'; voiceUi(); });
  let dk = null;
  if (EMB) { for (let i = 0; i < 30 && !window.parent.__sosDk; i++) await new Promise(r => setTimeout(r, 100)); dk = window.parent.__sosDk || null; }
  else { try { dk = await window.claude?.use?.('desktop'); } catch { } }
  S.dk = dk;
  if (!EMB && dk?.app) dk.app.dock.setIcon(orchidIcon('reader').toDataURL('image/png')).catch(() => { });
  if (dk?.fs && dk?.permissions) {
    let st = 'prompt'; try { st = await dk.permissions.state('full-access'); } catch { }
    if (st === 'granted') return desktopReady();
    S.dk = { permissions: dk.permissions, _full: dk };
    banner('Reader can read your books with system voices now. Allow access to add natural Piper voices.', 'Allow access', async () => { let r = {}; try { r = await dk.permissions.request(['full-access']); } catch { } if (r['full-access'] === 'granted') { S.dk = dk; banner(''); desktopReady(); } else if (r['full-access'] === 'denied') dk.permissions.manage().catch(() => { }); });
    return;
  }
  if (!dk?.fs && !EMB) banner('Preview: books and voices work in this browser with its own voices. Natural Piper voices need Symbiote Hypha as the installed app (Apps, then Reader).');
})();
window.addEventListener('pagehide', () => { Speaker.cancel(); Piper.stop(); });
