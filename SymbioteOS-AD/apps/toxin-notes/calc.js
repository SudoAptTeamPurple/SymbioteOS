// Toxin Notes: the one helper this engine borrows from Docs & Sheets' office.js.
if (typeof Office === 'undefined') { var Office = { parseRef: r => { const m = /^\$?([A-Za-z]{1,3})\$?(\d+)$/.exec(r); if (!m) return null; let c = 0; for (const ch of m[1].toUpperCase()) c = c * 26 + ch.charCodeAt(0) - 64; return { c: c - 1, r: +m[2] - 1 }; } }; }
// A small spreadsheet formula engine: numbers, text, cell refs (A1, $A$1, Sheet2!A1, 'My sheet'!A1),
// ranges, + - * / ^ & = <> < > <= >=, % and common functions. Errors are strings starting with "#".
const Calc = (() => {
  const ERR = s => ({ err: s });
  const isErr = v => v && typeof v === 'object' && 'err' in v;
  function tokenize(s) {
    const t = []; let i = 0;
    while (i < s.length) {
      const ch = s[i];
      if (/\s/.test(ch)) { i++; continue; }
      if (ch === '"') { let j = i + 1, v = ''; while (j < s.length) { if (s[j] === '"') { if (s[j + 1] === '"') { v += '"'; j += 2; continue; } break; } v += s[j++]; } if (j >= s.length) throw '#ERROR!'; t.push({ k: 'str', v }); i = j + 1; continue; }
      let m;
      if ((m = /^(?:'((?:[^']|'')+)'|([A-Za-z_][\w.]*))!(\$?[A-Za-z]{1,3}\$?\d+)(?::(\$?[A-Za-z]{1,3}\$?\d+))?/.exec(s.slice(i)))) { t.push({ k: 'ref', sheet: (m[1] || m[2]).replace(/''/g, "'"), a: m[3], b: m[4] }); i += m[0].length; continue; }
      if ((m = /^(\$?[A-Za-z]{1,3}\$?\d+)(?::(\$?[A-Za-z]{1,3}\$?\d+))?(?![\w(])/.exec(s.slice(i)))) { t.push({ k: 'ref', a: m[1], b: m[2] }); i += m[0].length; continue; }
      if ((m = /^(\d+\.?\d*|\.\d+)(e[+-]?\d+)?/i.exec(s.slice(i)))) { t.push({ k: 'num', v: parseFloat(m[0]) }); i += m[0].length; continue; }
      if ((m = /^(TRUE|FALSE)(?![\w(])/i.exec(s.slice(i)))) { t.push({ k: 'bool', v: /^t/i.test(m[0]) }); i += m[0].length; continue; }
      if ((m = /^([A-Za-z_][\w.]*)\s*\(/.exec(s.slice(i)))) { t.push({ k: 'fn', v: m[1].toUpperCase() }); i += m[0].length; continue; }
      if ((m = /^(<=|>=|<>|[-+*/^&=<>(),:;%])/.exec(s.slice(i)))) { t.push({ k: 'op', v: m[0] === ';' ? ',' : m[0] }); i += m[0].length; continue; }
      throw '#NAME?';
    }
    return t;
  }
  function parse(src) {
    const t = tokenize(src); let p = 0;
    const peek = () => t[p], eat = v => { if (t[p]?.k === 'op' && t[p].v === v) { p++; return true; } return false; };
    const bin = (ops, next) => () => { let l = next(); for (;;) { const o = peek(); if (o?.k === 'op' && ops.includes(o.v)) { p++; l = { k: 'bin', o: o.v, l, r: next() }; } else return l; } };
    const prim = () => {
      const x = t[p++]; if (!x) throw '#ERROR!';
      if (x.k === 'num' || x.k === 'str' || x.k === 'bool') return { k: 'lit', v: x.v };
      if (x.k === 'ref') return x;
      if (x.k === 'fn') { const args = []; if (!eat(')')) { do { args.push(cmp()); } while (eat(',')); if (!eat(')')) throw '#ERROR!'; } return { k: 'call', f: x.v, args }; }
      if (x.k === 'op' && x.v === '(') { const e = cmp(); if (!eat(')')) throw '#ERROR!'; return e; }
      if (x.k === 'op' && (x.v === '-' || x.v === '+')) return { k: 'neg', s: x.v === '-', e: pow() };
      throw '#ERROR!';
    };
    const post = () => { let e = prim(); while (eat('%')) e = { k: 'bin', o: '/', l: e, r: { k: 'lit', v: 100 } }; return e; };
    const pow = bin(['^'], post), mul = bin(['*', '/'], pow), add = bin(['+', '-'], mul), cat = bin(['&'], add), cmp = bin(['=', '<>', '<', '>', '<=', '>='], cat);
    const e = cmp(); if (p < t.length) throw '#ERROR!'; return e;
  }
  const num = v => { if (isErr(v)) throw v.err; if (typeof v === 'number') return v; if (typeof v === 'boolean') return +v; if (v === '' || v == null) return 0; const n = Number(String(v).trim()); if (isNaN(n)) throw '#VALUE!'; return n; };
  const str = v => { if (isErr(v)) throw v.err; if (typeof v === 'boolean') return v ? 'TRUE' : 'FALSE'; if (typeof v === 'number') return fmtNum(v); return v ?? ''; };
  const bool = v => { if (isErr(v)) throw v.err; if (typeof v === 'string') { if (/^true$/i.test(v)) return true; if (/^false$/i.test(v)) return false; if (v === '') return false; throw '#VALUE!'; } return !!v; };
  const fmtNum = n => Number.isInteger(n) ? String(n) : String(+n.toPrecision(12));
  const flat = (args) => args.flat(Infinity);
  const nums = args => flat(args).filter(v => typeof v === 'number' || isErr(v)).map(num); // ranges: numbers only, like spreadsheets
  const crit = c => { const m = /^(<=|>=|<>|<|>|=)?(.*)$/.exec(String(c)); const op = m[1] || '=', rhs = m[2], rn = Number(rhs); const isn = rhs !== '' && !isNaN(rn);
    return v => { if (isn && typeof v === 'number') { return op === '=' ? v === rn : op === '<>' ? v !== rn : op === '<' ? v < rn : op === '>' ? v > rn : op === '<=' ? v <= rn : v >= rn; } const a = String(v ?? '').toLowerCase(), b = rhs.toLowerCase(); const re = new RegExp('^' + b.replace(/[.+^${}()|[\]\\]/g, '\\$&').replace(/\*/g, '.*').replace(/\?/g, '.') + '$'); return op === '=' ? re.test(a) : op === '<>' ? !re.test(a) : false; }; };
  const F = {
    SUM: a => nums(a).reduce((x, y) => x + y, 0),
    AVERAGE: a => { const n = nums(a); if (!n.length) throw '#DIV/0!'; return n.reduce((x, y) => x + y, 0) / n.length; },
    MIN: a => { const n = nums(a); return n.length ? Math.min(...n) : 0; }, MAX: a => { const n = nums(a); return n.length ? Math.max(...n) : 0; },
    COUNT: a => flat(a).filter(v => typeof v === 'number').length, COUNTA: a => flat(a).filter(v => v !== '' && v != null).length,
    COUNTBLANK: a => flat(a).filter(v => v === '' || v == null).length,
    MEDIAN: a => { const n = nums(a).sort((x, y) => x - y); if (!n.length) throw '#NUM!'; const h = n.length >> 1; return n.length % 2 ? n[h] : (n[h - 1] + n[h]) / 2; },
    PRODUCT: a => nums(a).reduce((x, y) => x * y, 1),
    ROUND: ([x, d]) => { const k = 10 ** num(d ?? 0); return Math.round(num(x) * k) / k; }, ROUNDUP: ([x, d]) => { const k = 10 ** num(d ?? 0); return Math.sign(num(x)) * Math.ceil(Math.abs(num(x)) * k) / k; }, ROUNDDOWN: ([x, d]) => { const k = 10 ** num(d ?? 0); return Math.trunc(num(x) * k) / k; },
    ABS: ([x]) => Math.abs(num(x)), SQRT: ([x]) => { if (num(x) < 0) throw '#NUM!'; return Math.sqrt(num(x)); }, POWER: ([x, y]) => num(x) ** num(y), MOD: ([x, y]) => { if (!num(y)) throw '#DIV/0!'; const r = num(x) % num(y); return r && Math.sign(r) !== Math.sign(num(y)) ? r + num(y) : r; }, INT: ([x]) => Math.floor(num(x)),
    IF: ([c, a, b]) => bool(c) ? (a ?? true) : (b ?? false), IFERROR: ([a, b]) => isErr(a) ? b : a,
    AND: a => flat(a).every(bool), OR: a => flat(a).some(bool), NOT: ([x]) => !bool(x),
    CONCAT: a => flat(a).map(str).join(''), CONCATENATE: a => flat(a).map(str).join(''), TEXTJOIN: ([d, skip, ...r]) => flat(r).map(str).filter(s => !bool(skip) || s !== '').join(str(d)),
    LEN: ([x]) => str(x).length, UPPER: ([x]) => str(x).toUpperCase(), LOWER: ([x]) => str(x).toLowerCase(), TRIM: ([x]) => str(x).trim().replace(/\s+/g, ' '),
    LEFT: ([x, n]) => str(x).slice(0, num(n ?? 1)), RIGHT: ([x, n]) => { const s = str(x); return s.slice(Math.max(0, s.length - num(n ?? 1))); }, MID: ([x, s, n]) => str(x).substr(num(s) - 1, num(n)),
    SUMIF: ([r, c, s]) => { const R = flat([r]), S = s ? flat([s]) : R, ok = crit(c); return R.reduce((t, v, i) => ok(v) && typeof S[i] === 'number' ? t + S[i] : t, 0); },
    COUNTIF: ([r, c]) => { const ok = crit(c); return flat([r]).filter(ok).length; },
    AVERAGEIF: ([r, c, s]) => { const R = flat([r]), S = s ? flat([s]) : R, ok = crit(c); const v = R.map((x, i) => ok(x) ? S[i] : null).filter(x => typeof x === 'number'); if (!v.length) throw '#DIV/0!'; return v.reduce((a, b) => a + b, 0) / v.length; },
    VLOOKUP: ([k, tbl, col, approx]) => { const rows = tbl?.rows; if (!rows) throw '#REF!'; const c = num(col) - 1; if (c < 0 || c >= (rows[0]?.length || 0)) throw '#REF!'; const exact = approx === undefined ? false : !bool(approx); const key = typeof k === 'string' ? k.toLowerCase() : k;
      { const hit = rows.find(r => (typeof r[0] === 'string' ? r[0].toLowerCase() : r[0]) === key); if (hit) return hit[c]; if (exact) throw '#N/A'; }
      let best = null; for (const r of rows) if (typeof r[0] === 'number' && typeof k === 'number' && r[0] <= k) best = r; if (!best) throw '#N/A'; return best[c]; },
    TODAY: () => { const d = new Date(); return Math.floor((Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()) - Date.UTC(1899, 11, 30)) / 864e5); },
    NOW: () => { const d = new Date(); return (d.getTime() - d.getTimezoneOffset() * 6e4 - Date.UTC(1899, 11, 30)) / 864e5; },
    PI: () => Math.PI, RAND: () => Math.random(),
  };
  // Workbook evaluation with caching and cycle detection.
  function Book(sheets) {
    const cache = new Map(), busy = new Set();
    const sheetIdx = name => { const i = sheets.findIndex(s => s.name.toLowerCase() === String(name).toLowerCase()); if (i < 0) throw '#REF!'; return i; };
    function cell(si, r, c) {
      const key = si + ':' + r + ':' + c; if (cache.has(key)) return cache.get(key);
      const raw = sheets[si]?.cells[r]?.[c] ?? '';
      let v;
      if (typeof raw === 'string' && raw.startsWith('=') && raw.length > 1) {
        if (busy.has(key)) return ERR('#CIRC!');
        busy.add(key);
        try { v = ev(parse(raw.slice(1)), si); if (v && typeof v === 'object' && v.rows) v = v.rows[0]?.[0] ?? ''; if (v === undefined || v === null) v = 0; if (typeof v === 'number' && !isFinite(v)) v = ERR('#NUM!'); }
        catch (e) { v = ERR(typeof e === 'string' ? e : isErr(e) ? e.err : '#ERROR!'); }
        busy.delete(key);
      } else if (raw !== '' && /^\s*-?(\d+\.?\d*|\.\d+)(e[+-]?\d+)?\s*$/i.test(raw)) v = parseFloat(raw);
      else if (/^(TRUE|FALSE)$/i.test(raw)) v = /^t/i.test(raw);
      else v = raw;
      cache.set(key, v); return v;
    }
    function range(n, si) {
      const s = n.sheet != null ? sheetIdx(n.sheet) : si, a = Office.parseRef(n.a), b = n.b ? Office.parseRef(n.b) : a;
      if (!a || !b) throw '#REF!';
      const r0 = Math.min(a.r, b.r), r1 = Math.max(a.r, b.r), c0 = Math.min(a.c, b.c), c1 = Math.max(a.c, b.c);
      if ((r1 - r0 + 1) * (c1 - c0 + 1) > 200000) throw '#REF!';
      if (!n.b) return cell(s, a.r, a.c);
      const rows = []; const lastR = Math.min(r1, (sheets[s].cells.length || 1) - 1);
      for (let r = r0; r <= lastR; r++) { const row = []; for (let c = c0; c <= c1; c++) row.push(cell(s, r, c)); rows.push(row); }
      return { rows, flat: () => rows.flat() };
    }
    function ev(n, si) {
      switch (n.k) {
        case 'lit': return n.v;
        case 'ref': { const v = range(n, si); return v; }
        case 'neg': { const v = ev(n.e, si); return n.s ? -num(scalar(v)) : num(scalar(v)); }
        case 'call': {
          const f = F[n.f]; if (!f) throw '#NAME?';
          const args = n.args.map(a => { const v = ev(a, si); return v && v.rows ? (n.f === 'VLOOKUP' ? v : v.rows) : v; });
          if (n.f === 'IFERROR') { try { return f([scalarSafe(n.args[0], si), ev(n.args[1], si)]); } catch (e) { throw e; } }
          return f(args.map(a => Array.isArray(a) ? a : a && a.rows ? a : isErr(a) ? (() => { throw a.err; })() : a));
        }
        case 'bin': {
          const l = scalar(ev(n.l, si)), r = scalar(ev(n.r, si));
          if (isErr(l)) throw l.err; if (isErr(r)) throw r.err;
          switch (n.o) {
            case '+': return num(l) + num(r); case '-': return num(l) - num(r); case '*': return num(l) * num(r);
            case '/': { const d = num(r); if (!d) throw '#DIV/0!'; return num(l) / d; }
            case '^': return num(l) ** num(r); case '&': return str(l) + str(r);
            default: { const A = typeof l === 'string' && typeof r === 'string' ? l.toLowerCase() : l, B = typeof l === 'string' && typeof r === 'string' ? r.toLowerCase() : r;
              const a = typeof A === 'string' || typeof B === 'string' ? String(A) : num(A), b = typeof A === 'string' || typeof B === 'string' ? String(B) : num(B);
              return n.o === '=' ? a === b : n.o === '<>' ? a !== b : n.o === '<' ? a < b : n.o === '>' ? a > b : n.o === '<=' ? a <= b : a >= b; }
          }
        }
      }
      throw '#ERROR!';
    }
    const scalar = v => v && v.rows ? (v.rows[0]?.[0] ?? '') : v;
    const scalarSafe = (a, si) => { try { const v = scalar(ev(a, si)); return v; } catch (e) { return ERR(typeof e === 'string' ? e : '#ERROR!'); } };
    return { cell, reset: () => cache.clear() };
  }
  const show = v => isErr(v) ? v.err : typeof v === 'boolean' ? (v ? 'TRUE' : 'FALSE') : typeof v === 'number' ? fmtNum(v) : String(v ?? '');
  const plain = v => isErr(v) ? v.err : v; // for export
  return { Book, show, isErr, plain, FUNCS: Object.keys(F) };
})();
