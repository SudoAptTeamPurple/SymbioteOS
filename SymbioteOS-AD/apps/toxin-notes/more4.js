'use strict';
/* Toxin Notes: the Docs & Sheets library. It follows the ideas of Fossify Documents (GPL-3.0,
   github.com/FossifyOrg/Documents): one list of every document, with search, type filters, sorting,
   favourites and recents, plus readers for PDF, Word (.docx), CSV, plain text and HTML.
   Written from scratch for this web app; no Fossify code is copied. Loaded after more3.js. */

Object.assign(P, {
  star: '<path d="m12 3.5 2.6 5.3 5.9.9-4.3 4.1 1 5.8-5.2-2.7-5.2 2.7 1-5.8-4.3-4.1 5.9-.9z"/>',
  starf: '<path fill="currentColor" d="m12 3.5 2.6 5.3 5.9.9-4.3 4.1 1 5.8-5.2-2.7-5.2 2.7 1-5.8-4.3-4.1 5.9-.9z"/>',
  pdf: '<path d="M6 3h8l5 5v13H6z"/><path d="M13.5 3v5.5H19"/><path d="M9 17v-4h1.3a1.2 1.2 0 0 1 0 2.4H9M14 13h-1.5v4M12.5 15H14"/>',
  word: '<path d="M6 3h8l5 5v13H6z"/><path d="M13.5 3v5.5H19"/><path d="m8.5 12 1.3 5 1.7-4 1.7 4 1.3-5"/>',
  csv: '<rect x="4" y="4" width="16" height="16" rx="2.5"/><path d="M4 9.5h16M4 14.5h16M9.5 4v16M14.5 4v16"/>',
  txt: '<path d="M6 3h8l5 5v13H6z"/><path d="M13.5 3v5.5H19M9 12.5h7M9 15.5h7M9 18.5h4"/>',
  html: '<path d="M6 3h8l5 5v13H6z"/><path d="M13.5 3v5.5H19"/><path d="m10 12.5-2 2.5 2 2.5M14 12.5l2 2.5-2 2.5"/>',
  upload: '<path d="M12 15V4M7.5 8.5 12 4l4.5 4.5"/><path d="M4 15v3a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-3"/>',
  minus: '<path d="M5 12h14"/>',
});

const DOCT = {
  pdf: { name: 'PDF', ic: 'pdf' }, docx: { name: 'Word', ic: 'word' }, md: { name: 'Markdown', ic: 'file' }, sheet: { name: 'Sheet', ic: 'sheet' },
  txt: { name: 'Text', ic: 'txt' }, csv: { name: 'CSV', ic: 'csv' }, html: { name: 'HTML', ic: 'html' },
};
const FILE_EXT = { pdf: 'pdf', docx: 'docx', txt: 'txt', text: 'txt', csv: 'csv', tsv: 'csv', html: 'html', htm: 'html' };
const extOf = p => ((String(p).match(/\.([^./]+)$/) || [])[1] || '').toLowerCase();
const lsJ = (k, d) => { try { const v = JSON.parse(localStorage.getItem(k)); return v ?? d; } catch { return d; } };
const lsS = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch {} };
const LIB = { files: null, scanning: false, opened: new Map(), q: '', type: 'all', sort: lsJ('toxin.docsort', 'recent') };
const sizeStr = n => !n ? '' : n < 1024 ? n + ' B' : n < 1048576 ? (n / 1024).toFixed(0) + ' KB' : (n / 1048576).toFixed(1) + ' MB';

