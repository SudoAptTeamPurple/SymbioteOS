/* Small YAML reader and a reader for Obsidian-style .base views (filters, formulas, table views). */
window.SNB = (() => {
  /* ---------- YAML subset ---------- */
  function scalar(s) {
    s = s.trim();
    if (s === '' || s === '~' || s === 'null') return null;
    if (/^".*"$/.test(s)) { try { return JSON.parse(s); } catch { return s.slice(1, -1); } }
    if (/^'.*'$/.test(s)) return s.slice(1, -1).replace(/''/g, "'");
    if (s === 'true') return true; if (s === 'false') return false;
    if (/^-?\d+(\.\d+)?$/.test(s)) return Number(s);
    if (/^\[.*\]$/.test(s)) return splitFlow(s.slice(1, -1)).map(scalar);
    if (/^\{.*\}$/.test(s)) { const o = {}; splitFlow(s.slice(1, -1)).forEach(p => { const i = p.indexOf(':'); if (i > 0) o[scalar(p.slice(0, i))] = scalar(p.slice(i + 1)); }); return o; }
    return s.replace(/\s+#.*$/, '');
  }
  function splitFlow(s) { const out = []; let d = 0, q = null, cur = '';
    for (const c of s) { if (q) { cur += c; if (c === q) q = null; continue; } if (c === '"' || c === "'") { q = c; cur += c; continue; }
      if ('[{('.includes(c)) d++; if (']})'.includes(c)) d--; if (c === ',' && !d) { out.push(cur); cur = ''; } else cur += c; }
    if (cur.trim()) out.push(cur); return out.map(x => x.trim()); }
  function yaml(text) {
    const lines = String(text).replace(/\t/g, '  ').split('\n').map(l => ({ ind: l.search(/\S|$/), raw: l })).filter(l => l.raw.trim() && !/^\s*#/.test(l.raw));
    let i = 0;
    const keyRe = /^((?:"[^"]*"|'[^']*'|[^:#\s][^:]*?)):(?:\s+(.*)|\s*)$/;
    function block(ind) {
      if (i >= lines.length) return null;
      const first = lines[i].raw.trim();
      if (first.startsWith('- ') || first === '-') {
        const arr = [];
        while (i < lines.length && lines[i].ind === ind && /^-(\s|$)/.test(lines[i].raw.trim())) {
          const rest = lines[i].raw.trim().slice(1).trim();
          if (!rest) { i++; arr.push(i < lines.length && lines[i].ind > ind ? block(lines[i].ind) : null); continue; }
          const km = keyRe.exec(rest);
          if (km && !/^["'\[{]/.test(rest)) { // "- key: value" starts a map
            const sub = ind + (lines[i].raw.indexOf(rest) - lines[i].ind);
            lines[i] = { ind: sub, raw: ' '.repeat(sub) + rest }; arr.push(block(sub));
          } else { i++; arr.push(scalar(rest)); }
        }
        return arr;
      }
      const obj = {};
      while (i < lines.length && lines[i].ind === ind) {
        const km = keyRe.exec(lines[i].raw.trim()); if (!km) { i++; continue; }
        const key = scalar(km[1]), v = km[2]; i++;
        if (v === '|' || v === '>' || v === '|-' || v === '>-') { const parts = []; while (i < lines.length && lines[i].ind > ind) parts.push(lines[i++].raw.trim()); obj[key] = parts.join(v[0] === '|' ? '\n' : ' '); }
        else if (v === undefined || v === '') obj[key] = i < lines.length && lines[i].ind > ind ? block(lines[i].ind) : (i < lines.length && lines[i].ind === ind && /^-(\s|$)/.test(lines[i].raw.trim()) ? block(ind) : null);
        else obj[key] = scalar(v);
      }
      return obj;
    }
    try { return lines.length ? block(lines[0].ind) : {}; } catch { return {}; }
  }

  /* ---------- expressions ---------- */
  function lex(s) {
    const t = []; let i = 0;
    while (i < s.length) {
      const c = s[i];
      if (/\s/.test(c)) { i++; continue; }
      if (c === '"' || c === "'") { let j = i + 1, v = ''; while (j < s.length && s[j] !== c) { if (s[j] === '\\') j++; v += s[j++]; } t.push({ k: 'str', v }); i = j + 1; continue; }
      if (/\d/.test(c)) { const m = /^\d+(\.\d+)?/.exec(s.slice(i)); t.push({ k: 'num', v: Number(m[0]) }); i += m[0].length; continue; }
      if (/[A-Za-z_$]/.test(c)) { const m = /^[\w$]+/.exec(s.slice(i)); t.push({ k: 'id', v: m[0] }); i += m[0].length; continue; }
      const op = ['==', '!=', '>=', '<=', '&&', '||'].find(o => s.startsWith(o, i)) || c;
      t.push({ k: 'op', v: op }); i += op.length;
    }
    return t;
  }
  const PREC = { '||': 1, '&&': 2, '==': 3, '!=': 3, '>': 4, '<': 4, '>=': 4, '<=': 4, '+': 5, '-': 5, '*': 6, '/': 6, '%': 6 };
  function parseExpr(src) {
    const t = lex(src); let p = 0;
    const peek = () => t[p], eat = v => { if (t[p]?.v === v) { p++; return true; } return false; };
    function primary() {
      const x = t[p++]; if (!x) throw new Error('end');
      if (x.k === 'num' || x.k === 'str') return { lit: x.v };
      if (x.k === 'op' && x.v === '(') { const e = expr(0); eat(')'); return e; }
      if (x.k === 'op' && (x.v === '!' || x.v === '-')) return { un: x.v, a: post(primary()) };
      if (x.k === 'op' && x.v === '[') { const items = []; while (!eat(']')) { items.push(expr(0)); eat(','); if (p >= t.length) break; } return { arr: items }; }
      if (x.k === 'id') { if (x.v === 'true') return { lit: true }; if (x.v === 'false') return { lit: false }; if (x.v === 'null') return { lit: null }; return { id: x.v }; }
      throw new Error('bad token ' + x.v);
    }
    function post(e) {
      for (;;) {
        if (eat('.')) { const n = t[p++].v; e = { get: e, n }; }
        else if (peek()?.v === '(' ) { p++; const args = []; while (!eat(')')) { args.push(expr(0)); eat(','); if (p >= t.length) break; } e = { call: e, args }; }
        else if (eat('[')) { const k = expr(0); eat(']'); e = { idx: e, k }; }
        else return e;
      }
    }
    function expr(min) {
      let l = post(primary());
      for (;;) { const o = peek(); if (!o || o.k !== 'op' || !(o.v in PREC) || PREC[o.v] < min) return l; p++; l = { bin: o.v, l, r: expr(PREC[o.v] + 1) }; }
    }
    return expr(0);
  }
  const cache = new Map();
  const compile = s => { if (!cache.has(s)) { try { cache.set(s, parseExpr(String(s))); } catch { cache.set(s, { lit: null }); } } return cache.get(s); };

  /* ---------- values ---------- */
  const DUR = { y: 365 * 864e5, year: 365 * 864e5, years: 365 * 864e5, M: 30 * 864e5, month: 30 * 864e5, months: 30 * 864e5, w: 7 * 864e5, week: 7 * 864e5, weeks: 7 * 864e5, d: 864e5, day: 864e5, days: 864e5, h: 36e5, hour: 36e5, hours: 36e5, m: 6e4, minute: 6e4, minutes: 6e4 };
  const durMs = s => { const m = /^\s*(-?\d+)\s*([A-Za-z]+)\s*$/.exec(String(s)); return m && DUR[m[2]] ? Number(m[1]) * DUR[m[2]] : null; };
  const toDate = v => { if (v instanceof Date) return v; if (typeof v === 'string' && /^\d{4}-\d{2}-\d{2}/.test(v)) { const [y, mo, d] = v.slice(0, 10).split('-').map(Number); const dt = new Date(y, mo - 1, d); const tm = /T?(\d{2}):(\d{2})/.exec(v.slice(10)); if (tm) dt.setHours(+tm[1], +tm[2]); return dt; } if (typeof v === 'number') return new Date(v); return null; };
  const today = () => { const d = new Date(); d.setHours(0, 0, 0, 0); return d; };
  const cmp = (a, b) => { const da = a instanceof Date ? a : null, db = b instanceof Date ? b : null;
    if (da || db) { const x = toDate(a), y = toDate(b); return x && y ? x - y : NaN; }
    if (typeof a === 'number' || typeof b === 'number') return Number(a) - Number(b);
    return String(a ?? '').localeCompare(String(b ?? '')); };
  const eq = (a, b) => { if (a instanceof Date || b instanceof Date) return cmp(a, b) === 0; if (Array.isArray(a) && !Array.isArray(b)) return false; if (a && typeof a === 'object' && a.__link) return a.__link === (b?.__link ?? b); return String(a ?? '') === String(b ?? '') && (a == null) === (b == null); };
  const empty = v => v == null || v === '' || (Array.isArray(v) && !v.length);
  const asList = v => v == null ? [] : Array.isArray(v) ? v : [v];
  const strip = v => typeof v === 'string' ? v.replace(/^\[\[|\]\]$/g, '').split('|')[0].replace(/^#/, '') : v;

  function method(obj, n, args, ctx) {
    if (obj && obj.__file) { const f = obj.__file;
      if (n === 'inFolder') { const d = String(args[0] ?? '').replace(/\/+$/, ''); return f.folder === d || f.folder.startsWith(d + '/') || d === ''; }
      if (n === 'hasTag') return args.some(a => [...f.tags].some(t => t === String(a).replace(/^#/, '').toLowerCase() || t.startsWith(String(a).replace(/^#/, '').toLowerCase() + '/')));
      if (n === 'hasLink') return args.some(a => f.links.some(l => ctx.resolve(l) === ctx.resolve(strip(a?.__link ?? a)) && ctx.resolve(l)));
      if (n === 'hasProperty') return args.some(a => a in f.props);
      if (n === 'asLink') return { __link: f.path, label: args[0] };
      return null;
    }
    if (obj instanceof Date) {
      if (n === 'format') return fmtDate(obj, args[0]); if (n === 'date') { const d = new Date(obj); d.setHours(0, 0, 0, 0); return d; }
      if (n === 'relative') { const days = Math.round((toDate(obj) - today()) / 864e5); return days === 0 ? 'today' : days === 1 ? 'tomorrow' : days === -1 ? 'yesterday' : days > 0 ? `in ${days} days` : `${-days} days ago`; }
      if (n === 'isEmpty') return false;
    }
    if (Array.isArray(obj)) {
      const L = obj.map(strip);
      if (n === 'contains') return L.some(x => eq(x, strip(args[0])));
      if (n === 'containsAll') return args.every(a => L.some(x => eq(x, strip(a))));
      if (n === 'containsAny') return args.some(a => L.some(x => eq(x, strip(a))));
      if (n === 'isEmpty') return !obj.length; if (n === 'join') return obj.join(args[0] ?? ', ');
      if (n === 'unique') return [...new Set(obj)]; if (n === 'sort') return [...obj].sort(cmp); if (n === 'reverse') return [...obj].reverse(); if (n === 'flat') return obj.flat();
      if (n === 'slice') return obj.slice(...args);
    }
    if (typeof obj === 'string' || obj == null) {
      const s = obj ?? '';
      if (n === 'contains') return s.toLowerCase().includes(String(args[0] ?? '').toLowerCase()); if (n === 'containsAny') return args.some(a => s.includes(a)); if (n === 'containsAll') return args.every(a => s.includes(a));
      if (n === 'startsWith') return s.startsWith(args[0]); if (n === 'endsWith') return s.endsWith(args[0]); if (n === 'isEmpty') return empty(obj);
      if (n === 'lower') return s.toLowerCase(); if (n === 'upper') return s.toUpperCase(); if (n === 'title') return s.replace(/\b\w/g, c => c.toUpperCase()); if (n === 'trim') return s.trim();
      if (n === 'replace') return s.split(args[0]).join(args[1] ?? ''); if (n === 'split') return s.split(args[0]); if (n === 'slice') return s.slice(...args);
      if (n === 'format' || n === 'relative' || n === 'date') { const d = toDate(s); return d ? method(d, n, args, ctx) : s; }
    }
    if (typeof obj === 'number') { if (n === 'round') return args.length ? Number(obj.toFixed(args[0])) : Math.round(obj); if (n === 'toFixed') return obj.toFixed(args[0]); if (n === 'abs') return Math.abs(obj); if (n === 'isEmpty') return false; }
    if (typeof obj === 'boolean' && n === 'isEmpty') return false;
    return null;
  }
  function prop(obj, n, ctx) {
    if (obj && obj.__file) { const f = obj.__file;
      return { name: f.base, basename: f.name, path: f.path, folder: f.folder, ext: f.ext, tags: [...f.tags], links: f.links, mtime: f.mtime ? new Date(f.mtime) : null, ctime: f.ctime ? new Date(f.ctime) : (f.mtime ? new Date(f.mtime) : null), size: f.size ?? f.text?.length, properties: f.props, file: obj }[n]; }
    if (obj && obj.__note) return obj.__note[n];
    if (obj && obj.__formula) return ctx.formula(n);
    if (obj instanceof Date) return { year: obj.getFullYear(), month: obj.getMonth() + 1, day: obj.getDate(), hour: obj.getHours(), minute: obj.getMinutes() }[n];
    if (n === 'length' && (Array.isArray(obj) || typeof obj === 'string')) return obj.length;
    if (typeof obj === 'string' && ['year', 'month', 'day'].includes(n)) { const d = toDate(obj); return d ? prop(d, n, ctx) : null; }
    if (obj && typeof obj === 'object') return obj[n];
    return null;
  }
  function fmtDate(d, f) { d = toDate(d); if (!d) return ''; if (!f) return d.toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' });
    const z = (n, l = 2) => String(n).padStart(l, '0'), M = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'], W = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
    return f.replace(/YYYY|YY|MMMM|MMM|MM|M|DD|D|dddd|ddd|HH|H|mm/g, t => ({ YYYY: d.getFullYear(), YY: z(d.getFullYear() % 100), MMMM: M[d.getMonth()], MMM: M[d.getMonth()].slice(0, 3), MM: z(d.getMonth() + 1), M: d.getMonth() + 1, DD: z(d.getDate()), D: d.getDate(), dddd: W[d.getDay()], ddd: W[d.getDay()].slice(0, 3), HH: z(d.getHours()), H: d.getHours(), mm: z(d.getMinutes()) }[t])); }

  function ev(e, ctx) {
    if ('lit' in e) return e.lit;
    if (e.arr) return e.arr.map(x => ev(x, ctx));
    if (e.id) { const n = e.id;
      if (n === 'file') return { __file: ctx.f }; if (n === 'note') return { __note: ctx.f.props }; if (n === 'formula') return { __formula: 1 }; if (n === 'this') return { __file: ctx.thisFile || ctx.f };
      return ctx.f.props[n] ?? null; }
    if (e.un) { const v = ev(e.a, ctx); return e.un === '!' ? !v || empty(v) && v !== 0 && v !== true : -v; }
    if (e.bin) {
      const o = e.bin;
      if (o === '&&') return !!(ev(e.l, ctx) && ev(e.r, ctx)); if (o === '||') { const a = ev(e.l, ctx); return a || ev(e.r, ctx); }
      const a = ev(e.l, ctx), b = ev(e.r, ctx);
      if (o === '==') return eq(a, b); if (o === '!=') return !eq(a, b);
      if (o === '>') return cmp(a, b) > 0; if (o === '<') return cmp(a, b) < 0; if (o === '>=') return cmp(a, b) >= 0; if (o === '<=') return cmp(a, b) <= 0;
      if (o === '+' || o === '-') { const da = a instanceof Date ? a : null, ms = durMs(b);
        if (da && ms != null) return new Date(+da + (o === '+' ? ms : -ms));
        if (da && b instanceof Date && o === '-') return da - b;
        if (o === '+' && (typeof a === 'string' || typeof b === 'string')) return String(a ?? '') + String(b ?? '');
        return o === '+' ? Number(a) + Number(b) : Number(a) - Number(b); }
      if (o === '*') return a * b; if (o === '/') return a / b; if (o === '%') return a % b;
    }
    if (e.get) return prop(ev(e.get, ctx), e.n, ctx);
    if (e.idx) { const o = ev(e.idx, ctx), k = ev(e.k, ctx); return o == null ? null : o.__note ? o.__note[k] : o.__formula ? ctx.formula(k) : o[k]; }
    if (e.call) {
      const args = e.args.map(a => ev(a, ctx));
      if (e.call.id) { const n = e.call.id;
        if (n === 'today') return today(); if (n === 'now') return new Date(); if (n === 'date') return toDate(args[0]);
        if (n === 'if') return args[0] && !empty(args[0]) ? args[1] : args[2] ?? null; if (n === 'list') return asList(args[0]); if (n === 'number') return Number(args[0]);
        if (n === 'link') return { __link: strip(args[0]), label: args[1] }; if (n === 'min') return Math.min(...args); if (n === 'max') return Math.max(...args);
        if (n === 'duration') return durMs(args[0]); if (n === 'escapeHTML') return String(args[0] ?? '');
        return null; }
      if (e.call.get) return method(ev(e.call.get, ctx), e.call.n, args, ctx);
    }
    return null;
  }
  function test(filter, ctx) {
    if (filter == null) return true;
    if (typeof filter === 'string') { const v = ev(compile(filter), ctx); return !!v && !(Array.isArray(v) && !v.length); }
    if (Array.isArray(filter)) return filter.every(f => test(f, ctx));
    if (filter.and) return asList(filter.and).every(f => test(f, ctx));
    if (filter.or) return asList(filter.or).some(f => test(f, ctx));
    if (filter.not) return !asList(filter.not).some(f => test(f, ctx));
    return true;
  }

  /* run a view: returns {columns:[{id,label}], groups:[{key, rows:[{file, cells:[value]}]}]} */
  function run(baseText, viewName, files, opts) {
    const base = yaml(baseText) || {}, views = asList(base.views);
    const view = views.find(v => v?.name === viewName) || views[0] || { type: 'table' };
    const formulas = base.formulas || {}, propsCfg = base.properties || {};
    const rows = [];
    for (const f of files) {
      const fcache = {}; const ctx = { f, resolve: opts.resolve, thisFile: opts.thisFile, formula: n => { if (n in fcache) return fcache[n]; fcache[n] = null; return fcache[n] = formulas[n] != null ? ev(compile(formulas[n]), ctx) : null; } };
      if (!test(base.filters, ctx) || !test(view.filters, ctx)) continue;
      rows.push(ctx);
    }
    const ids = asList(view.order).length ? asList(view.order) : ['file.name'];
    const get = (ctx, id) => { id = String(id); if (id.startsWith('formula.')) return ctx.formula(id.slice(8)); if (id.startsWith('note.')) return ctx.f.props[id.slice(5)]; if (id.startsWith('file.')) return prop({ __file: ctx.f }, id.slice(5), ctx); return ctx.f.props[id]; };
    const sorts = asList(view.sort);
    if (sorts.length) rows.sort((a, b) => { for (const s of sorts) { const x = get(a, s.property), y = get(b, s.property); if (empty(x) && empty(y)) continue; if (empty(x)) return 1; if (empty(y)) return -1; const c = cmp(x, y); if (c) return String(s.direction).toUpperCase() === 'DESC' ? -c : c; } return 0; });
    else rows.sort((a, b) => a.f.name.localeCompare(b.f.name));
    const lim = Number(view.limit) || 0, used = lim ? rows.slice(0, lim) : rows;
    const label = id => propsCfg[id]?.displayName || String(id).replace(/^(note|formula|file)\./, '').replace(/^name$/, 'Name');
    const cols = ids.map(id => ({ id: String(id), label: label(id) }));
    const g = view.groupBy, groups = new Map();
    for (const r of used) { const k = g ? get(r, g.property ?? g) : ''; const key = Array.isArray(k) ? k.join(', ') : k instanceof Date ? fmtDate(k) : String(k ?? ''); if (!groups.has(key)) groups.set(key, []); groups.get(key).push({ file: r.f, cells: cols.map(c => get(r, c.id)) }); }
    let gl = [...groups].map(([key, rows]) => ({ key, rows }));
    if (g) { gl.sort((a, b) => cmp(a.key, b.key)); if (String(g.direction).toUpperCase() === 'DESC') gl.reverse(); }
    return { name: view.name || '', type: view.type || 'table', columns: cols, groups: gl, count: used.length };
  }

  return { yaml, run, fmtDate, toDate, strip };
})();
