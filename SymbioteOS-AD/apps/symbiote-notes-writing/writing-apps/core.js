// Shared vault core for the Small Business Vault writing apps. No network calls: everything is local files.
const $ = id => document.getElementById(id);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const pad = n => String(n).padStart(2, '0');
const ymd = (d = new Date()) => d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate());
const hm = (d = new Date()) => pad(d.getHours()) + ':' + pad(d.getMinutes());
const parseYmd = s => { const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d); };
const safeName = s => String(s).replace(/[\\/:*?"<>|#^\[\]]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 80) || 'Untitled';
let toastT;
function toast(m) { const t = $('toast'); t.textContent = m; t.hidden = false; clearTimeout(toastT); toastT = setTimeout(() => t.hidden = true, 4200); }

// Inside Symbiote Hypha the apps run in a frame and borrow its desktop access.
const EMB = (() => { try { return window.parent !== window && !!window.parent.document; } catch { return false; } })();
if (EMB) document.documentElement.classList.add('emb');
const VAULT_DEFAULT = '/home/user/Writing';
const Vault = {
  live: false, dk: null, root: VAULT_DEFAULT, mem: {},
  abs(rel) { return this.root.replace(/\/+$/, '') + (rel ? '/' + rel.replace(/^\/+/, '') : ''); },
  dirOf(rel) { const i = rel.lastIndexOf('/'); return i < 0 ? '' : rel.slice(0, i); },
  async read(rel) {
    if (!this.live) return rel in this.mem ? this.mem[rel] : null;
    try { return await this.dk.fs.readFile(this.abs(rel), 'utf8'); } catch (e) { if (String(e.message).startsWith('ENOENT')) return null; throw e; }
  },
  async exists(rel) {
    if (!this.live) return rel in this.mem || Object.keys(this.mem).some(k => k.startsWith(rel + '/')) || (this.mem.__dirs || []).includes(rel);
    return this.dk.fs.exists(this.abs(rel));
  },
  async list(dir) {
    if (!this.live) {
      const pre = dir ? dir + '/' : '', seen = new Map();
      for (const k of [...Object.keys(this.mem).filter(k => k !== '__dirs'), ...(this.mem.__dirs || [])]) {
        if (!k.startsWith(pre)) continue; const rest = k.slice(pre.length); if (!rest) continue;
        const [first, ...more] = rest.split('/');
        const isDir = more.length > 0 || (this.mem.__dirs || []).includes(k);
        if (!seen.has(first) || isDir) seen.set(first, { name: first, isFile: !isDir, isDirectory: isDir });
      }
      return [...seen.values()];
    }
    try { return (await this.dk.fs.readdir(this.abs(dir))).filter(e => !e.name.startsWith('.')); } catch { return []; }
  },
  async walk(dir, ext = '.md', depth = 6) {
    const out = [];
    for (const e of await this.list(dir)) {
      const rel = dir ? dir + '/' + e.name : e.name;
      if (e.isDirectory && depth > 0) out.push(...await this.walk(rel, ext, depth - 1));
      else if (e.isFile && (!ext || e.name.toLowerCase().endsWith(ext))) out.push(rel);
    }
    return out;
  },
  async mkdir(rel) {
    if (!this.live) { (this.mem.__dirs ||= []).includes(rel) || this.mem.__dirs.push(rel); return; }
    await this.dk.fs.mkdir(this.abs(rel), { recursive: true });
  },
  // Creates a new note. Never replaces an existing file.
  async create(rel, text) {
    if (await this.exists(rel)) throw new Error('EEXIST: ' + rel + ' already exists');
    const d = this.dirOf(rel); if (d) await this.mkdir(d);
    if (!this.live) { this.mem[rel] = text; return; }
    await this.dk.fs.writeFile(this.abs(rel), text, 'utf8');
  },
  // Adds text to the end of a note (creating it if missing). Existing text is untouched.
  async append(rel, text) {
    const cur = await this.read(rel);
    if (cur === null) return this.create(rel, text);
    const sep = cur.endsWith('\n') ? '' : '\n';
    if (!this.live) { this.mem[rel] = cur + sep + text; return; }
    await this.dk.fs.appendFile(this.abs(rel), sep + text, 'utf8');
  },
  // Changes one line, only if it still reads exactly as expected (so edits made elsewhere are never overwritten).
  async replaceLine(rel, idx, oldLine, newLine) {
    const cur = await this.read(rel); if (cur === null) throw new Error('That note is gone: ' + rel);
    const lines = cur.split('\n');
    if (lines[idx] !== oldLine) throw new Error('The note changed since it was loaded. Reload and try again.');
    lines[idx] = newLine; const txt = lines.join('\n');
    if (!this.live) { this.mem[rel] = txt; return txt; }
    await this.dk.fs.writeFile(this.abs(rel), txt, 'utf8'); return txt;
  },
  // Moves a note. Refuses to replace anything already at the destination.
  async move(a, b) {
    if (await this.exists(b)) throw new Error('EEXIST: ' + b + ' already exists');
    const d = this.dirOf(b); if (d) await this.mkdir(d);
    if (!this.live) { this.mem[b] = this.mem[a]; delete this.mem[a]; return; }
    await this.dk.fs.rename(this.abs(a), this.abs(b));
  },
  async writeBinary(rel, b64) {
    if (await this.exists(rel)) throw new Error('EEXIST: ' + rel + ' already exists');
    const d = this.dirOf(rel); if (d) await this.mkdir(d);
    if (!this.live) { this.mem[rel] = '(audio file)'; return; }
    await this.dk.fs.writeFile(this.abs(rel), b64, 'base64');
  },
  async uniquePath(rel) {
    if (!await this.exists(rel)) return rel;
    const dot = rel.lastIndexOf('.'), base = rel.slice(0, dot), ext = rel.slice(dot);
    for (let i = 2; i < 200; i++) { const p = base + ' ' + i + ext; if (!await this.exists(p)) return p; }
    throw new Error('Too many notes with that name');
  },
};

// Parse "- [ ] task" lines with their headings and line numbers.
function parseTasks(text) {
  const out = []; let h2 = '', h3 = '';
  text.split('\n').forEach((l, i) => {
    let m;
    if ((m = l.match(/^##\s+(.*)/)) && !l.startsWith('###')) { h2 = m[1].trim(); h3 = ''; return; }
    if ((m = l.match(/^###\s+(.*)/))) { h3 = m[1].trim(); return; }
    if ((m = l.match(/^(\s*)[-*+]\s+\[([ xX?\/-])\]\s?(.*)$/))) out.push({ line: i, raw: l, indent: m[1].length, done: /[xX]/.test(m[2]), mark: m[2], text: m[3], h2, h3 });
  });
  return out;
}
const toggleLine = (raw, done) => raw.replace(/\[([ xX?\/-])\]/, done ? '[x]' : '[ ]');
// Inline Markdown to safe HTML: bold, code, [[links]] shown as text. Input is escaped first.
function inl(s) {
  return esc(s).replace(/\*\*(.+?)\*\*/g, '<b>$1</b>').replace(/`([^`]+)`/g, '<code>$1</code>')
    .replace(/\[\[([^\]|#]+)(?:#[^\]|]*)?(?:\\?\|([^\]]+))?\]\]/g, (_, a, b) => '<u>' + (b || a.split('/').pop()) + '</u>');
}
function stripFront(text) { return text.replace(/^---\n[\s\S]*?\n---\n?/, ''); }
function frontmatter(text) {
  const m = text.match(/^---\n([\s\S]*?)\n---/); const o = {};
  if (m) for (const l of m[1].split('\n')) { const k = l.match(/^([\w-]+):\s*(.*)$/); if (k) o[k[1]] = k[2].replace(/^["']|["']$/g, ''); }
  return o;
}

// Boot: install button outside the app, vault folder access inside it.
async function boot(cfg) {
  const banner = (html, btn, fn) => { $('banner').hidden = false; $('bmsg').innerHTML = html; const b = $('bbtn'); b.hidden = !btn; if (btn) { b.textContent = btn; b.onclick = fn; } };
  const hide = () => $('banner').hidden = true;
  const showRoot = () => { $('vpath').textContent = Vault.live ? Vault.root : 'sample vault (preview)'; };
  $('vchange').onclick = () => { $('vform').hidden = !$('vform').hidden; $('vinput').value = Vault.root; };
  $('vform').onsubmit = async e => { e.preventDefault(); const v = $('vinput').value.trim(); if (!v) return; Vault.root = v; try { localStorage.setItem('gun.vault', v); } catch { } $('vform').hidden = true; if (Vault.dk?.fs) await open(); };
  let dk = null; if (EMB) dk = window.parent.__sosDk || null; else { try { dk = await claude.use('desktop'); } catch { } }
  Vault.dk = dk;
  if (cfg.iconName) { const hi = $('hicon'); if (hi) hi.getContext('2d').drawImage(orchidIcon(cfg.iconName, 128), 0, 0, hi.width, hi.height); }
  if (!EMB && dk?.app && cfg.iconName) dk.app.dock.setIcon(orchidIcon(cfg.iconName).toDataURL('image/png')).catch(() => { });
  async function open() {
    try {
      const st = await dk.fs.stat(Vault.root);
      if (!st.isDirectory) throw new Error('That path is a file, not a folder.');
      Vault.live = true; hide(); showRoot(); await cfg.ready();
    } catch (e) {
      // The vault folder may have moved (its folders can sit straight in the home folder): look there before giving up.
      if (!open.tried && /ENOENT/.test(String(e.message || e))) {
        open.tried = true;
        try {
          const home = await dk.os.homedir();
          for (const c of [home + '/Writing']) {
            if (c !== Vault.root && await dk.fs.exists(c)) { Vault.root = c; try { localStorage.setItem('gun.vault', c); } catch { } return open(); }
          }
        } catch { }
      }
      Vault.live = false; showRoot();
      const m = String(e.message || e);
      if (m.startsWith('EPERM')) banner('This app needs permission to read and write your vault folder.', 'Allow folder access', async () => { try { await dk.permissions.request(['full-access']); } catch { } open(); });
      else banner('Couldn\'t open <code>' + esc(Vault.root) + '</code>: ' + esc(m) + '. Use <b>Change</b> to pick the vault folder.', 'Try again', open);
    }
  }
  if (dk?.fs) {
    try { Vault.root = localStorage.getItem('gun.vault') || VAULT_DEFAULT; } catch { }
    showRoot();
    let st = 'prompt'; try { st = await dk.permissions.state('full-access'); } catch { }
    if (st === 'granted') return open();
    banner('Open your Writing vault to start. Notes are only added to, never deleted.', 'Open vault', open);
    return;
  }
  // Browser preview: a small sample vault kept in memory.
  Vault.mem = JSON.parse(JSON.stringify(cfg.sample || {})); showRoot(); $('vchange').hidden = true;
  await cfg.ready();
  if (EMB) return banner('Preview with sample notes; nothing is saved. Open Small Business Vault Notes as the installed app to use your real vault.');
  const st = await dk?.install?.state().catch(() => 'unavailable');
  const pre = 'Preview with sample notes; nothing is saved. ';
  if (st === 'available') banner(pre + 'Install it to work on your real vault.', 'Install as app', async () => {
    let r; try { r = await dk.install.request(); } catch (e) { r = 'failed: ' + (e.message || e); }
    banner(pre + ({ installed: 'Installing. Look for it in your apps.', cancelled: 'Install cancelled.' }[r] || 'Install answered: ' + esc(r) + '. Try Install as app from this artifact\'s menu in the Claude desktop app.'), r === 'installed' ? null : 'Install as app', $('bbtn').onclick);
  });
  else if (st === 'installed' && dk.install.open) banner(pre + 'It\'s installed on this computer.', 'Open app', () => dk.install.open().catch(() => { }));
  else banner(pre + 'Install it from the Claude desktop app to work on your real vault.');
}
function refreshOnFocus(fn) { let last = 0; window.addEventListener('focus', () => { if (Vault.live && Date.now() - last > 3000) { last = Date.now(); fn(); } }); }

// ---- Writing helpers ----
const words = t => (stripFront(t).replace(/```[\s\S]*?```/g, ' ').replace(/%%[\s\S]*?%%/g, ' ').replace(/!?\[\[([^\]|]*\|)?([^\]]*)\]\]/g, '$2').replace(/[#>*_`~\-\[\]()|]/g, ' ').match(/[\p{L}\p{N}'’]+/gu) || []).length;
const baseName = p => p.split('/').pop().replace(/\.md$/i, '');
const fmt = n => n.toLocaleString();
const pick = (k, d) => { try { const v = localStorage.getItem('gun.' + k); return v == null ? d : JSON.parse(v); } catch { return d; } };
const keep = (k, v) => { try { localStorage.setItem('gun.' + k, JSON.stringify(v)); } catch { } };
async function topFolders() { return (await Vault.list('')).filter(e => e.isDirectory).map(e => e.name).sort((a, b) => a.localeCompare(b, undefined, { numeric: true })); }
async function subFolders(dir, depth = 3) {
  const out = []; for (const e of await Vault.list(dir)) { if (!e.isDirectory) continue; const r = dir ? dir + '/' + e.name : e.name; out.push(r); if (depth > 1) out.push(...await subFolders(r, depth - 1)); }
  return out;
}
// A select of folders, remembered per app. Calls onChange(folder) now and on every change.
async function folderPicker(sel, key, onChange, opts = {}) {
  const list = opts.deep ? await subFolders('', opts.depth || 3) : await topFolders();
  const all = opts.allowRoot ? ['', ...list] : list;
  let cur = pick(key, null); if (cur === null || !all.includes(cur)) cur = [].concat(opts.prefer || []).map(f => all.find(f)).find(x => x !== undefined) ?? all[0] ?? '';
  $(sel).innerHTML = all.map(f => `<option value="${esc(f)}" ${f === cur ? 'selected' : ''}>${esc(f || '(whole vault)')}</option>`).join('') || '<option value="">(no folders yet)</option>';
  $(sel).onchange = () => { keep(key, $(sel).value); onChange($(sel).value); };
  return onChange(cur);
}
// Rewrites a file this app owns, only if it still reads as when it was loaded.
async function rewriteOwned(rel, expected, text) {
  const cur = await Vault.read(rel);
  if (cur !== null && expected !== undefined && cur !== expected) throw new Error('That file changed since it was loaded. Reload and try again.');
  if (cur === null) return Vault.create(rel, text);
  if (!Vault.live) { Vault.mem[rel] = text; return; }
  await Vault.dk.fs.writeFile(Vault.abs(rel), text, 'utf8');
}
async function dailyDir() { return (await Vault.exists('5.Journal/Daily')) ? '5.Journal/Daily' : 'Daily'; }
// Front matter with lists: "key: [a, b]" and "key:\n  - a" both give arrays.
function yaml(text) {
  const m = text.match(/^---\r?\n([\s\S]*?)\r?\n---/); const o = {}; if (!m) return o; let last = null;
  for (const l of m[1].split(/\r?\n/)) {
    let k;
    if ((k = l.match(/^([\w-]+):\s*(.*)$/))) { last = k[1]; let v = k[2].trim(); if (/^\[.*\]$/.test(v)) o[last] = v.slice(1, -1).split(',').map(x => x.trim().replace(/^["']|["']$/g, '')).filter(Boolean); else o[last] = v.replace(/^["']|["']$/g, ''); }
    else if (last && (k = l.match(/^\s+-\s*(.*)$/))) { if (!Array.isArray(o[last])) o[last] = o[last] ? [o[last]] : []; o[last].push(k[1].trim().replace(/^["']|["']$/g, '')); }
  }
  return o;
}
const asList = v => Array.isArray(v) ? v : v ? [v] : [];
const NUMW = { one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, eleven: 11, twelve: 12, thirteen: 13, fourteen: 14, fifteen: 15, sixteen: 16, seventeen: 17, eighteen: 18, nineteen: 19, twenty: 20, 'twenty-one': 21, 'twenty-two': 22, 'twenty-three': 23, 'twenty-four': 24, 'twenty-five': 25, thirty: 30 };
// Chapter number from a name like "Chapter Seven — Scene 3" or "Ch. 5"; Infinity when none.
function chapterNo(name) { const m = name.match(/\b(?:chapter|ch\.?)\s+([\w-]+)/i); if (!m) return Infinity; const w = m[1].toLowerCase(); return /^\d+$/.test(w) ? +w : NUMW[w] ?? Infinity; }
function sceneNo(name) { const m = name.match(/\bscene\s+(\d+)([a-z]?)/i); return m ? +m[1] + (m[2] ? (m[2].charCodeAt(0) - 96) / 10 : 0) : 0; }