/* every document: Markdown docs and sheets from the notes, other files from the vault folder */
function libItems() {
  const out = [];
  const dF = (S.settings.docs || DEFAULTS.docs) + '/', sF = (S.settings.sheets || DEFAULTS.sheets) + '/';
  for (const [p, n] of S.notes) {
    const sheet = p.startsWith(sF); if (!sheet && !p.startsWith(dF)) continue;
    out.push({ k: 'n:' + p, name: titleOf(p), path: p, type: sheet ? 'sheet' : 'md', mtime: n.mtime, size: n.body.length });
  }
  for (const f of LIB.files || []) out.push({ k: 'v:' + f.rel, name: base(f.rel).replace(/\.[^.]+$/, ''), path: f.rel, type: FILE_EXT[extOf(f.rel)], mtime: f.mtime, size: f.size });
  return out;
}
async function libScan() {
  const fs = S.dk?.fs; if (!fs || LIB.scanning) return; LIB.scanning = true;
  const root = localVault().replace(/\/+$/, ''); const files = [];
  const walk = async (rel, depth) => {
    if (depth > 8 || files.length > 3000) return;
    let ents; try { ents = await fs.readdir(root + (rel ? '/' + rel : '')); } catch { return; }
    for (const e of ents) {
      if (e.name.startsWith('.')) continue; const p = rel ? rel + '/' + e.name : e.name;
      if (e.isDirectory) await walk(p, depth + 1);
      else if (FILE_EXT[extOf(e.name)]) { let mt = e.mtimeMs, sz = e.size; if (mt == null || sz == null) { try { const st = await fs.stat(root + '/' + p); mt = st.mtimeMs ?? +new Date(st.mtime); sz = st.size; } catch {} } files.push({ rel: p, mtime: mt || 0, size: sz || 0 }); }
    }
  };
  try { if (await fs.exists(root)) await walk('', 0); } finally { LIB.files = files; LIB.scanning = false; }
}
async function readBytes(key) {
  if (key.startsWith('f:')) return LIB.opened.get(key)?.bytes;
  const fs = S.dk?.fs; if (!fs) throw new Error('This file is in the vault folder, which this copy of the app can’t reach.');
  const p = localVault().replace(/\/+$/, '') + '/' + key.slice(2);
  if (fs.readBytes) return fs.readBytes(p);
  let r = await fs.readFile(p);
  if (r instanceof ArrayBuffer) return new Uint8Array(r);
  if (ArrayBuffer.isView(r)) return new Uint8Array(r.buffer, r.byteOffset, r.byteLength);
  r = await fs.readFile(p, 'base64'); return Uint8Array.from(atob(String(r)), c => c.charCodeAt(0));
}
async function writeText(key, text) {
  const fs = S.dk?.fs; if (!key.startsWith('v:') || !fs) throw new Error('Only files in the vault folder can be saved.');
  await fs.writeFile(localVault().replace(/\/+$/, '') + '/' + key.slice(2), text, 'utf8');
  const f = (LIB.files || []).find(x => 'v:' + x.rel === key); if (f) { f.mtime = Date.now(); f.size = text.length; }
}
const favs = () => new Set(lsJ('toxin.docfav', []));
function toggleFav(k) { const s = favs(); s.has(k) ? s.delete(k) : s.add(k); lsS('toxin.docfav', [...s]); }
function noteRecent(it) { if (it.k.startsWith('f:')) return; const r = lsJ('toxin.docrecent', []).filter(x => x.k !== it.k); r.unshift({ k: it.k, t: Date.now() }); lsS('toxin.docrecent', r.slice(0, 30)); }
function openDoc(it) {
  noteRecent(it);
  if (it.type === 'sheet') return go('sheet', it.path);
  if (it.type === 'md') return openNote(it.path);
  go('docview', it.k);
}
function pickLocalFile() {
  const inp = el('input', { type: 'file', accept: '.pdf,.docx,.txt,.csv,.tsv,.html,.htm,.md,text/*,application/pdf', style: 'display:none' });
  inp.onchange = async () => { const f = inp.files[0]; inp.remove(); if (f) openBytes(f.name, new Uint8Array(await f.arrayBuffer())); };
  document.body.append(inp); inp.click();
}
/* a file that didn't come from the vault: a picked file, or one shared to the Android app */
function openBytes(name, bytes) {
  const k = 'f:' + Date.now(); LIB.opened.set(k, { name, bytes });
  if (/\.(md|markdown)$/i.test(name)) LIB.opened.get(k).md = true;
  go('docview', k);
}

