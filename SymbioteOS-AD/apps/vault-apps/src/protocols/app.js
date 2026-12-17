const DIRS = ['3.Protocols', '2.Systems'], RUNS = '3.Protocols/Runs';
let lib = [], sel = null, run = null, tick;
const LS = 'symbioteos.protocolrun';
const title = p => p.split('/').pop().replace(/\.md$/, '');
const clean = s => s.replace(/\*\*|__|`/g, '').replace(/\[\[([^\]|#]+)(?:#[^\]|]*)?(?:\\?\|([^\]]+))?\]\]/g, (_, a, b) => b || a.split('/').pop()).trim();
function steps(text) {
  const out = []; let h = '';
  stripFront(text).split('\n').forEach(l => {
    let m;
    if ((m = l.match(/^#{2,4}\s+(.*)/))) { h = clean(m[1]); return; }
    if ((m = l.match(/^(\s*)[-*+]\s+\[([ xX?\/-])\]\s*(.+)$/))) out.push({ h, text: m[3].trim(), ind: m[1].length, src: /[xX]/.test(m[2]) });
    else if ((m = l.match(/^(\s*)\d+[.)]\s+(.+)$/))) out.push({ h, text: m[2].trim(), ind: m[1].length, src: false });
  });
  return out;
}
async function scan() {
  lib = [];
  for (const d of DIRS) for (const p of await Vault.walk(d)) {
    if (p.startsWith(RUNS + '/')) continue;
    const t = await Vault.read(p); if (!t) continue;
    const s = steps(t); if (s.length >= 2) lib.push({ path: p, name: title(p), steps: s });
  }
  lib.sort((a, b) => a.name.localeCompare(b.name));
  drawLib();
  try { const saved = JSON.parse(localStorage.getItem(LS) || 'null'); if (saved && !run) { const p = lib.find(x => x.path === saved.path); if (p) { run = saved; pick(p, true); toast('Picked up your unfinished run'); } } } catch { }
}
function drawLib() {
  const q = $('q').value.toLowerCase();
  const list = lib.filter(p => !q || p.name.toLowerCase().includes(q));
  $('lib').innerHTML = list.length ? list.map(p => `<button data-p="${esc(p.path)}" aria-current="${sel?.path === p.path}"><span>${esc(p.name)}</span><span class="n">${p.steps.length} steps</span></button>`).join('') : '<div class="empty">No checklists found.</div>';
}
$('lib').onclick = e => { const b = e.target.closest('button'); if (!b) return; if (run && run.path !== b.dataset.p && run.ticks.some(Boolean)) return toast('Finish or discard the current run first.'); const p = lib.find(x => x.path === b.dataset.p); if (run && run.path !== p.path) run = null; pick(p); };
$('q').oninput = drawLib;
function pick(p, keep) {
  sel = p; if (!keep && !run) run = null;
  $('none').hidden = true; $('run').hidden = false; $('pname').textContent = p.name; $('pfile').textContent = p.path;
  drawLib(); drawRun(); history();
}
const persist = () => { try { run ? localStorage.setItem(LS, JSON.stringify(run)) : localStorage.removeItem(LS); } catch { } };
function fmt(ms) { const s = Math.floor(ms / 1000), h = Math.floor(s / 3600), m = Math.floor(s / 60) % 60; return (h ? h + ':' + pad(m) : m) + ':' + pad(s % 60); }
function drawRun() {
  const st = sel.steps, active = !!run;
  $('start').hidden = active; $('finish').hidden = !active; $('cancel').hidden = !active; $('carry').disabled = active;
  const ticks = active ? run.ticks : st.map(() => false);
  const done = ticks.filter(Boolean).length, ni = ticks.findIndex(x => !x);
  $('pbar').style.width = (100 * done / st.length) + '%'; $('ptext').textContent = done + ' of ' + st.length + ' done';
  $('next').innerHTML = active ? (ni < 0 ? '<b>All done.</b> Finish to save the log.' : '<b>Next</b>' + inl(clean(st[ni].text))) : 'Start a run to tick through these steps. The note itself is not changed.';
  let h = null, html = '';
  st.forEach((s, i) => {
    if (s.h !== h) { if (h !== null) html += '</div>'; html += `<div class="sec">${s.h ? `<h3>${esc(s.h)}</h3>` : ''}`; h = s.h; }
    html += `<label class="task ${ticks[i] ? 'done' : ''} ${active && i === ni ? 'cur' : ''}" style="margin-left:${Math.min(s.ind, 8) * 8}px"><input type="checkbox" data-i="${i}" ${ticks[i] ? 'checked' : ''} ${active ? '' : 'disabled'}><span>${inl(clean(s.text))}</span></label>`;
  });
  $('steps').innerHTML = html + '</div>';
  if (active) $('rnote').value = run.note || '';
  clearInterval(tick); const upd = () => $('clock').textContent = active ? fmt(Date.now() - run.start) : '0:00'; upd(); if (active) tick = setInterval(upd, 1000);
}
$('steps').onchange = e => { if (!run) return; const i = +e.target.dataset.i; run.ticks[i] = e.target.checked; run.at[i] = e.target.checked ? hm() : ''; persist(); drawRun(); };
$('rnote').oninput = () => { if (run) { run.note = $('rnote').value; persist(); } };
$('start').onclick = () => { run = { path: sel.path, start: Date.now(), ticks: sel.steps.map(s => $('carry').checked && s.src), at: sel.steps.map(() => ''), note: '' }; persist(); drawRun(); };
let armed = 0;
$('cancel').onclick = () => { if (Date.now() - armed > 4000) { armed = Date.now(); $('cancel').textContent = 'Press again to discard'; setTimeout(() => $('cancel').textContent = 'Discard run', 4000); return; } run = null; persist(); $('rnote').value = ''; drawRun(); toast('Run discarded'); };
$('finish').onclick = async () => {
  const st = sel.steps, end = new Date(), start = new Date(run.start), done = run.ticks.filter(Boolean).length;
  let body = `---\ntype: protocol-run\nprotocol: "[[${title(sel.path)}]]"\nsource: "${sel.path}"\nstarted: ${ymd(start)} ${hm(start)}\nfinished: ${ymd(end)} ${hm(end)}\nduration: ${fmt(end - start)}\ndone: ${done}/${st.length}\ntags: [protocol-run]\n---\n\n# ${title(sel.path)} — run ${ymd(start)} ${hm(start)}\n\n**Done:** ${done} of ${st.length} · **Time:** ${fmt(end - start)}\n`;
  let h = null;
  st.forEach((s, i) => { if (s.h !== h) { body += `\n## ${s.h || 'Steps'}\n`; h = s.h; } body += `${' '.repeat(Math.min(s.ind, 8))}- [${run.ticks[i] ? 'x' : ' '}] ${s.text}${run.at[i] ? ' (' + run.at[i] + ')' : ''}\n`; });
  if (run.note?.trim()) body += `\n## Notes\n${run.note.trim()}\n`;
  try {
    const p = await Vault.uniquePath(`${RUNS}/${ymd(start)} ${hm(start).replace(':', '')} ${safeName(title(sel.path))}.md`);
    await Vault.create(p, body); run = null; persist(); $('rnote').value = ''; drawRun(); history();
    toast('Saved ' + p + (Vault.live ? '' : ' (preview only)'));
  } catch (e) { toast('Couldn\'t save the log: ' + e.message); }
};
async function history() {
  const rows = [];
  for (const p of await Vault.walk(RUNS)) { const t = await Vault.read(p); if (!t) continue; const f = frontmatter(t); if (f.source === sel.path) rows.push({ p, ...f }); }
  rows.sort((a, b) => (b.started || '').localeCompare(a.started || ''));
  $('hist').innerHTML = rows.length ? rows.map(r => `<div class="hrow"><span>${esc(r.started)}</span><span>${esc(r.done)} done</span><span class="mut">${esc(r.duration)}</span></div>`).join('') : '<div class="mut small">No runs yet.</div>';
}
refreshOnFocus(scan);
boot({ sample: SAMPLE, ready: scan, iconName: 'protocols' });
