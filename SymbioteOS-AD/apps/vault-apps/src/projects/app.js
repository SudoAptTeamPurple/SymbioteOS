const PROJ = '1.Home/Projects.md';
let ics = null, icsName = '';
const LSP = 'symbioteos.icspath';
const CAT = { BUILD: 'build', SHIP: 'ship', DEADLINE: 'deadline', REVIEW: 'review' };
// Archived chapters (e.g. "## 12. Chapter archive") are history, not live work: ignore them.
const live = t => { const i = (t || '').search(/^#{1,2}\s.*\barchive/im); return i < 0 ? (t || '') : t.slice(0, i); };
const linkName = s => (s.match(/\[\[([^\]|#]+)/) || [])[1]?.trim();
function parseProjects(t) {
  const out = []; let hdr = null;
  for (const l of t.split('\n')) {
    if (!/^\s*\|/.test(l)) { hdr = null; continue; }
    const c = l.trim().replace(/^\||\|$/g, '').split(/(?<!\\)\|/).map(x => x.trim());
    if (c.every(x => /^:?-+:?$/.test(x))) continue;
    if (!hdr) { hdr = c.map(x => x.toLowerCase()); if (hdr.some(h => /project/.test(h))) continue; hdr = ['project', 'location', 'status', 'vault mirror']; }
    const g = k => c[hdr.findIndex(h => h.includes(k))] || '';
    if (g('project')) out.push({ name: g('project'), loc: g('location'), status: g('status'), mirror: g('mirror') });
  }
  return out;
}
function parseIcs(t) {
  const lines = t.replace(/\r\n[ \t]/g, '').split(/\r?\n/), out = []; let e = null;
  const un = s => s.replace(/\\n/gi, ' ').replace(/\\([,;\\])/g, '$1');
  for (const l of lines) {
    if (l === 'BEGIN:VEVENT') e = {}; else if (l === 'END:VEVENT') { if (e.d) out.push(e); e = null; }
    else if (e) { const i = l.indexOf(':'); const k = l.slice(0, i).split(';')[0], v = l.slice(i + 1);
      if (k === 'DTSTART') { const m = v.match(/(\d{4})(\d\d)(\d\d)(?:T(\d\d)(\d\d))?/); if (m) { e.d = `${m[1]}-${m[2]}-${m[3]}`; e.t = m[4] ? m[4] + ':' + m[5] : ''; } }
      if (k === 'SUMMARY') { let s = un(v); e.done = s.startsWith('✓'); s = s.replace(/^✓\s*/, ''); const m = s.match(/([A-Z]+)\s+—\s+(.*)$/); e.cat = m && CAT[m[1]] || 'other'; e.title = m ? m[2] : s; }
      if (k === 'DESCRIPTION') e.desc = un(v); }
  }
  return out.sort((a, b) => (a.d + a.t).localeCompare(b.d + b.t));
}
async function loadIcs() {
  if (!Vault.live) { ics = parseIcs(Vault.mem.__ics || ''); icsName = 'sample calendar'; return; }
  let p; try { p = localStorage.getItem(LSP); } catch { }
  const home = await Vault.dk.os.homedir().catch(() => '');
  const tries = p ? [p] : ['Downloads/symbioteos-projects.ics', 'Downloads/symbioteos-projects (1).ics', 'symbioteos-projects.ics'].map(x => home + '/' + x).concat([Vault.abs('symbioteos-projects.ics')]);
  let best = null;
  for (const f of tries) { try { const s = await Vault.dk.fs.stat(f); if (!best || s.mtimeMs > best.m) best = { f, m: s.mtimeMs }; } catch { } }
  $('icsp').value = p || best?.f || home + '/Downloads/symbioteos-projects.ics';
  if (!best) { ics = ics && icsName.startsWith('picked') ? ics : null; return; }
  ics = parseIcs(await Vault.dk.fs.readFile(best.f, 'utf8')); icsName = best.f + ' (exported ' + new Date(best.m).toLocaleDateString() + ')';
}
async function findNote(name) {
  if (!name) return null; const all = await Vault.walk('');
  const hits = all.filter(p => p.split('/').pop().replace(/\.md$/, '').toLowerCase() === name.toLowerCase() || p.toLowerCase() === (name + '.md').toLowerCase());
  return hits.find(p => !p.startsWith('SymbioteOS-AD/') && !p.startsWith('7.Archive/')) || hits[0] || null;
}
function blockers(t, path) {
  const out = [];
  t.split('\n').forEach(l => { if (/^\s*[-*]\s+\[[xX]\]/.test(l)) return;
    if (/blocked|blocker|waiting on|⏸️|on hold/i.test(l) && /^\s*[-*]/.test(l)) out.push({ text: l.replace(/^\s*[-*]\s+(\[.\]\s*)?/, '').replace(/^\|\s*/, '').trim(), path }); });
  return out;
}
async function load() {
  const t = await Vault.read(PROJ);
  await loadIcs().catch(e => { ics = null; icsName = 'unreadable: ' + e.message; });
  $('icsst').textContent = ics ? `Using ${icsName}: ${ics.length} items.` : 'No calendar file found yet.';
  $('src').textContent = `Reads ${PROJ}, each project's mirror note and notes that name it as their project. Nothing here changes your notes.`;
  if (t === null) { $('cards').innerHTML = '<div class="empty">No Projects note found at 1.Home/Projects.md.</div>'; return; }
  const projs = parseProjects(t); const all = (await Vault.walk('')).filter(p => !p.startsWith('SymbioteOS-AD/') && !p.startsWith('7.Archive/'));
  // Notes that declare `project: "[[X]]"` in front matter.
  const linked = [];
  for (const p of all) { const x = await Vault.read(p); const f = x && frontmatter(x); if (f?.project) linked.push({ p, proj: linkName(f.project) || f.project, t: x }); }
  const today = ymd(); let tOpen = 0; const allBlk = [];
  for (const pr of projs) {
    const mname = linkName(pr.mirror); pr.notes = [];
    const mp = await findNote(mname); if (mp) pr.notes.push({ p: mp, t: live(await Vault.read(mp)) });
    const key0 = pr.name.toLowerCase().split(/[\s(]/)[0];
    for (const l of linked) if (l.proj && (l.proj === mname || l.proj.toLowerCase() === pr.name.toLowerCase() || l.proj.toLowerCase().split(/\s/)[0] === key0) && !pr.notes.some(n => n.p === l.p)) pr.notes.push({ ...l, t: live(l.t) });
    pr.tasks = pr.notes.flatMap(n => parseTasks(n.t || '').map(x => ({ ...x, p: n.p })));
    pr.open = pr.tasks.filter(x => !x.done && x.text.trim()); tOpen += pr.open.length;
    pr.blk = pr.notes.flatMap(n => blockers(n.t || '', n.p)); allBlk.push(...pr.blk.map(b => ({ ...b, proj: pr.name })));
    const key = pr.name.split(/[\s(]/)[0].toLowerCase();
    pr.ev = (ics || []).filter(e => !e.done && e.d >= today && (e.title.toLowerCase().includes(key) || (mname && e.title.toLowerCase().includes(mname.toLowerCase()))));
  }
  const up = (ics || []).filter(e => !e.done && e.d >= today), late = (ics || []).filter(e => !e.done && e.d < today);
  const nd = up.find(e => e.cat === 'deadline');
  if (nd) { const n = Math.round((parseYmd(nd.d) - parseYmd(today)) / 864e5); $('ndays').textContent = n === 0 ? 'Today' : n + (n === 1 ? ' day' : ' days'); $('ndt').textContent = nd.title + ' · ' + parseYmd(nd.d).toLocaleDateString(undefined, { weekday: 'short', day: 'numeric', month: 'short' }); }
  else { $('ndays').textContent = '–'; $('ndt').textContent = ics ? 'No upcoming deadlines in the calendar.' : 'Export the SymbioteOS calendar to see deadlines.'; }
  const st = [['Projects', projs.length], ['Open tasks', tOpen], ['Blockers', allBlk.length, allBlk.length], ['Overdue', late.length, late.length], ['Next 14 days', up.filter(e => e.d <= ymd(new Date(Date.now() + 14 * 864e5))).length]];
  $('stats').innerHTML = st.map(([l, v, hot]) => `<div class="${hot ? 'hot' : ''}"><b>${v}</b><span>${l}</span></div>`).join('');
  $('cards').innerHTML = projs.map(pr => { const dn = pr.tasks.filter(x => x.done).length;
    return `<article class="pc"><div><span class="pill ${/🟡|🔴|⏸|blocked|hold/i.test(pr.status) ? 'warn' : ''}">${inl(pr.status || 'No status')}</span></div><h3>${inl(pr.name)}</h3>
    <div class="meta">${inl(pr.loc)}${pr.notes.length ? ' · ' + pr.notes.map(n => esc(n.p.split('/').pop().replace(/\.md$/, ''))).join(', ') : ''}</div>
    ${pr.tasks.length ? `<div class="bar"><i style="width:${100 * dn / pr.tasks.length}%"></i></div><div class="meta">${dn} of ${pr.tasks.length} tasks done</div>` : '<div class="meta">No tasks in its notes.</div>'}
    ${pr.open.length ? `<div class="small"><b>Next</b><ul>${pr.open.slice(0, 3).map(x => `<li>${inl(x.text)}</li>`).join('')}</ul></div>` : ''}
    ${pr.blk.length ? `<div class="small bk"><b>Blocked</b><ul>${pr.blk.slice(0, 3).map(b => `<li>${inl(b.text)}</li>`).join('')}</ul></div>` : ''}
    ${pr.ev.length ? `<div class="small"><b>Dates</b><ul>${pr.ev.slice(0, 3).map(e => `<li>${esc(e.d)} · ${esc(e.title)}</li>`).join('')}</ul></div>` : ''}</article>`; }).join('') || '<div class="empty">No project rows in the Projects table.</div>';
  // Schedule: overdue, then next 6 weeks grouped by week.
  const horizon = ymd(new Date(Date.now() + 42 * 864e5)); const list = [...late, ...up.filter(e => e.d <= horizon)];
  let wk = '', h = '';
  for (const e of list) { const d = parseYmd(e.d), mon = new Date(d); mon.setDate(d.getDate() - ((d.getDay() + 6) % 7));
    const w = e.d < today ? 'Overdue' : 'Week of ' + mon.toLocaleDateString(undefined, { day: 'numeric', month: 'short' });
    if (w !== wk) { h += `<div class="wk">${w}</div>`; wk = w; }
    h += `<div class="ev ${e.d < today ? 'late' : ''}"><span class="d">${d.toLocaleDateString(undefined, { weekday: 'short', day: 'numeric', month: 'short' })}</span><span><span class="c ${e.cat}">${e.cat === 'other' ? 'Item' : e.cat[0].toUpperCase() + e.cat.slice(1)}</span>${esc(e.title)}</span></div>`; }
  $('sched').innerHTML = h || `<div class="empty">${ics ? 'Nothing on the SymbioteOS calendar for the next six weeks.' : 'No calendar yet. Open “Calendar source” below.'}</div>`;
  $('blk').innerHTML = allBlk.length ? allBlk.map(b => `<div class="bitem">${inl(b.text)}<div class="meta">${esc(b.proj)} · ${esc(b.path)}</div></div>`).join('') : '<div class="empty">Nothing marked blocked, waiting or on hold.</div>';
  $('calbox').open = !ics;
}
$('icsf').onsubmit = e => { e.preventDefault(); try { localStorage.setItem(LSP, $('icsp').value.trim()); } catch { } load(); };
$('icsfile').onchange = async () => { const f = $('icsfile').files[0]; if (!f) return; ics = parseIcs(await f.text()); icsName = 'picked file ' + f.name; if (!Vault.live) Vault.mem.__ics = await f.text(); else try { localStorage.removeItem(LSP); } catch { } await load(); if (Vault.live) { ics = parseIcs(await f.text()); icsName = 'picked file ' + f.name; } };
refreshOnFocus(load);
boot({ sample: SAMPLE, ready: load, iconName: 'projects' });