/* ---------- library ---------- */
const _vDocs = vDocs;
function vLibrary(b, tab) {
  if (tab === 'docs' || tab === 'sheets') {
    _vDocs(b, tab);
    b.querySelector('nav.crumbs')?.prepend(el('button', { text: 'Library', 'aria-current': 'false', onclick: () => go('docs', 'library', false) }));
    return;
  }
  setBar('Docs & Sheets', [ib('upload', 'Open a file from this device', pickLocalFile), ib('sync', 'Look for new files', () => { LIB.files = null; render(); })]);
  b.append(el('nav', { class: 'crumbs' }, el('button', { text: 'Library', 'aria-current': 'true' }), el('button', { text: 'Docs', 'aria-current': 'false', onclick: () => go('docs', 'docs', false) }), el('button', { text: 'Sheets', 'aria-current': 'false', onclick: () => go('docs', 'sheets', false) })));
  if (LIB.files === null && S.dk?.fs) { libScan().then(() => { if (S.view?.view === 'docs' && (!S.view.arg || S.view.arg === 'library')) render(); }); }
  const q = el('input', { class: 'lsearch dsearch', type: 'search', placeholder: 'Search documents', value: LIB.q, 'aria-label': 'Search documents' });
  const types = ['all', 'pdf', 'docx', 'md', 'sheet', 'txt', 'csv', 'html'];
  const chips = el('div', { class: 'chips', role: 'group', 'aria-label': 'Type' }, ...types.map(t => el('button', { class: 'chip', 'aria-pressed': String(LIB.type === t), text: t === 'all' ? 'All' : DOCT[t].name, onclick: () => { LIB.type = t; draw(); chips.querySelectorAll('.chip').forEach((c, i) => c.setAttribute('aria-pressed', String(types[i] === t))); } })));
  const sort = el('select', { class: 'dsort', 'aria-label': 'Sort by' }, ...[['recent', 'Last changed'], ['name', 'Name'], ['size', 'Size'], ['type', 'Type']].map(([v, l]) => el('option', { value: v, text: l, ...(LIB.sort === v ? { selected: true } : {}) })));
  sort.onchange = () => { LIB.sort = sort.value; lsS('toxin.docsort', LIB.sort); draw(); };
  q.oninput = () => { LIB.q = q.value; draw(); };
  const list = el('div');
  b.append(el('div', { class: 'pad dtools' }, q, el('div', { class: 'drow' }, chips, sort)), list);
  b.append(el('button', { class: 'fab', 'aria-label': 'New doc', onclick: () => go('docs', 'docs') }, icon('plus')));
  function draw() {
    const all = libItems(); const F = favs(); const byK = new Map(all.map(x => [x.k, x]));
    const qq = LIB.q.trim().toLowerCase();
    const match = it => (LIB.type === 'all' || it.type === LIB.type) && (!qq || (it.name + ' ' + it.path).toLowerCase().includes(qq));
    const cmp = { recent: (a, c) => c.mtime - a.mtime, name: (a, c) => a.name.localeCompare(c.name, undefined, { numeric: true }), size: (a, c) => c.size - a.size, type: (a, c) => a.type.localeCompare(c.type) || a.name.localeCompare(c.name) }[LIB.sort];
    const ul = items => el('ul', { class: 'list' }, ...items.map(it => docRow(it, F.has(it.k))));
    const out = [];
    if (!qq) {
      const fv = [...F].map(k => byK.get(k)).filter(Boolean).filter(match);
      if (fv.length) out.push(el('div', { class: 'sec', text: 'Favourites' }), ul(fv));
      const rc = lsJ('toxin.docrecent', []).map(r => byK.get(r.k)).filter(Boolean).filter(it => match(it) && !F.has(it.k)).slice(0, 5);
      if (rc.length) out.push(el('div', { class: 'sec', text: 'Recently opened' }), ul(rc));
    }
    const items = all.filter(match).sort(cmp);
    out.push(el('div', { class: 'sec', text: (qq || LIB.type !== 'all' ? 'Found' : 'All documents') + ' · ' + items.length + (LIB.scanning || (LIB.files === null && S.dk?.fs) ? ' · looking in the vault…' : '') }));
    if (items.length) out.push(ul(items));
    else out.push(empty(qq || LIB.type !== 'all' ? 'Nothing matches' : 'No documents yet', S.dk?.fs ? 'PDF, Word, text, CSV and HTML files anywhere in the vault show up here, with your docs and sheets.' : 'Docs and sheets show up here. Use the upload button to open a PDF, Word, text, CSV or HTML file from this device.'));
    list.replaceChildren(...out);
    function docRow(it, fav) {
      const t = DOCT[it.type] || DOCT.txt;
      return el('li', { class: 'drowi' }, el('button', { class: 'row', onclick: () => openDoc(it) }, icon(t.ic), el('span', { class: 't' }, el('b', { text: it.name }), el('small', { text: [t.name, it.mtime ? ago(it.mtime) : '', sizeStr(it.size), dirOf(it.path)].filter(Boolean).join(' · ') }))),
        el('button', { class: 'ib dstar', 'aria-label': fav ? 'Remove from favourites' : 'Add to favourites', 'aria-pressed': String(fav), onclick: () => { toggleFav(it.k); draw(); } }, icon(fav ? 'starf' : 'star')));
    }
  }
  draw();
}

