// Turns an imported file into a book: { title, author, cover, format, chapters: [{ title, blocks: [{ h, text }] }] }.
// EPUB (own zip reader), PDF (bundled pdf.js), TXT, Markdown and HTML. Nothing leaves the computer.
const Parse = (() => {
  const dec = new TextDecoder();
  const clean = s => s.replace(/­/g, '').replace(/[\s ]+/g, ' ').trim();

  /* ---------- zip ---------- */
  async function inflate(b) {
    const s = new Blob([b]).stream().pipeThrough(new DecompressionStream('deflate-raw'));
    return new Uint8Array(await new Response(s).arrayBuffer());
  }
  async function unzip(buf) {
    const u = new Uint8Array(buf), v = new DataView(buf), out = new Map();
    let e = u.length - 22; while (e >= 0 && v.getUint32(e, true) !== 0x06054b50) e--;
    if (e < 0) throw new Error('This EPUB file is damaged (no zip directory found).');
    let n = v.getUint16(e + 10, true), p = v.getUint32(e + 16, true);
    for (let i = 0; i < n; i++) {
      if (v.getUint32(p, true) !== 0x02014b50) break;
      const meth = v.getUint16(p + 10, true), csize = v.getUint32(p + 20, true), nl = v.getUint16(p + 28, true), xl = v.getUint16(p + 30, true), cl = v.getUint16(p + 32, true), off = v.getUint32(p + 42, true);
      const name = dec.decode(u.subarray(p + 46, p + 46 + nl));
      const lnl = v.getUint16(off + 26, true), lxl = v.getUint16(off + 28, true), start = off + 30 + lnl + lxl;
      const raw = u.subarray(start, start + csize);
      out.set(name, meth === 0 ? raw : meth === 8 ? () => inflate(raw) : null);
      p += 46 + nl + xl + cl;
    }
    return { has: k => out.has(k), async get(k) { let x = out.get(k); if (typeof x === 'function') { x = await x(); out.set(k, x); } return x || null; } };
  }

  /* ---------- HTML -> blocks ---------- */
  const BLOCK = 'h1,h2,h3,h4,h5,h6,p,li,blockquote,pre,dd,dt,figcaption,td,th,div,section,article,aside';
  function htmlBlocks(doc) {
    const body = doc.body || doc.documentElement; if (!body) return [];
    body.querySelectorAll('script,style,noscript,nav[epub\\:type=toc],rt').forEach(x => x.remove());
    body.querySelectorAll('br').forEach(b => b.replaceWith(' '));
    const out = [];
    const all = [...body.querySelectorAll(BLOCK)];
    const leaf = all.filter(el => !el.querySelector(BLOCK));
    // text sitting directly in a container next to blocks would be lost; treat the body itself as a leaf when nothing matched
    const els = leaf.length ? leaf : [body];
    for (const el of els) {
      const t = clean(el.textContent || ''); if (!t) continue;
      const h = /^H[1-6]$/i.test(el.tagName) ? +el.tagName[1] : 0;
      out.push(h ? { h, text: t } : { text: t });
    }
    return out;
  }
  function parseXml(s, type) {
    const P = new DOMParser();
    let d = P.parseFromString(s, type || 'application/xhtml+xml');
    if (d.querySelector('parsererror')) d = P.parseFromString(s, 'text/html');
    return d;
  }
  const resolve = (base, href) => { try { return decodeURIComponent(new URL(href, 'http://x/' + base).pathname.slice(1)); } catch { return href; } };

  /* ---------- EPUB ---------- */
  async function epub(buf, name) {
    const z = await unzip(buf);
    const txt = async k => { const b = await z.get(k); return b ? dec.decode(b) : null; };
    const cont = await txt('META-INF/container.xml'); if (!cont) throw new Error('This file is not an EPUB book (container.xml missing).');
    const opfPath = parseXml(cont, 'application/xml').querySelector('rootfile')?.getAttribute('full-path');
    const opfTxt = opfPath && await txt(opfPath); if (!opfTxt) throw new Error('This EPUB has no package file.');
    const opf = parseXml(opfTxt, 'application/xml');
    const q = (sel) => [...opf.getElementsByTagName('*')].filter(e => e.localName === sel);
    const title = clean(q('title')[0]?.textContent || '') || name.replace(/\.[^.]+$/, '');
    const author = q('creator').map(e => clean(e.textContent)).filter(Boolean).join(', ');
    const man = new Map(); for (const it of q('item')) man.set(it.getAttribute('id'), { href: resolve(opfPath, it.getAttribute('href')), type: it.getAttribute('media-type') || '', props: it.getAttribute('properties') || '' });
    const spine = q('itemref').map(r => man.get(r.getAttribute('idref'))).filter(Boolean);
    // chapter names from the EPUB 3 nav or the EPUB 2 ncx
    const toc = new Map();
    const navItem = [...man.values()].find(m => /\bnav\b/.test(m.props));
    if (navItem) { const nd = parseXml(await txt(navItem.href) || ''); const nav = [...nd.querySelectorAll('nav')].find(n => /toc/.test(n.getAttribute('epub:type') || n.getAttributeNS?.('http://www.idpf.org/2007/ops', 'type') || '')) || nd.querySelector('nav'); nav?.querySelectorAll('a[href]').forEach(a => { const k = resolve(navItem.href, a.getAttribute('href')).split('#')[0]; if (!toc.has(k)) toc.set(k, clean(a.textContent)); }); }
    const ncxItem = [...man.values()].find(m => m.type === 'application/x-dtbncx+xml');
    if (!toc.size && ncxItem) { const nd = parseXml(await txt(ncxItem.href) || '', 'application/xml'); [...nd.getElementsByTagName('navPoint')].forEach(np => { const src = np.getElementsByTagName('content')[0]?.getAttribute('src'); const lab = np.getElementsByTagName('text')[0]?.textContent; if (src) { const k = resolve(ncxItem.href, src).split('#')[0]; if (!toc.has(k)) toc.set(k, clean(lab || '')); } }); }
    const chapters = [];
    for (const it of spine) {
      if (!/html|xml/.test(it.type) && !/\.x?html?$/i.test(it.href)) continue;
      const s = await txt(it.href); if (!s) continue;
      const blocks = htmlBlocks(parseXml(s));
      if (!blocks.length || (blocks.length === 1 && blocks[0].text.length < 3)) continue;
      const t = toc.get(it.href) || blocks.find(b => b.h)?.text || '';
      chapters.push({ title: t.slice(0, 120) || 'Section ' + (chapters.length + 1), blocks });
    }
    if (!chapters.length) throw new Error('No readable text was found in this EPUB. It may be image-only or protected with DRM.');
    // cover
    let cover = null;
    const metaCover = q('meta').find(m => m.getAttribute('name') === 'cover')?.getAttribute('content');
    const cv = [...man.values()].find(m => /cover-image/.test(m.props)) || (metaCover && man.get(metaCover)) || [...man.values()].find(m => /^image\//.test(m.type) && /cover/i.test(m.href));
    if (cv) { try { const b = await z.get(cv.href); if (b) cover = await thumb(new Blob([b], { type: cv.type || 'image/jpeg' })); } catch { } }
    return { title, author, cover, format: 'epub', chapters };
  }
  async function thumb(blob) {
    const bm = await createImageBitmap(blob); const W = 320, k = Math.min(1, W / bm.width);
    const c = document.createElement('canvas'); c.width = Math.round(bm.width * k); c.height = Math.round(bm.height * k);
    c.getContext('2d').drawImage(bm, 0, 0, c.width, c.height); return c.toDataURL('image/jpeg', .82);
  }

  /* ---------- PDF ---------- */
  let pdfjs = null;
  async function loadPdfjs() {
    if (pdfjs) return pdfjs;
    const base = new URL('.', location.href).href;
    pdfjs = await import(base + 'pdf.min.js');
    pdfjs.GlobalWorkerOptions.workerSrc = base + 'pdf.worker.min.js';
    return pdfjs;
  }
  async function pdf(buf, name, progress) {
    const lib = await loadPdfjs();
    const doc = await lib.getDocument({ data: new Uint8Array(buf), isEvalSupported: false, disableFontFace: true, useSystemFonts: false }).promise;
    const meta = await doc.getMetadata().catch(() => ({}));
    const title = clean(meta?.info?.Title || '') || name.replace(/\.[^.]+$/, '');
    const author = clean(meta?.info?.Author || '');
    const pages = [];
    for (let i = 1; i <= doc.numPages; i++) {
      const pg = await doc.getPage(i), tc = await pg.getTextContent();
      const lines = []; let cur = '', y = null, hgt = 0;
      for (const it of tc.items) {
        if (typeof it.str !== 'string') continue;
        if (y === null) y = it.transform[5];
        cur += it.str; hgt = Math.max(hgt, it.height || 0);
        if (it.hasEOL) { lines.push({ t: cur, y, h: hgt }); cur = ''; y = null; hgt = 0; }
      }
      if (cur.trim()) lines.push({ t: cur, y: y ?? 0, h: hgt });
      pages.push(linesToBlocks(lines));
      pg.cleanup(); progress?.(i / doc.numPages);
    }
    // chapters: top level of the outline, or ten pages each
    let marks = [];
    try {
      const ol = await doc.getOutline();
      for (const o of ol || []) {
        let dest = o.dest; if (typeof dest === 'string') dest = await doc.getDestination(dest);
        if (Array.isArray(dest) && dest[0]) { const pi = await doc.getPageIndex(dest[0]).catch(() => null); if (pi !== null) marks.push({ p: pi, title: clean(o.title || '') }); }
      }
    } catch { }
    marks = marks.filter((m, i, a) => i === 0 || m.p > a[i - 1].p);
    if (!marks.length || marks[0].p > 0) marks.unshift({ p: 0, title: marks.length ? 'Opening' : '' });
    const chapters = [];
    if (marks.length > 1) {
      marks.forEach((m, i) => { const end = i + 1 < marks.length ? marks[i + 1].p : pages.length; const blocks = pages.slice(m.p, end).flat(); if (blocks.length) chapters.push({ title: m.title || 'Section ' + (i + 1), blocks }); });
    } else if (pages.flat().filter(b => b.h).length > 1 && byHeadings(pages.flat()).length > 1) {
      chapters.push(...byHeadings(pages.flat()));
    } else {
      for (let s = 0; s < pages.length; s += 10) { const blocks = pages.slice(s, s + 10).flat(); if (blocks.length) chapters.push({ title: `Pages ${s + 1}–${Math.min(s + 10, pages.length)}`, blocks }); }
    }
    doc.destroy();
    if (!chapters.length) throw new Error('This PDF has no text layer (it may be scanned pages). Run it through OCR first, then import it again.');
    return { title, author, cover: null, format: 'pdf', chapters };
  }
  function linesToBlocks(lines) {
    lines = lines.map(l => ({ ...l, t: l.t.replace(/\s+/g, ' ').trim() })).filter(l => l.t && !/^(page\s*)?\d{1,4}$/i.test(l.t));
    if (!lines.length) return [];
    const gaps = []; for (let i = 1; i < lines.length; i++) { const g = Math.abs(lines[i - 1].y - lines[i].y); if (g > 0) gaps.push(g); }
    gaps.sort((a, b) => a - b); const med = gaps[Math.floor(gaps.length / 2)] || 12;
    const maxLen = Math.max(...lines.map(l => l.t.length));
    const hs = lines.map(l => l.h).filter(Boolean).sort((a, b) => a - b), medH = hs[Math.floor(hs.length / 2)] || 0;
    const blocks = []; let para = '';
    const flush = () => { const t = clean(para); if (t) blocks.push({ text: t }); para = ''; };
    lines.forEach((l, i) => {
      if (medH && l.h > medH * 1.2 && l.t.length < 120) { // bigger type: a heading of its own
        flush(); const prev = blocks[blocks.length - 1], lv = l.h > medH * 1.6 ? 1 : 2;
        if (prev?.h === lv && Math.abs(lines[i - 1]?.y - l.y) < l.h * 1.6) prev.text += ' ' + l.t; else blocks.push({ h: lv, text: l.t });
        return;
      }
      if (para) { if (para.endsWith('-') && /^[a-z]/.test(l.t)) para = para.slice(0, -1) + l.t; else para += ' ' + l.t; } else para = l.t;
      const nx = lines[i + 1]; if (!nx) return;
      const gap = Math.abs(l.y - nx.y);
      const shortEnd = l.t.length < maxLen * .7 && /[.!?:"”’)]$/.test(l.t);
      if (gap > med * 1.45 || shortEnd) flush();
    });
    flush(); return blocks;
  }

  /* ---------- plain text, Markdown, HTML ---------- */
  const CHAP = /^(chapter|part|book|prologue|epilogue|section)\b[\s\dIVXLCDM.:-]*.*$/i;
  function text(s, name, md) {
    s = s.replace(/^﻿/, '').replace(/\r\n?/g, '\n');
    const paras = s.split(/\n\s*\n/);
    const blocks = [];
    for (let p of paras) {
      p = p.trim(); if (!p) continue;
      if (md) {
        if (/^```/.test(p)) p = p.replace(/^```.*\n?|```$/g, '');
        const hm = p.match(/^(#{1,6})\s+(.*)$/m);
        if (hm && p.split('\n').length === 1) { blocks.push({ h: hm[1].length, text: mdInline(hm[2]) }); continue; }
        for (const line of p.split('\n')) { const h = line.match(/^(#{1,6})\s+(.*)$/); if (h) { blocks.push({ h: h[1].length, text: mdInline(h[2]) }); p = p.replace(line, ''); } }
        p = p.split('\n').map(l => l.replace(/^\s*([-*+]|\d+\.)\s+(\[[ xX]\]\s*)?/, '').replace(/^>\s?/, '')).join(' ');
        p = mdInline(p); if (!p) continue;
        blocks.push({ text: p }); continue;
      }
      const one = clean(p);
      if (p.split('\n').length <= 2 && one.length < 80 && CHAP.test(one)) blocks.push({ h: 2, text: one }); else blocks.push({ text: one });
    }
    return { title: (md && blocks.find(b => b.h === 1)?.text) || name.replace(/\.[^.]+$/, ''), author: '', cover: null, format: md ? 'md' : 'txt', chapters: byHeadings(blocks) };
  }
  const mdInline = s => clean(s.replace(/!\[[^\]]*\]\([^)]*\)/g, '').replace(/\[([^\]]*)\]\([^)]*\)/g, '$1').replace(/\[\[([^\]|]*)\|?([^\]]*)\]\]/g, (m, a, b) => b || a).replace(/[*_~`]{1,3}([^*_~`]+)[*_~`]{1,3}/g, '$1').replace(/<[^>]+>/g, ''));
  function html(s, name) {
    const d = new DOMParser().parseFromString(s, 'text/html');
    const t = clean(d.querySelector('title')?.textContent || '');
    const blocks = htmlBlocks(d);
    return { title: t || blocks.find(b => b.h === 1)?.text || name.replace(/\.[^.]+$/, ''), author: clean(d.querySelector('meta[name=author]')?.content || ''), cover: null, format: 'html', chapters: byHeadings(blocks) };
  }
  // split a flat list of blocks into chapters at the top heading level used, or every 120 paragraphs
  function byHeadings(blocks) {
    if (!blocks.length) throw new Error('This file has no text to read.');
    const lv = Math.min(...blocks.filter(b => b.h).map(b => b.h), 9);
    const cut = lv < 9 && blocks.filter(b => b.h === lv).length > 1 ? lv : null;
    const ch = []; let cur = null;
    for (const b of blocks) {
      if (cut && b.h === cut) { cur = { title: b.text.slice(0, 120), blocks: [b] }; ch.push(cur); continue; }
      if (!cur || (!cut && cur.blocks.length >= 120)) { cur = { title: cut ? 'Opening' : 'Part ' + (ch.length + 1), blocks: [] }; ch.push(cur); }
      cur.blocks.push(b);
    }
    if (ch.length === 1 && !cut) ch[0].title = 'Text';
    return ch.filter(c => c.blocks.length);
  }

  async function file(f, progress) {
    const ext = (f.name.match(/\.([^.]+)$/)?.[1] || '').toLowerCase();
    if (ext === 'epub') return epub(await f.arrayBuffer(), f.name);
    if (ext === 'pdf') return pdf(await f.arrayBuffer(), f.name, progress);
    if (ext === 'md' || ext === 'markdown') return text(await f.text(), f.name, true);
    if (ext === 'html' || ext === 'htm' || ext === 'xhtml') return html(await f.text(), f.name);
    if (ext === 'txt' || ext === 'text' || !ext || f.type.startsWith('text/')) return text(await f.text(), f.name, false);
    throw new Error('Reader opens EPUB, PDF, TXT, Markdown and HTML files. "' + f.name + '" is none of these.');
  }
  return { file, text, html, epub, unzip };
})();
