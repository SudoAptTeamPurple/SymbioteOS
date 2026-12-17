const KINDS = { link: 'Link', quote: 'Quote', note: 'Quick note', audio: 'Audio note' };
const DESTS = ['0.Inbox', 'Clippings'];
let kind = 'link', dest = '0.Inbox';
const BODYL = { link: 'Why it matters', quote: 'Your thoughts', note: 'Note', audio: 'What it\'s about (or a rough transcript)' };
function drawForm() {
  $('kind').innerHTML = Object.entries(KINDS).map(([k, l]) => `<button type="button" class="chip" role="tab" data-k="${k}" aria-pressed="${k === kind}">${l}</button>`).join('');
  document.querySelectorAll('#f [data-k]').forEach(el => el.hidden = !el.dataset.k.split(' ').includes(kind));
  $('dest').innerHTML = DESTS.map(d => `<button type="button" class="chip" data-d="${d}" aria-pressed="${d === dest}">${d}</button>`).join('');
  $('bodyl').textContent = BODYL[kind];
}
$('kind').onclick = e => { const b = e.target.closest('button'); if (b) { kind = b.dataset.k; dest = kind === 'note' ? '0.Inbox' : dest; drawForm(); } };
$('dest').onclick = e => { const b = e.target.closest('button'); if (b) { dest = b.dataset.d; drawForm(); } };
document.addEventListener('dragover', e => e.preventDefault());
document.addEventListener('drop', e => { const u = e.dataTransfer.getData('text/uri-list') || e.dataTransfer.getData('text/plain'); const f = e.dataTransfer.files?.[0];
  e.preventDefault(); if (f && /^audio\//.test(f.type)) { kind = 'audio'; drawForm(); const dt = new DataTransfer(); dt.items.add(f); $('audio').files = dt.files; } else if (/^https?:\/\//.test(u)) { kind = 'link'; drawForm(); $('url').value = u.trim(); $('ttl').focus(); } });
const q = s => '"' + String(s).replace(/\\/g, '\\\\').replace(/"/g, '\\"') + '"';
function front(o, tags) {
  let s = '---\n'; for (const [k, v] of Object.entries(o)) if (v) s += `${k}: ${k === 'created' ? v : q(v)}\n`;
  s += 'tags:\n' + tags.map(t => '  - ' + q(t)).join('\n') + '\n---\n'; return s;
}
const b64 = f => new Promise((ok, no) => { const r = new FileReader(); r.onload = () => ok(String(r.result).split(',')[1]); r.onerror = () => no(r.error); r.readAsDataURL(f); });
$('f').onsubmit = async e => {
  e.preventDefault();
  const url = $('url').value.trim(), quote = $('quote').value.trim(), by = $('by').value.trim(), body = $('body').value.trim();
  const tags = $('tags').value.split(',').map(t => t.trim().replace(/^#/, '')).filter(Boolean);
  let ttl = $('ttl').value.trim();
  try {
    if (kind === 'link' && !/^https?:\/\/\S+$/.test(url)) return toast('Add a link that starts with https://');
    if (kind === 'quote' && !quote) return toast('Paste the quote first.');
    if (kind === 'note' && !ttl && !body) return toast('Write something first.');
    const now = new Date();
    if (kind === 'audio') {
      const f = $('audio').files?.[0]; if (!f) return toast('Pick an audio file.');
      const ext = (f.name.match(/\.[a-z0-9]+$/i)?.[0] || '.m4a').toLowerCase();
      ttl = ttl || f.name.replace(/\.[^.]+$/, '');
      const ap = await Vault.uniquePath('Audio Notes/' + safeName(ttl) + ext); const base = ap.split('/').pop().replace(/\.[^.]+$/, '');
      $('save').disabled = true; $('last').textContent = 'Copying audio…';
      await Vault.writeBinary(ap, await b64(f));
      const np = 'Audio Notes/' + base + '.md';
      await Vault.create(np, front({ title: base, created: ymd(now), type: 'audio-note', audio: ap.split('/').pop(), status: 'inbox' }, ['audio', 'inbox', ...tags]) + `\n# ${base}\n\n![[${ap.split('/').pop()}]]\n\n## Summary\n${body || '- '}\n\n## Transcript\n- \n`);
      done(np); return;
    }
    if (!ttl) ttl = kind === 'link' ? url.replace(/^https?:\/\/(www\.)?/, '').split(/[/?#]/)[0] + ' ' + ymd(now) : kind === 'quote' ? (by ? 'Quote - ' + by : quote.split(/\s+/).slice(0, 7).join(' ')) : body.split('\n')[0].slice(0, 60);
    const p = await Vault.uniquePath(dest + '/' + safeName(ttl) + '.md');
    const tg = [dest === 'Clippings' ? 'clippings' : 'inbox', ...tags];
    let md = front({ title: ttl, source: url, author: by, created: ymd(now), type: kind === 'link' ? 'clipping' : kind }, tg) + '\n';
    if (kind === 'quote') md += quote.split('\n').map(l => '> ' + l).join('\n') + (by ? `\n> — ${by}` : '') + '\n\n';
    if (kind === 'link') md += `[${ttl}](${url})\n\n`;
    if (body) md += body + '\n';
    await Vault.create(p, md); done(p);
  } catch (er) { toast('Couldn\'t save: ' + er.message); $('save').disabled = false; }
};
function done(p) {
  ['url', 'quote', 'by', 'body', 'ttl', 'tags', 'audio'].forEach(id => $(id).value = '');
  $('save').disabled = false; $('last').textContent = 'Saved ' + p + (Vault.live ? '' : ' (preview only)'); toast('Saved'); list();
}
async function folders() {
  const top = (await Vault.list('')).filter(e => e.isDirectory && e.name !== 'SymbioteOS-AD').map(e => e.name);
  for (const f of ['Clippings', '4.Knowledge', '7.Archive']) if (!top.includes(f)) top.push(f);
  return top.sort();
}
async function list() {
  const dirs = ['0.Inbox', ...($('showclip').checked ? ['Clippings'] : [])], items = [];
  for (const d of dirs) for (const p of await Vault.walk(d, '.md', 1)) items.push({ p, t: await Vault.read(p) });
  for (const p of await Vault.walk('Audio Notes', '.md', 0)) { const t = await Vault.read(p); if (/^status:\s*"?inbox"?\s*$/m.test(t || '')) items.push({ p, t, audio: true }); }
  const fl = await folders(), today = parseYmd(ymd());
  let oldest = 0;
  const rows = items.map((x, i) => { const f = frontmatter(x.t || ''); const c = /^\d{4}-\d\d-\d\d/.test(f.created || '') ? f.created.slice(0, 10) : '';
    const age = c ? Math.round((today - parseYmd(c)) / 864e5) : 0; if (!x.p.startsWith('Clippings/')) oldest = Math.max(oldest, age);
    const prev = stripFront(x.t || '').replace(/^#.*$/m, '').trim().slice(0, 240); const here = x.p.split('/')[0];
    return `<div class="item"><div class="t"><span class="kindtag">${esc(x.audio ? 'audio' : f.type || 'note')}</span>${esc(f.title || x.p.split('/').pop().replace(/\.md$/, ''))}</div>
     <div class="m">${esc(x.p)}${c ? ' · ' + esc(c) : ''}${f.source ? ' · ' + esc(f.source) : ''}</div><div class="p">${esc(prev)}</div>
     <div class="acts">${x.audio ? `<button data-a="sorted" data-i="${i}">Mark sorted</button>` : `<select data-i="${i}" aria-label="Move to folder"><option value="">Move to…</option>${fl.filter(d => d !== here).map(d => `<option>${esc(d)}</option>`).join('')}</select><button data-a="move" data-i="${i}">Move</button>`}
     ${Vault.live ? `<button class="ghost" data-a="open" data-i="${i}">Open</button>` : ''}</div></div>`; });
  $('n').textContent = items.filter(x => !x.p.startsWith('Clippings/')).length; $('old').textContent = oldest || '0';
  $('list').innerHTML = rows.join('') || '<div class="empty">Inbox zero. Nothing waiting to be sorted.</div>';
  $('list').onclick = async e => { const b = e.target.closest('button'); if (!b) return; const x = items[+b.dataset.i];
    try {
      if (b.dataset.a === 'open') { await Vault.dk.shell.openPath(Vault.abs(x.p)); return; }
      if (b.dataset.a === 'sorted') { const ln = x.t.split('\n'), i = ln.findIndex(l => /^status:\s*"?inbox"?\s*$/.test(l)); await Vault.replaceLine(x.p, i, ln[i], 'status: sorted'); toast('Marked sorted'); return list(); }
      const to = b.parentElement.querySelector('select').value; if (!to) return toast('Pick a folder first.');
      const np = to + '/' + x.p.split('/').pop(); await Vault.move(x.p, np); toast('Moved to ' + to); list();
    } catch (er) { toast(er.message); } };
}
$('showclip').onchange = list;
drawForm();
refreshOnFocus(list);
boot({ sample: SAMPLE, ready: list, iconName: 'clipper' });