/* ---------- viewers ---------- */
function vDocView(b, key) {
  const vf = key.startsWith('v:') ? (LIB.files || []).find(x => 'v:' + x.rel === key) : null;
  const opened = LIB.opened.get(key);
  const name = opened ? opened.name : key.slice(2).split('/').pop();
  const ext = extOf(name), type = opened?.md ? 'md' : FILE_EXT[ext];
  let fs = lsJ('toxin.docfont', 17);
  const body = el('div', { class: 'docbody', style: `--docfs:${fs}px` });
  const zoom = d => { fs = Math.max(12, Math.min(28, fs + d)); lsS('toxin.docfont', fs); body.style.setProperty('--docfs', fs + 'px'); body.dispatchEvent(new Event('zoom')); };
  const acts = [ib('minus', 'Smaller', () => zoom(-1)), ib('plus', 'Bigger', () => zoom(1))];
  if (key.startsWith('v:')) acts.push(ib(favs().has(key) ? 'starf' : 'star', 'Favourite', e => { toggleFav(key); e.currentTarget.replaceChildren(icon(favs().has(key) ? 'starf' : 'star')); }));
  setBar(name.replace(/\.[^.]+$/, ''), acts);
  const info = el('p', { class: 'hint', style: 'padding:8px 16px', text: 'Opening…' });
  b.append(info, body);
  (async () => {
    const bytes = await readBytes(key); if (!bytes) throw new Error('This file is no longer open. Pick it again.');
    info.remove();
    const text = () => new TextDecoder().decode(bytes);
    if (type === 'pdf') return viewPdf(body, bytes);
    if (type === 'docx') return viewDocx(body, bytes);
    if (type === 'csv') return viewCsv(body, text(), key, name);
    if (type === 'html') return viewHtml(body, text());
    if (type === 'md') { const d = el('div', { class: 'md docmd' }); renderMd(d, text()); return body.append(d); }
    return viewText(body, text(), key);
  })().catch(e => { info.textContent = 'Could not open this file: ' + (e.message || e); });
  if (vf) noteRecent({ k: key });
}

/* PDF: pages drawn when they scroll into view (bundled pdf.js) */
let pdfLib = null;
async function viewPdf(box, bytes) {
  if (!pdfLib) { const baseUrl = new URL('.', location.href).href; pdfLib = await import(baseUrl + 'pdf.min.js'); pdfLib.GlobalWorkerOptions.workerSrc = baseUrl + 'pdf.worker.min.js'; }
  const doc = await pdfLib.getDocument({ data: bytes.slice(), isEvalSupported: false }).promise;
  box.classList.add('pdfbox'); let scale = 1;
  const pages = [];
  const io = new IntersectionObserver(es => { for (const e of es) if (e.isIntersecting) draw(pages[+e.target.dataset.i]); }, { root: null, rootMargin: '600px 0px' });
  for (let i = 1; i <= doc.numPages; i++) {
    const pg = await doc.getPage(i); const vp = pg.getViewport({ scale: 1 });
    const c = el('canvas', { class: 'pdfpage', 'data-i': String(i - 1), 'aria-label': 'Page ' + i, role: 'img', style: `aspect-ratio:${vp.width}/${vp.height}` });
    pages.push({ pg, vp, c, done: 0 }); box.append(c); io.observe(c);
  }
  box.prepend(el('p', { class: 'hint', style: 'padding:0 4px 8px', text: doc.numPages + (doc.numPages === 1 ? ' page' : ' pages') + ' · use the size buttons to zoom' }));
  async function draw(p) {
    if (p.done === scale) return; p.done = scale;
    const w = p.c.clientWidth || box.clientWidth; const k = (w * (window.devicePixelRatio || 1)) / p.vp.width;
    const vp = p.pg.getViewport({ scale: k }); p.c.width = Math.floor(vp.width); p.c.height = Math.floor(vp.height);
    await p.pg.render({ canvasContext: p.c.getContext('2d'), viewport: vp }).promise.catch(() => {});
  }
  box.addEventListener('zoom', () => { const fs = parseFloat(box.style.getPropertyValue('--docfs')) || 17; scale = Math.max(1, fs / 17); box.style.setProperty('--pdfw', (scale * 100).toFixed(0) + '%'); for (const p of pages) p.done = 0; for (const p of pages) { const r = p.c.getBoundingClientRect(); if (r.bottom > -600 && r.top < innerHeight + 600) draw(p); } });
  box.dispatchEvent(new Event('zoom'));
}

