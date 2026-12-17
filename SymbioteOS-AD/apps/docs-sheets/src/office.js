// Small, dependency-free readers and writers: ZIP (stored write, stored/deflate read), XLSX and CSV.
const Office = (() => {
  const CRC = (() => { const t = new Uint32Array(256); for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xEDB88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; } return t; })();
  const crc32 = b => { let c = 0xFFFFFFFF; for (let i = 0; i < b.length; i++) c = CRC[(c ^ b[i]) & 255] ^ (c >>> 8); return (c ^ 0xFFFFFFFF) >>> 0; };
  const enc = new TextEncoder(), dec = new TextDecoder();

  function zip(files) { // files: [[name, string|Uint8Array]]
    const parts = [], central = []; let off = 0;
    for (const [name, data] of files) {
      const nb = enc.encode(name), db = typeof data === 'string' ? enc.encode(data) : data, crc = crc32(db);
      const h = new DataView(new ArrayBuffer(30));
      h.setUint32(0, 0x04034b50, true); h.setUint16(4, 20, true); h.setUint16(6, 0x0800, true); h.setUint16(8, 0, true);
      h.setUint16(10, 0, true); h.setUint16(12, 0x21, true); h.setUint32(14, crc, true); h.setUint32(18, db.length, true); h.setUint32(22, db.length, true); h.setUint16(26, nb.length, true);
      parts.push(new Uint8Array(h.buffer), nb, db);
      const c = new DataView(new ArrayBuffer(46));
      c.setUint32(0, 0x02014b50, true); c.setUint16(4, 20, true); c.setUint16(6, 20, true); c.setUint16(8, 0x0800, true); c.setUint16(12, 0, true); c.setUint16(14, 0x21, true);
      c.setUint32(16, crc, true); c.setUint32(20, db.length, true); c.setUint32(24, db.length, true); c.setUint16(28, nb.length, true); c.setUint32(42, off, true);
      central.push(new Uint8Array(c.buffer), nb); off += 30 + nb.length + db.length;
    }
    const csize = central.reduce((a, b) => a + b.length, 0), e = new DataView(new ArrayBuffer(22));
    e.setUint32(0, 0x06054b50, true); e.setUint16(8, files.length, true); e.setUint16(10, files.length, true); e.setUint32(12, csize, true); e.setUint32(16, off, true);
    const all = [...parts, ...central, new Uint8Array(e.buffer)], out = new Uint8Array(all.reduce((a, b) => a + b.length, 0));
    let p = 0; for (const a of all) { out.set(a, p); p += a.length; } return out;
  }
  async function inflate(b) {
    const s = new Blob([b]).stream().pipeThrough(new DecompressionStream('deflate-raw'));
    return new Uint8Array(await new Response(s).arrayBuffer());
  }
  async function unzip(buf) { // -> Map name -> Uint8Array
    const b = buf instanceof Uint8Array ? buf : new Uint8Array(buf), v = new DataView(b.buffer, b.byteOffset, b.byteLength);
    let e = -1; for (let i = b.length - 22; i >= Math.max(0, b.length - 65557); i--) if (v.getUint32(i, true) === 0x06054b50) { e = i; break; }
    if (e < 0) throw new Error('This file isn\'t a valid .xlsx (no zip directory).');
    const n = v.getUint16(e + 10, true); let p = v.getUint32(e + 16, true); const out = new Map();
    for (let k = 0; k < n; k++) {
      if (v.getUint32(p, true) !== 0x02014b50) throw new Error('Damaged .xlsx file.');
      const meth = v.getUint16(p + 10, true), csz = v.getUint32(p + 20, true), nl = v.getUint16(p + 28, true), xl = v.getUint16(p + 30, true), cl = v.getUint16(p + 32, true), lo = v.getUint32(p + 42, true);
      const name = dec.decode(b.subarray(p + 46, p + 46 + nl)); p += 46 + nl + xl + cl;
      const ds = lo + 30 + v.getUint16(lo + 26, true) + v.getUint16(lo + 28, true), raw = b.subarray(ds, ds + csz);
      if (meth === 0) out.set(name, raw); else if (meth === 8) out.set(name, await inflate(raw)); // others are skipped
    }
    return out;
  }

  // ---- cell refs ----
  const colName = i => { let s = ''; i++; while (i > 0) { const m = (i - 1) % 26; s = String.fromCharCode(65 + m) + s; i = (i - m - 1) / 26; } return s; };
  const colIndex = s => { let n = 0; for (const ch of s.toUpperCase()) n = n * 26 + ch.charCodeAt(0) - 64; return n - 1; };
  const parseRef = r => { const m = /^\$?([A-Za-z]{1,3})\$?(\d+)$/.exec(r); return m ? { c: colIndex(m[1]), r: +m[2] - 1 } : null; };
  const xesc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c])).replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, '');

  // ---- XLSX ----
  async function readXlsx(buf) {
    const z = await unzip(buf), txt = n => z.has(n) ? dec.decode(z.get(n)) : null, P = s => new DOMParser().parseFromString(s, 'application/xml');
    const tx = el => [...el.getElementsByTagName('t')].map(t => t.textContent).join('');
    const ss = txt('xl/sharedStrings.xml') ? [...P(txt('xl/sharedStrings.xml')).getElementsByTagName('si')].map(tx) : [];
    const wb = P(txt('xl/workbook.xml') || '<x/>'), rels = P(txt('xl/_rels/workbook.xml.rels') || '<x/>');
    const rmap = {}; for (const r of rels.getElementsByTagName('Relationship')) rmap[r.getAttribute('Id')] = r.getAttribute('Target');
    const sheets = [];
    for (const s of wb.getElementsByTagName('sheet')) {
      const rid = s.getAttribute('r:id') || s.getAttributeNS('http://schemas.openxmlformats.org/officeDocument/2006/relationships', 'id');
      let t = rmap[rid] || ''; t = t.startsWith('/') ? t.slice(1) : 'xl/' + t.replace(/^\.\//, '');
      const x = txt(t); const cells = [];
      if (x) for (const c of P(x).getElementsByTagName('c')) {
        const ref = parseRef(c.getAttribute('r') || ''); if (!ref || ref.r > 20000 || ref.c > 700) continue;
        const ty = c.getAttribute('t'), f = c.getElementsByTagName('f')[0], vv = c.getElementsByTagName('v')[0];
        let val;
        if (f && f.textContent) val = '=' + f.textContent;
        else if (ty === 's') val = ss[+vv?.textContent] ?? '';
        else if (ty === 'inlineStr') val = tx(c);
        else if (ty === 'b') val = vv?.textContent === '1' ? 'TRUE' : 'FALSE';
        else val = vv?.textContent ?? '';
        if (val === '') continue;
        (cells[ref.r] ||= [])[ref.c] = String(val);
      }
      sheets.push({ name: s.getAttribute('name') || 'Sheet' + (sheets.length + 1), cells: fill(cells) });
    }
    if (!sheets.length) throw new Error('No sheets found in this .xlsx file.');
    return sheets;
  }
  const fill = cells => { const rows = cells.length; let cols = 0; for (let r = 0; r < rows; r++) cols = Math.max(cols, cells[r]?.length || 0); const o = []; for (let r = 0; r < rows; r++) { o[r] = []; for (let c = 0; c < cols; c++) o[r][c] = cells[r]?.[c] ?? ''; } return o; };

  function writeXlsx(sheets, valueOf) { // valueOf(sheetIndex, r, c) -> computed value for formula cells
    const names = sheets.map((s, i) => (s.name || 'Sheet' + (i + 1)).replace(/[\\\/?*\[\]:]/g, ' ').slice(0, 31));
    const files = [];
    files.push(['[Content_Types].xml', `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>${names.map((_, i) => `<Override PartName="/xl/worksheets/sheet${i + 1}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>`).join('')}</Types>`]);
    files.push(['_rels/.rels', `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>`]);
    files.push(['xl/workbook.xml', `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets>${names.map((n, i) => `<sheet name="${xesc(n)}" sheetId="${i + 1}" r:id="rId${i + 1}"/>`).join('')}</sheets></workbook>`]);
    files.push(['xl/_rels/workbook.xml.rels', `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${names.map((_, i) => `<Relationship Id="rId${i + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet${i + 1}.xml"/>`).join('')}<Relationship Id="rId${names.length + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>`]);
    files.push(['xl/styles.xml', `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><fonts count="1"><font><sz val="11"/><name val="Calibri"/></font></fonts><fills count="2"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill></fills><borders count="1"><border><left/><right/><top/><bottom/><diagonal/></border></borders><cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs><cellXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/></cellXfs></styleSheet>`]);
    sheets.forEach((s, si) => {
      let rows = '';
      s.cells.forEach((row, r) => {
        let cs = '';
        row.forEach((raw, c) => {
          if (raw === '' || raw == null) return; const ref = colName(c) + (r + 1);
          if (String(raw).startsWith('=') && raw.length > 1) {
            const v = valueOf(si, r, c);
            cs += typeof v === 'number' ? `<c r="${ref}"><f>${xesc(raw.slice(1))}</f><v>${v}</v></c>` : typeof v === 'string' && /^#(DIV\/0!|N\/A|NAME\?|NULL!|NUM!|REF!|VALUE!)$/.test(v) ? `<c r="${ref}" t="e"><f>${xesc(raw.slice(1))}</f><v>${xesc(v)}</v></c>` : typeof v === 'boolean' ? `<c r="${ref}" t="b"><f>${xesc(raw.slice(1))}</f><v>${v ? 1 : 0}</v></c>` : `<c r="${ref}" t="str"><f>${xesc(raw.slice(1))}</f><v>${xesc(v ?? '')}</v></c>`;
          } else if (/^-?(\d+\.?\d*|\.\d+)(e[+-]?\d+)?$/i.test(String(raw).trim())) cs += `<c r="${ref}"><v>${String(raw).trim()}</v></c>`;
          else if (/^(TRUE|FALSE)$/i.test(raw)) cs += `<c r="${ref}" t="b"><v>${/^t/i.test(raw) ? 1 : 0}</v></c>`;
          else cs += `<c r="${ref}" t="inlineStr"><is><t xml:space="preserve">${xesc(raw)}</t></is></c>`;
        });
        if (cs) rows += `<row r="${r + 1}">${cs}</row>`;
      });
      files.push([`xl/worksheets/sheet${si + 1}.xml`, `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetData>${rows}</sheetData></worksheet>`]);
    });
    return zip(files);
  }

  // ---- CSV ----
  function readCsv(text, delim) {
    text = text.replace(/^﻿/, '');
    if (!delim) { const l = text.split('\n', 1)[0]; delim = (l.split('\t').length > l.split(',').length && l.split('\t').length > l.split(';').length) ? '\t' : l.split(';').length > l.split(',').length ? ';' : ','; }
    const rows = []; let row = [], f = '', q = false;
    for (let i = 0; i < text.length; i++) {
      const ch = text[i];
      if (q) { if (ch === '"') { if (text[i + 1] === '"') { f += '"'; i++; } else q = false; } else f += ch; }
      else if (ch === '"' && f === '') q = true;
      else if (ch === delim) { row.push(f); f = ''; }
      else if (ch === '\n' || ch === '\r') { if (ch === '\r' && text[i + 1] === '\n') i++; row.push(f); rows.push(row); row = []; f = ''; }
      else f += ch;
    }
    if (f !== '' || row.length) { row.push(f); rows.push(row); }
    return fill(rows);
  }
  const writeCsv = cells => cells.map(r => r.map(v => /[",\n\r]/.test(v ?? '') ? '"' + String(v).replace(/"/g, '""') + '"' : (v ?? '')).join(',')).join('\n') + '\n';

  return { zip, unzip, readXlsx, writeXlsx, readCsv, writeCsv, colName, colIndex, parseRef, crc32 };
})();
