'use strict';
/* Toxin Notes: Drive, Feeds (RSS/Atom) and Reader (books, articles and notes, read aloud). Loaded after app.js. */

Object.assign(P, {
  drive: '<path d="M7 18a5 5 0 1 1 .9-9.9A6 6 0 0 1 19.5 10 4 4 0 0 1 18 18z"/>',
  rss: '<path d="M5 5a14 14 0 0 1 14 14M5 11a8 8 0 0 1 8 8"/><circle cx="6" cy="18" r="1.6" fill="currentColor"/>',
  book: '<path d="M4 5a2 2 0 0 1 2-2h13v16H6a2 2 0 0 0-2 2z"/><path d="M4 21V5M9 7h6"/>',
  play: '<path d="M8 5v14l11-7z" fill="currentColor"/>',
  pause: '<path d="M8 5v14M16 5v14" stroke-width="3"/>',
  prev: '<path d="M18 6 9 12l9 6zM6 6v12"/>',
  next: '<path d="m6 6 9 6-9 6zM18 6v12"/>',
  ear: '<path d="M7 10a5 5 0 1 1 10 0c0 3-3 4-3 7a3 3 0 0 1-5 1"/><path d="M10 10a2 2 0 1 1 4 0"/>',
  link: '<path d="M10 14a4 4 0 0 0 6 0l3-3a4 4 0 0 0-6-6l-1 1M14 10a4 4 0 0 0-6 0l-3 3a4 4 0 0 0 6 6l1-1"/>',
  later: '<circle cx="12" cy="12" r="8"/><path d="M12 8v4l3 2"/>',
  textsize: '<path d="M4 18 8 6l4 12M5.5 14h5M14 18l3-8 3 8M15 16h4"/>',
});
DEFAULTS.feeds = '3.Resources/Feeds.md'; if (!S.settings.feeds) S.settings.feeds = DEFAULTS.feeds;
DEFAULTS.later = '3.Resources/Watch & Read.md'; if (!S.settings.later) S.settings.later = DEFAULTS.later;
const lsGet = (k, d) => { try { return JSON.parse(localStorage.getItem(k)) ?? d; } catch { return d; } };
const lsSet = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch {} };

APPS.splice(APPS.findIndex(a => a.id === 'pinned'), 0,
  { id: 'feeds', name: 'Feeds', icon: 'rss', bg: 'linear-gradient(140deg,#ffb36b,#d0601a)', run: () => go('feeds'), badge: () => unreadCount() },
  { id: 'reader', name: 'Reader', icon: 'book', bg: 'linear-gradient(140deg,#c79a6b,#7a4a2a)', run: () => go('reader') },
  { id: 'drive', name: 'Drive', icon: 'drive', bg: 'linear-gradient(140deg,#7ad0c0,#2a8a8f)', run: () => go('drive') });
Object.assign(VIEWS, { drive: vDrive, feeds: vFeeds, article: vArticle, reader: vReader, book: vBook });

/* ---------- Drive ---------- */
function vDrive(b) {
  setBar('Drive');
  b.append(el('div', { class: 'pad' },
    el('p', { text: 'Your files stay in Proton Drive, end-to-end encrypted. On Toxin, use the Proton Drive app or the web. Nothing about your Drive is stored in Toxin Notes.' }),
    el('div', { class: 'btns' }, el('a', { class: 'btn', href: 'https://drive.proton.me/', target: '_blank', rel: 'noopener', text: 'Open Proton Drive' })),
    el('p', { class: 'hint', text: 'On the desktop, the full Drive app (browse, upload, download, trash) is in Symbiote Hypha, under Apps → Drive.' }),
    el('div', { class: 'sec', style: 'padding-left:0', text: 'Keep a link' }),
    el('p', { class: 'hint', text: 'To keep a Drive file at hand, share it from Proton Drive, copy the link, and paste it into a note. Links that start with https:// open from the note.' })));
}