/* Word: a clean reading view built from word/document.xml (headings, lists, bold/italic, links, tables, pictures) */
async function viewDocx(box, bytes) {
  const z = await Parse.unzip(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength));
  const dec = new TextDecoder(); const txt = async k => { const x = await z.get(k); return x ? dec.decode(x) : null; };
  const docXml = await txt('word/document.xml'); if (!docXml) throw new Error('This is not a Word document (word/document.xml is missing).');
  const X = s => new DOMParser().parseFromString(s, 'application/xml');
  const rels = new Map(); const relXml = await txt('word/_rels/document.xml.rels');
  if (relXml) for (const r of X(relXml).getElementsByTagName('Relationship')) rels.set(r.getAttribute('Id'), { t: r.getAttribute('Target'), ext: r.getAttribute('TargetMode') === 'External' });
  const styles = new Map(); const stXml = await txt('word/styles.xml');
  if (stXml) for (const s of X(stXml).getElementsByTagName('w:style')) { const nm = s.getElementsByTagName('w:name')[0]?.getAttribute('w:val') || ''; styles.set(s.getAttribute('w:styleId'), nm.toLowerCase()); }
  const W = 'http://schemas.openxmlformats.org/wordprocessingml/2006/main';
  const kids = (n, tag) => [...n.childNodes].filter(c => c.nodeType === 1 && (!tag || c.localName === tag));
  const kid = (n, tag) => kids(n, tag)[0];
  const on = (rPr, tag) => { const x = rPr && kid(rPr, tag); if (!x) return false; const v = x.getAttributeNS(W, 'val') ?? x.getAttribute('w:val'); return v === null || !['0', 'false', 'none'].includes(v); };
  const media = async target => { const p = 'word/' + target.replace(/^\/?word\//, '').replace(/^\.\//, ''); const d = await z.get(p); if (!d) return null; const mime = /\.png$/i.test(p) ? 'image/png' : /\.gif$/i.test(p) ? 'image/gif' : /\.svg$/i.test(p) ? 'image/svg+xml' : 'image/jpeg'; return URL.createObjectURL(new Blob([d], { type: mime })); };
  const safeUrl = u => /^(https?:|mailto:)/i.test(u) ? u : null;
  async function runs(p, into) {
    for (const c of kids(p)) {
      if (c.localName === 'r') {
        const rPr = kid(c, 'rPr'); let node = into;
        const wrap = tag => { const e = el(tag); node.append(e); node = e; };
        if (on(rPr, 'b')) wrap('strong'); if (on(rPr, 'i')) wrap('em'); if (on(rPr, 'u')) wrap('u'); if (on(rPr, 'strike')) wrap('s');
        const va = rPr && kid(rPr, 'vertAlign')?.getAttribute('w:val'); if (va === 'superscript') wrap('sup'); else if (va === 'subscript') wrap('sub');
        for (const t of kids(c)) {
          if (t.localName === 't') node.append(t.textContent);
          else if (t.localName === 'tab') node.append('\t');
          else if (t.localName === 'br' || t.localName === 'cr') node.append(el('br'));
          else if (t.localName === 'drawing' || t.localName === 'pict') {
            const blip = t.getElementsByTagName('a:blip')[0] || t.getElementsByTagName('v:imagedata')[0];
            const id = blip && (blip.getAttribute('r:embed') || blip.getAttribute('r:id')); const r = id && rels.get(id);
            if (r && !r.ext) { const src = await media(r.t); if (src) node.append(el('img', { src, alt: t.getElementsByTagName('wp:docPr')[0]?.getAttribute('descr') || '', class: 'docimg' })); }
          }
        }
      } else if (c.localName === 'hyperlink') {
        const r = rels.get(c.getAttribute('r:id')); const href = r && r.ext ? safeUrl(r.t) : null;
        const a = href ? el('a', { href, target: '_blank', rel: 'noopener' }) : el('span'); into.append(a); await runs(c, a);
      } else if (['ins', 'smartTag', 'sdt', 'sdtContent', 'fldSimple'].includes(c.localName)) await runs(c, into);
    }
  }
  const out = el('article', { class: 'docx' }); let list = null;
  async function block(n, into) {
    if (n.localName === 'p') {
      const pPr = kid(n, 'pPr'); const sid = pPr && kid(pPr, 'pStyle')?.getAttribute('w:val'); const sn = styles.get(sid) || (sid || '').toLowerCase();
      const num = pPr && kid(pPr, 'numPr'); const lvl = +(num && kid(num, 'ilvl')?.getAttribute('w:val') || 0);
      let e; const h = sn.match(/^heading\s*(\d)/) || sn.match(/^heading(\d)/);
      if (sn === 'title') e = el('h1', { class: 'dtitle' }); else if (sn === 'subtitle') e = el('p', { class: 'dsub' }); else if (h) e = el('h' + Math.min(6, +h[1] + 1)); else if (sn.includes('quote')) e = el('blockquote'); else if (num || sn.includes('list')) e = el('li', { style: lvl ? `margin-left:${lvl * 1.2}em` : null }); else e = el('p');
      const jc = pPr && kid(pPr, 'jc')?.getAttribute('w:val'); if (jc === 'center' || jc === 'right') e.style.textAlign = jc;
      await runs(n, e);
      if (e.localName === 'li') { if (!list) { list = el('ul'); into.append(list); } list.append(e); } else { list = null; if (e.textContent.trim() || e.querySelector('img')) into.append(e); else into.append(el('div', { class: 'dgap' })); }
    } else if (n.localName === 'tbl') {
      list = null; const t = el('table', { class: 'dtable' });
      for (const tr of kids(n, 'tr')) { const r = el('tr'); for (const tc of kids(tr, 'tc')) { const td = el('td'); const span = kid(tc, 'tcPr') && kid(kid(tc, 'tcPr'), 'gridSpan')?.getAttribute('w:val'); if (span) td.colSpan = +span; for (const x of kids(tc)) await block(x, td); r.append(td); } t.append(r); }
      into.append(el('div', { class: 'dtwrap' }, t));
    } else if (n.localName === 'sdt') { const c = kid(n, 'sdtContent'); if (c) for (const x of kids(c)) await block(x, into); }
  }
  const bodyEl = X(docXml).getElementsByTagNameNS(W, 'body')[0]; if (!bodyEl) throw new Error('This Word document is empty.');
  for (const n of kids(bodyEl)) await block(n, out);
  box.append(out);
}

/* CSV: a table you can read, edit and save, or turn into a sheet */
function parseCsv(s) {
  const first = s.split('\n', 1)[0]; const d = [',', ';', '\t'].sort((a, c) => first.split(c).length - first.split(a).length)[0];
  const rows = []; let row = [], f = '', q = false;
  for (let i = 0; i < s.length; i++) {
    const ch = s[i];
    if (q) { if (ch === '"') { if (s[i + 1] === '"') { f += '"'; i++; } else q = false; } else f += ch; }
    else if (ch === '"' && f === '') q = true; else if (ch === d) { row.push(f); f = ''; }
    else if (ch === '\n' || ch === '\r') { if (ch === '\r' && s[i + 1] === '\n') i++; row.push(f); rows.push(row); row = []; f = ''; }
    else f += ch;
  }
  if (f !== '' || row.length) { row.push(f); rows.push(row); }
  return { rows: rows.length ? rows : [['']], d };
}
const toCsv = (rows, d) => rows.map(r => r.map(c => /["\n\r]/.test(c) || c.includes(d) ? '"' + c.replace(/"/g, '""') + '"' : c).join(d)).join('\n') + '\n';
function viewCsv(box, text, key, name) {
  const { rows, d } = parseCsv(text.replace(/^﻿/, '')); let editing = false, dirty = false;
  const W = () => Math.max(...rows.map(r => r.length));
  const tbl = el('div', { class: 'dtwrap csvwrap' });
  const bar = el('div', { class: 'btns', style: 'padding:0 16px 10px' });
  box.append(el('p', { class: 'hint', style: 'padding:0 16px', text: `${rows.length} rows · ${W()} columns` }), bar, tbl);
  function draw() {
    const w = W(); const t = el('table', { class: 'dtable csv' });
    rows.forEach((r, i) => { const tr = el('tr'); for (let j = 0; j < w; j++) { const c = el(i === 0 ? 'th' : 'td', { text: r[j] ?? '' }); if (editing) { c.contentEditable = 'plaintext-only'; c.oninput = () => { while (r.length <= j) r.push(''); r[j] = c.textContent; dirty = true; save.disabled = false; }; } tr.append(c); } t.append(tr); });
    tbl.replaceChildren(t);
    const canSave = key.startsWith('v:') && !!S.dk?.fs;
    bar.replaceChildren(
      el('button', { class: 'btn alt', text: editing ? 'Done editing' : 'Edit', onclick: () => { editing = !editing; draw(); } }),
      editing ? el('button', { class: 'btn alt', text: 'Add row', onclick: () => { rows.push(Array(W()).fill('')); dirty = true; draw(); } }) : null,
      editing ? el('button', { class: 'btn alt', text: 'Add column', onclick: () => { rows.forEach(r => r.push('')); dirty = true; draw(); } }) : null,
      canSave ? save : null,
      el('button', { class: 'btn alt', text: 'Make a sheet', onclick: async () => { let p = cleanPath((S.settings.sheets || DEFAULTS.sheets) + '/' + name.replace(/\.[^.]+$/, '')); for (let i = 2; S.notes.has(p); i++) p = cleanPath((S.settings.sheets || DEFAULTS.sheets) + '/' + name.replace(/\.[^.]+$/, '') + ' ' + i); await putNote(p, `---\ntype: sheet\ncreated: ${ymd()}\ntags: [sheet]\n---\n# ${base(p)}\n\n${toTable(rows)}\n`); toast('Saved as a sheet'); go('sheet', p); } }));
    save.disabled = !dirty;
  }
  const save = el('button', { class: 'btn', text: 'Save', onclick: async () => { try { await writeText(key, toCsv(rows, d)); dirty = false; save.disabled = true; toast('Saved'); } catch (e) { toast('Could not save: ' + e.message, 5000); } } });
  draw();
}
function viewText(box, text, key) {
  const canSave = key.startsWith('v:') && !!S.dk?.fs;
  const ta = el('textarea', { class: 'doctext', spellcheck: 'true', 'aria-label': 'Text' }); ta.value = text; if (!canSave) ta.readOnly = true;
  const save = el('button', { class: 'btn', text: 'Save', disabled: true, onclick: async () => { try { await writeText(key, ta.value); save.disabled = true; toast('Saved'); } catch (e) { toast('Could not save: ' + e.message, 5000); } } });
  ta.oninput = () => save.disabled = false;
  box.append(ta, canSave ? el('div', { class: 'btns', style: 'padding:10px 16px' }, save) : el('p', { class: 'hint', style: 'padding:8px 16px', text: 'Read only: this file isn’t in the vault folder.' }));
}
function viewHtml(box, text) {
  const clean = DOMPurify.sanitize(text, { WHOLE_DOCUMENT: false, FORBID_TAGS: ['style', 'form', 'input', 'button'], FORBID_ATTR: ['style'] });
  const d = el('div', { class: 'md docmd' }); d.innerHTML = clean;
  d.querySelectorAll('a[href]').forEach(a => { if (!/^(https?:|mailto:)/i.test(a.getAttribute('href'))) a.removeAttribute('href'); else { a.target = '_blank'; a.rel = 'noopener'; } });
  d.querySelectorAll('img').forEach(i => { if (!/^data:image\//.test(i.getAttribute('src') || '')) i.replaceWith(el('span', { class: 'hint', text: '[picture not loaded]' })); });
  box.append(d);
}

vDocs = vLibrary;
Object.assign(VIEWS, { docs: vLibrary, docview: vDocView });
for (const a of APPS) if (a.id === 'docs') a.run = () => go('docs', 'library');
window.__toxinOpenBytes = (name, b64) => { const bytes = Uint8Array.from(atob(b64), c => c.charCodeAt(0)); const f = () => { S.hist = []; S.view = null; openBytes(name, bytes); }; if (S.ready) f(); else { const w = setInterval(() => { if (S.ready) { clearInterval(w); f(); } }, 100); } };