/* ---------- Feeds ---------- */
const feedNote = () => cleanPath(S.settings.feeds || DEFAULTS.feeds);
const feedUrls = () => { const n = S.notes.get(feedNote()); if (!n) return []; return [...new Set([...n.body.matchAll(/https?:\/\/[^\s<>()[\]"'`]+/g)].map(m => m[0].replace(/[.,;:]+$/, '')))]; };
const fkey = u => 'f_' + keyOf(u).slice(2);
const readSet = () => new Set(lsGet('toxin.read', []));
const markRead = id => { const s = lsGet('toxin.read', []); if (!s.includes(id)) { s.push(id); lsSet('toxin.read', s.slice(-3000)); } };
const allItems = () => { const urls = new Set(feedUrls()); const out = []; for (const [u, f] of S.feeds) if (urls.has(u)) for (const it of f.items || []) out.push({ ...it, feed: f.title || u, url: u }); return out.sort((a, b) => (b.date || 0) - (a.date || 0)); };
const unreadCount = () => { const r = readSet(); return allItems().filter(i => !r.has(i.id)).length; };
function htmlText(s) {
  if (!s) return '';
  const d = new DOMParser().parseFromString(String(s), 'text/html');
  d.querySelectorAll('script,style,noscript,iframe').forEach(x => x.remove());
  d.querySelectorAll('br').forEach(x => x.replaceWith('\n'));
  d.querySelectorAll('p,div,li,h1,h2,h3,h4,h5,h6,blockquote,pre,tr,figure').forEach(x => x.append('\n\n'));
  return (d.body?.textContent || '').replace(/[ \t ]+/g, ' ').replace(/ *\n */g, '\n').replace(/\n{3,}/g, '\n\n').trim();
}
function parseFeed(xml, url) {
  const d = new DOMParser().parseFromString(xml, 'text/xml');
  if (d.querySelector('parsererror')) throw new Error('not a feed (could not read the XML)');
  const kid = (e, ...names) => { for (const n of names) { const x = [...e.children].find(c => c.localName === n); if (x) return x; } return null; };
  const txt = (e, ...n) => (kid(e, ...n)?.textContent || '').trim();
  const root = d.documentElement; const atom = root.localName === 'feed';
  const chan = atom ? root : (kid(root, 'channel') || root);
  const entries = atom ? [...root.children].filter(c => c.localName === 'entry') : [...(chan.children.length ? chan.children : root.children)].filter(c => c.localName === 'item').concat(chan === root ? [] : [...root.children].filter(c => c.localName === 'item'));
  if (!entries.length && !txt(chan, 'title')) throw new Error('not an RSS or Atom feed');
  const items = entries.slice(0, 30).map(e => {
    let link = '';
    if (atom) { const ls = [...e.children].filter(c => c.localName === 'link'); link = (ls.find(l => (l.getAttribute('rel') || 'alternate') === 'alternate') || ls[0])?.getAttribute('href') || ''; }
    else link = txt(e, 'link') || (kid(e, 'guid')?.getAttribute('isPermaLink') !== 'false' ? txt(e, 'guid') : '');
    const t = htmlText(txt(e, 'title')) || '(untitled)';
    const dateS = txt(e, 'pubDate', 'published', 'updated', 'date'); const date = Date.parse(dateS) || 0;
    const body = htmlText(txt(e, 'encoded', 'content') || txt(e, 'description', 'summary'));
    const id = txt(e, 'guid', 'id') || link || t + dateS;
    return { id: url + '#' + id.slice(0, 300), t: t.slice(0, 300), link: /^https?:\/\//.test(link) ? link : '', date, sum: body.slice(0, 240), text: body.slice(0, 6000) };
  });
  return { url, title: htmlText(txt(chan, 'title')).slice(0, 120) || url.replace(/^https?:\/\//, '').split('/')[0], items, at: Date.now() };
}
function curl(url) {
  return new Promise((res, rej) => {
    let p; try { p = S.dk.childProcess.spawn('curl', ['-sSL', '--max-time', '25', '--max-filesize', '8000000', '--proto', '=http,https', '-A', 'ToxinNotes/1.0 (feed reader)', url]); } catch (e) { return rej(e); }
    let out = '', err = ''; p.stdout.on('data', d => out += d); p.stderr.on('data', d => err += d);
    p.on('error', e => rej(new Error(/ENOENT/.test(e.message) ? 'curl is not installed' : e.message)));
    p.on('exit', c => c === 0 ? res(out) : rej(new Error(err.trim().split('\n').pop() || 'curl stopped (' + c + ')')));
  });
}
async function refreshFeeds(log = () => {}) {
  if (!S.dk?.childProcess) throw new Error('Feeds can only be fetched from the desktop app on the desktop.');
  const urls = feedUrls(); let ok = 0;
  for (const u of urls) {
    try { const f = parseFeed(await curl(u), u); S.feeds.set(u, f); await S.store.putFeed(fkey(u), f); ok++; log(`✓ ${f.title} (${f.items.length})`); }
    catch (e) { const f = { ...(S.feeds.get(u) || { url: u, title: u, items: [] }), err: e.message, at: Date.now() }; S.feeds.set(u, f); await S.store.putFeed(fkey(u), f); log(`✗ ${u}: ${e.message}`); }
  }
  return { ok, total: urls.length };
}
async function addFeed(u) {
  u = u.trim(); if (!/^https?:\/\/\S+$/.test(u)) throw new Error('Paste a feed address that starts with https://');
  const p = feedNote(); const cur = S.notes.get(p)?.body ?? `---\ntype: list\ncreated: ${ymd()}\ntags: [resources, feeds]\n---\n# Feeds\n\n`;
  if (cur.includes(u)) throw new Error('That feed is already in the list.');
  await putNote(p, cur.replace(/\s*$/, '\n') + (feedUrls().length ? '' : '\n') + `- ${u}\n`);
}
function vFeeds(b, arg = {}) {
  const urls = feedUrls(); const desk = !!S.dk?.childProcess;
  setBar('Feeds', [ib('sync', desk ? 'Refresh feeds' : 'How refresh works', async () => {
    if (!desk) return toast('Feeds are fetched on the desktop: open Toxin Notes there and tap Refresh or Sync.', 4500);
    toast('Refreshing…'); try { const r = await refreshFeeds(); toast(`Refreshed ${r.ok} of ${r.total} feeds`); } catch (e) { toast(e.message); } render();
  }), ib('notes', 'Edit feed list', () => S.notes.has(feedNote()) ? openNote(feedNote(), { edit: true }) : toast('Add a feed first'))]);
  const urlIn = el('input', { type: 'url', placeholder: 'https://example.com/feed.xml', 'aria-label': 'Feed address', enterkeyhint: 'done' });
  const add = async () => { try { await addFeed(urlIn.value); toast(desk ? 'Added. Tap Refresh to fetch it.' : 'Added. It will be fetched next time the desktop syncs.'); render(); } catch (e) { toast(e.message); } };
  urlIn.addEventListener('keydown', e => { if (e.key === 'Enter') add(); });
  const items = allItems(); const read = readSet();
  const only = arg.feed; const shown = items.filter(i => !only || i.url === only);
  if (urls.length) {
    const chips = el('nav', { class: 'crumbs' }, el('button', { text: 'All', 'aria-current': String(!only), onclick: () => go('feeds', {}, false) }), ...urls.map(u => { const f = S.feeds.get(u); return el('button', { text: (f?.title || u.replace(/^https?:\/\//, '')).slice(0, 28) + (f?.err ? ' ⚠' : ''), 'aria-current': String(only === u), onclick: () => go('feeds', { feed: u }, false) }); }));
    b.append(chips);
  }
  if (only && S.feeds.get(only)?.err) b.append(el('div', { class: 'warn', text: 'Last fetch failed: ' + S.feeds.get(only).err }));
  if (!urls.length) b.append(empty('No feeds yet', `Add a feed address below. The list lives in ${base(feedNote())}, so it syncs with the vault.`));
  else if (!shown.length) b.append(empty('Nothing fetched yet', desk ? 'Tap the refresh button at the top.' : 'Feeds are fetched by Toxin Notes on the desktop (Refresh or Sync there), then show up here.'));
  const ul = el('ul', { class: 'list' });
  for (const it of shown.slice(0, 150)) ul.append(el('li', {}, el('button', { class: 'row feed' + (read.has(it.id) ? ' read' : ''), onclick: () => go('article', it.id) }, el('i', { class: 'unread' }), el('span', { class: 't' }, el('b', { text: it.t }), el('small', { text: it.feed + (it.date ? ' · ' + ago(it.date) : '') + (it.sum ? ' · ' + it.sum : '') })))));
  if (shown.length) b.append(ul);
  const at = Math.max(0, ...[...S.feeds.values()].map(f => f.at || 0));
  b.append(el('div', { class: 'sec', text: 'Add a feed' }), el('div', { class: 'pad addev' }, urlIn, el('button', { class: 'btn', text: 'Add', onclick: add })),
    el('p', { class: 'hint', style: 'padding:0 18px', text: (at ? 'Last fetched ' + ago(at) + '. ' : '') + (desk ? 'Fetched by this computer with curl; nothing else is sent anywhere.' : 'Your phone never contacts the feeds; the desktop fetches them and they reach you through your account.') }));
}
const findItem = id => allItems().find(i => i.id === id);
function vArticle(b, id) {
  const it = findItem(id); if (!it) { setBar('Article'); return b.append(empty('Article not found', 'It may have dropped out of the feed.')); }
  markRead(id);
  setBar(it.feed, [ib('ear', 'Listen', () => go('book', { doc: articleBook(it) })), ib('later', 'Read later', async () => { await readLater(it); toast('Added to ' + base(cleanPath(S.settings.later))); }), ib('notes', 'Save as note', async () => { const p = await saveArticle(it); toast('Saved as ' + base(p)); })]);
  const art = el('article', { class: 'pad arttext' }, el('h2', { text: it.t }), el('p', { class: 'hint', text: it.feed + (it.date ? ' · ' + new Date(it.date).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' }) : '') }));
  for (const para of (it.text || it.sum || 'No text in the feed for this one.').split(/\n{2,}/)) art.append(el('p', { text: para }));
  if (/^https:\/\//.test(it.link)) art.append(el('div', { class: 'btns' }, el('a', { class: 'btn alt', href: it.link, target: '_blank', rel: 'noopener', text: 'Open the full article' })));
  b.append(art);
}
async function readLater(it) { const p = cleanPath(S.settings.later || DEFAULTS.later); const cur = S.notes.get(p)?.body ?? `# ${base(p)}\n`; const line = `- [ ] ${it.link ? `[${it.t.replace(/[[\]]/g, '')}](${it.link})` : it.t} · ${it.feed}`; if (!cur.includes(it.link || it.t)) await putNote(p, cur.replace(/\s*$/, '\n') + line + '\n'); }
async function saveArticle(it) { const topic = it.t.replace(/[\\/:*?"<>|#^[\]]/g, '').trim().split(/\s+/).slice(0, 6).join(' ') || 'Article'; const name = `${ymd()} ${hm().replace(':', '')} ${topic}`; let p = cleanPath((S.settings.newFolder ? S.settings.newFolder + '/' : '') + name); for (let i = 2; S.notes.has(p); i++) p = cleanPath(dirOf(p) + '/' + name + ' ' + i); await putNote(p, `---\ntype: capture\ncreated: ${ymd()}\ntags: [capture, article]\n---\n# ${it.t}\n\n${it.link ? 'Source: ' + it.link + '\n\n' : ''}${it.text || it.sum}\n`); return p; }
const articleBook = it => ({ id: 'art:' + it.id, title: it.t, author: it.feed, chapters: [{ title: it.t, blocks: [{ h: 1, text: it.t }, ...(it.text || it.sum || '').split(/\n{2,}/).filter(Boolean).map(t => ({ text: t.replace(/\n/g, ' ') }))] }] });
const noteBook = p => { const bk = Parse.text(splitFM(S.notes.get(p).body)[1].replace(/\[\[([^\]|]+)\|([^\]]+)\]\]/g, '$2').replace(/\[\[([^\]]+)\]\]/g, '$1'), base(p) + '.md', true); bk.id = 'note:' + p; bk.title = titleOf(p); return bk; };

/* ---------- Reader: library in IndexedDB on this device ---------- */
const IDB = (() => { let dbp; const open = () => dbp ||= new Promise((res, rej) => { const r = indexedDB.open('toxin-reader', 1); r.onupgradeneeded = () => r.result.createObjectStore('books', { keyPath: 'id' }); r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); });
  const tx = async (mode, fn) => { const d = await open(); return new Promise((res, rej) => { const t = d.transaction('books', mode); const s = t.objectStore('books'); const r = fn(s); t.oncomplete = () => res(r?.result); t.onerror = () => rej(t.error); }); };
  return { all: () => tx('readonly', s => s.getAll()), get: id => tx('readonly', s => s.get(id)), put: b => tx('readwrite', s => s.put(b)), del: id => tx('readwrite', s => s.delete(id)) }; })();
const pos = id => lsGet('toxin.pos', {})[id] || { ch: 0, bl: 0 };
const setPos = (id, p) => { const all = lsGet('toxin.pos', {}); all[id] = { ...p, at: Date.now() }; lsSet('toxin.pos', all); };
const bookPct = bk => { const p = pos(bk.id); const tot = bk.chapters.reduce((a, c) => a + c.blocks.length, 0) || 1; const done = bk.chapters.slice(0, p.ch).reduce((a, c) => a + c.blocks.length, 0) + p.bl; return Math.min(100, Math.round(done / tot * 100)); };
async function vReader(b) {
  setBar('Reader');
  const file = el('input', { type: 'file', accept: '.epub,.pdf,.txt,.md,.markdown,.html,.htm', multiple: true, hidden: true });
  file.addEventListener('change', async () => { for (const f of file.files) { try { toast('Opening ' + f.name + '…', 8000); const bk = await Parse.file(f, () => {}); bk.id = 'book:' + Date.now() + ':' + f.name; bk.added = Date.now(); bk.file = f.name; await IDB.put(bk); toast('Added ' + (bk.title || f.name)); } catch (e) { toast(e.message || String(e), 5000); } } file.value = ''; render(); });
  b.append(el('div', { class: 'pad' }, el('div', { class: 'btns', style: 'margin-top:0' }, el('button', { class: 'btn', text: 'Import a book', onclick: () => file.click() })), file, el('p', { class: 'hint', text: 'EPUB, PDF (with text), TXT, Markdown or HTML. Books stay on this device; nothing is uploaded.' })));
  let books = []; try { books = (await IDB.all()) || []; } catch { b.append(el('div', { class: 'warn', text: 'This browser won’t keep books (no storage). You can still listen to notes and articles.' })); }
  if (S.view?.view !== 'reader') return;
  const recent = [...S.notes.keys()].filter(p => !/(^|\/)[^/]*templates?\//i.test(p)).sort((a, c) => S.notes.get(c).mtime - S.notes.get(a).mtime).slice(0, 4);
  b.append(el('div', { class: 'sec', text: 'Library' }));
  if (!books.length) b.append(el('p', { class: 'hint', style: 'padding:0 18px', text: 'No books yet.' }));
  const ul = el('ul', { class: 'list' });
  books.sort((a, c) => (pos(c.id).at || c.added || 0) - (pos(a.id).at || a.added || 0)).forEach(bk => ul.append(el('li', { class: 'bookrow' }, el('button', { class: 'row', onclick: () => go('book', { id: bk.id }) }, bk.cover && /^data:image\//.test(bk.cover) ? el('img', { class: 'cover', src: bk.cover, alt: '' }) : icon('book'), el('span', { class: 't' }, el('b', { text: bk.title || bk.file }), el('small', { text: (bk.author ? bk.author + ' · ' : '') + bookPct(bk) + '% read' }))), el('button', { class: 'ib', 'aria-label': 'Remove ' + (bk.title || ''), onclick: async () => { if (el.confirming === bk.id) { await IDB.del(bk.id); toast('Removed from this device'); render(); } else { el.confirming = bk.id; toast('Tap remove again to take it off this device'); } } }, icon('trash')))));
  if (books.length) b.append(ul);
  b.append(el('div', { class: 'sec', text: 'Listen to a note' }), el('ul', { class: 'list' }, ...recent.map(p => row('ear', titleOf(p), dirOf(p) || 'Toxin', () => go('book', { doc: noteBook(p) })))));
  const unread = allItems().filter(i => !readSet().has(i.id)).slice(0, 4);
  if (unread.length) b.append(el('div', { class: 'sec', text: 'Listen to new articles' }), el('ul', { class: 'list' }, ...unread.map(it => row('rss', it.t, it.feed, () => { markRead(it.id); go('book', { doc: articleBook(it) }); }))));
}

/* ---------- Reader: reading page + voice ---------- */
const V = { on: false, engine: null, tts: null, rate: lsGet('toxin.rate', 1), q: [], i: 0, token: 0 };
const deviceVoice = () => { const vs = window.speechSynthesis?.getVoices?.() || []; const lang = (navigator.language || 'en').slice(0, 2); return vs.filter(v => v.localService !== false).find(v => v.lang?.startsWith(lang) && v.default) || vs.filter(v => v.localService !== false).find(v => v.lang?.startsWith(lang)) || null; };
async function pickEngine() {
  const pref = lsGet('toxin.voice', 'device');
  if (pref === 'device' && window.speechSynthesis && deviceVoice()) return 'device';
  if (pref === 'device' && window.speechSynthesis) { await new Promise(r => setTimeout(r, 400)); if (deviceVoice()) return 'device'; }
  if (!V.tts) { try { V.tts = await Promise.resolve(window.claude?.use?.('tts') ?? null); } catch { V.tts = null; } }
  if (pref === 'claude' && V.tts) return 'claude';
  if (V.tts && lsGet('toxin.claudeOk', false)) return 'claude';
  return V.tts ? 'ask' : null;
}
const sentences = t => (t.match(/[^.!?…]+(?:[.!?…]+["'”’)\]]*|$)\s*/g) || [t]).map(s => s.trim()).filter(Boolean);
function stopVoice() { V.on = false; V.token++; try { window.speechSynthesis?.cancel(); } catch {} try { V.tts?.stop(); } catch {} }
function speakOne(text, engine) {
  return new Promise((res, rej) => {
    if (engine === 'device') { const u = new SpeechSynthesisUtterance(text); const v = deviceVoice(); if (v) u.voice = v; u.rate = V.rate; u.onend = () => res(); u.onerror = e => (e.error === 'interrupted' || e.error === 'canceled') ? res() : rej(new Error(e.error)); speechSynthesis.speak(u); }
    else V.tts.speak(text.slice(0, 2000), { rate: Math.min(1.5, Math.max(0.7, V.rate)) }).then(res, e => rej(new Error(e?.code || 'voice stopped')));
  });
}
function vBook(b, arg) {
  const draw = bk => {
    if (!bk) { setBar('Reader'); return b.append(empty('Book not found', 'It may have been removed from this device.')); }
    stopVoice(); const p = arg.p || (arg.p = { ...pos(bk.id) }); p.ch = Math.min(p.ch, bk.chapters.length - 1); const ch = bk.chapters[p.ch];
    const size = lsGet('toxin.size', 18);
    setBar(bk.title || 'Reader', [ib('textsize', 'Text size', () => { lsSet('toxin.size', size >= 24 ? 15 : size + 3); draw(bk); })]);
    b.replaceChildren();
    if (bk.chapters.length > 1) { const sel = el('select', { class: 'chsel', 'aria-label': 'Chapter' }, ...bk.chapters.map((c, i) => el('option', { value: i, text: (c.title || 'Part ' + (i + 1)).slice(0, 80) }))); sel.value = p.ch; sel.onchange = () => { p.ch = +sel.value; p.bl = 0; save(); draw(bk); }; b.append(el('div', { class: 'pad', style: 'padding-bottom:0' }, sel)); }
    const page = el('article', { class: 'page', style: `font-size:${size}px` });
    ch.blocks.forEach((bl, i) => page.append(el(bl.h ? 'h' + Math.min(bl.h + 1, 4) : 'p', { class: 'bl' + (i === p.bl ? ' cur' : ''), 'data-i': i, text: bl.text, onclick: () => { p.bl = i; save(); mark(); if (V.on) start(); } })));
    if (p.ch < bk.chapters.length - 1) page.append(el('div', { class: 'btns' }, el('button', { class: 'btn alt', text: 'Next chapter', onclick: () => { p.ch++; p.bl = 0; save(); draw(bk); } })));
    b.append(page);
    const playBtn = el('button', { class: 'play', 'aria-label': 'Play' }, icon('play'));
    const rate = el('select', { 'aria-label': 'Speed' }, ...[0.75, 1, 1.25, 1.5, 1.75, 2].map(r => el('option', { value: r, text: r + '×' }))); rate.value = V.rate;
    rate.onchange = () => { V.rate = +rate.value; lsSet('toxin.rate', V.rate); if (V.on) start(); };
    const status = el('span', { class: 'vstat', text: bookPct(bk) + '%' });
    const bar = el('div', { class: 'player' }, el('button', { class: 'ib', 'aria-label': 'Back one paragraph', onclick: () => step(-1) }, icon('prev')), playBtn, el('button', { class: 'ib', 'aria-label': 'Forward one paragraph', onclick: () => step(1) }, icon('next')), rate, status);
    b.append(bar);
    const save = () => { if (!bk.id.startsWith('art:')) setPos(bk.id, p); status.textContent = bookPct(bk) + '%'; };
    const mark = () => { page.querySelectorAll('.bl.cur').forEach(x => x.classList.remove('cur')); const c = page.querySelector(`.bl[data-i="${p.bl}"]`); if (c) { c.classList.add('cur'); c.scrollIntoView({ block: 'center', behavior: 'smooth' }); } };
    const step = d => { const nb = p.bl + d; if (nb < 0 && p.ch > 0) { p.ch--; p.bl = bk.chapters[p.ch].blocks.length - 1; save(); return draw(bk); } if (nb >= ch.blocks.length) { if (p.ch < bk.chapters.length - 1) { p.ch++; p.bl = 0; save(); const was = V.on; draw(bk); if (was) setTimeout(() => $('.player .play')?.click(), 50); } return; } p.bl = Math.max(0, nb); save(); mark(); if (V.on) start(); };
    const setPlay = on => { playBtn.replaceChildren(icon(on ? 'pause' : 'play')); playBtn.setAttribute('aria-label', on ? 'Pause' : 'Play'); };
    async function start() {
      stopVoice(); const tok = V.token; V.on = true; setPlay(true);
      let eng = await pickEngine();
      if (eng === 'ask') { status.textContent = ''; V.on = false; setPlay(false); return askClaudeVoice(() => { lsSet('toxin.claudeOk', true); start(); }); }
      if (!eng) { V.on = false; setPlay(false); return toast('No voice is available on this device.', 4000); }
      try {
        while (V.on && tok === V.token && S.view?.view === 'book') {
          const blk = ch.blocks[p.bl]; if (!blk) break;
          for (const s of sentences(blk.text)) { if (!V.on || tok !== V.token) return; await speakOne(s, eng); }
          if (!V.on || tok !== V.token) return;
          if (p.bl < ch.blocks.length - 1) { p.bl++; save(); mark(); } else { if (p.ch < bk.chapters.length - 1) { p.ch++; p.bl = 0; save(); draw(bk); setTimeout(() => $('.player .play')?.click(), 50); } else { V.on = false; setPlay(false); toast('The end'); } return; }
        }
      } catch (e) { if (tok === V.token) { V.on = false; setPlay(false); toast('Voice stopped: ' + e.message); } }
    }
    playBtn.onclick = () => { if (V.on) { stopVoice(); setPlay(false); } else start(); };
    setTimeout(mark, 30);
  };
  if (arg.doc) draw(arg.doc); else IDB.get(arg.id).then(draw, () => draw(null));
}
function askClaudeVoice(ok) {
  const box = el('div', { class: 'ask' }, el('p', { text: 'This device has no built-in voice that Toxin Notes can use. A Claude voice can read it instead: the text goes to Claude to be spoken, a sentence at a time.' }), el('div', { class: 'btns' }, el('button', { class: 'btn', text: 'Use Claude voice', onclick: () => { box.remove(); lsSet('toxin.voice', 'claude'); ok(); } }), el('button', { class: 'btn alt', text: 'Not now', onclick: () => box.remove() })));
  $('#abody').append(box); box.scrollIntoView({ block: 'end' });
}
const _back = $('#back').onclick, _home = $('#home').onclick;
$('#back').onclick = () => { stopVoice(); _back(); };
$('#home').onclick = () => { stopVoice(); _home(); };
window.speechSynthesis?.addEventListener?.('voiceschanged', () => {});
