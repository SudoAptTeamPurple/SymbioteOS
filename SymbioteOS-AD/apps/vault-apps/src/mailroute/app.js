const NOTE = '2.Systems/Proton Mail Routing Checklist.md', STATUS = '2.Systems/Proton Mail Routing — Filter Status.md';
let text = '', rules = [], status = null, tab = 'map';
const TABS = { map: 'Who goes where', steps: 'Setup steps', inbox: 'Check my inbox', dec: 'Decisions' };
const unq = s => s.replace(/`/g, '').trim();
function parseRules(t) {
  const out = [];
  for (const l of t.split('\n')) {
    const c = l.split('|').map(x => x.trim()); if (c.length < 6 || !/^\d+$/.test(c[1])) continue;
    const pats = [...c[2].matchAll(/`([^`]+)`/g)].map(m => m[1].trim()).concat([...c[2].matchAll(/(?:^|,\s*)([a-z0-9.-]+…)/gi)].map(m => m[1]));
    const subj = (c[2].match(/w\/\s*"([^"]+)"\s*in subject/i) || [])[1] || '';
    out.push({ n: +c[1], raw: c[2].replace(/`/g, ''), pats: [...new Set(pats)], subj, folder: /leave in inbox/i.test(c[3]) ? 'Inbox (no move)' : unq(c[3]), labels: [...c[4].matchAll(/`([^`]+)`/g)].map(m => m[1]), note: c[5] || '' });
  }
  return out;
}
function match(addr) {
  addr = addr.trim().toLowerCase(); if (!addr) return [];
  return rules.filter(r => r.pats.some(p => { p = p.toLowerCase();
    if (p.endsWith('…')) return addr.includes(p.slice(0, -1));
    if (p.startsWith('@')) return addr.endsWith(p) || addr.endsWith('.' + p.slice(1));
    return addr === p; }));
}
async function loadStatus() {
  const t = await Vault.read(STATUS); status = { text: t, tasks: t ? parseTasks(t) : [] };
}
const ruleTask = r => status.tasks.find(x => x.text.startsWith('Filter ' + r.n + ' '));
async function setBuilt(r, on) {
  try {
    let t = ruleTask(r);
    if (!status.text) await Vault.create(STATUS, `---\ntype: tracker\nsource: "[[Proton Mail Routing Checklist]]"\ntags: [mail, tracker]\n---\n\n# Proton Mail Routing — Filter Status\n\nWhich filters from Part 3 of [[Proton Mail Routing Checklist]] are built in Proton. Kept by the Mail Routing app.\n\n` + rules.map(x => `- [ ] Filter ${x.n} — ${x.raw} → ${x.folder}`).join('\n') + '\n');
    else if (!t) await Vault.append(STATUS, `- [ ] Filter ${r.n} — ${r.raw} → ${r.folder}\n`);
    await loadStatus(); t = ruleTask(r);
    await Vault.replaceLine(STATUS, t.line, t.raw, toggleLine(t.raw, on)); toast(on ? 'Filter marked built' : 'Filter marked not built');
  } catch (e) { toast(e.message); }
  load();
}
async function load() {
  text = await Vault.read(NOTE);
  $('src').textContent = 'Reads ' + NOTE + (Vault.live ? '' : ' (sample copy)') + '. Built filters are tracked in ' + STATUS.split('/').pop() + ', which the app creates the first time you tick one.';
  if (text === null) { $('map').innerHTML = '<div class="empty">No Proton Mail Routing Checklist found in 2.Systems.</div>'; return; }
  rules = parseRules(text); await loadStatus();
  const tasks = parseTasks(text), built = rules.filter(r => ruleTask(r)?.done).length;
  const all = tasks.length + rules.length, dn = tasks.filter(t => t.done).length + built;
  $('pct').textContent = all ? Math.round(100 * dn / all) + '%' : '–'; $('ptxt').textContent = `${tasks.filter(t => t.done).length} of ${tasks.length} steps · ${built} of ${rules.length} filters built`;
  // Who goes where
  const by = new Map(); for (const r of rules) { if (!by.has(r.folder)) by.set(r.folder, []); by.get(r.folder).push(r); }
  $('map').innerHTML = [...by].map(([f, rs]) => `<div class="dest"><h3><code>${esc(f)}</code></h3>${rs.map(r => `<label class="rule"><input type="checkbox" data-r="${r.n}" ${ruleTask(r)?.done ? 'checked' : ''} aria-label="Filter ${r.n} built"><div><div class="snd">${r.pats.map(p => `<code>${esc(p)}</code>`).join('')}${r.subj ? `<span class="note">subject has “${esc(r.subj)}”</span>` : ''}</div><div class="lab">Filter ${r.n}${r.labels.length ? ' · labels ' + r.labels.map(esc).join(', ') : ''}</div>${r.note ? `<div class="note">${inl(r.note)}</div>` : ''}</div></label>`).join('')}</div>`).join('');
  // Steps by part
  const parts = new Map(); for (const t of tasks) { if (!parts.has(t.h2)) parts.set(t.h2, []); parts.get(t.h2).push(t); }
  $('steps').innerHTML = [...parts].map(([h, ts]) => `<div class="part"><h2>${inl(h)}</h2><div class="bar" style="max-width:360px"><i style="width:${100 * ts.filter(t => t.done).length / ts.length}%"></i></div><div class="mut small">${ts.filter(t => t.done).length} of ${ts.length}</div>${ts.map(t => `<label class="task ${t.done ? 'done' : ''}" style="margin-left:${Math.min(t.indent, 8) * 10}px"><input type="checkbox" data-l="${t.line}" ${t.done ? 'checked' : ''}><span>${inl(t.text)}</span></label>`).join('')}</div>`).join('');
  // Decisions
  let dec = [], inD = false; for (const l of text.split('\n')) { if (/^##\s/.test(l)) inD = /decision/i.test(l); else if (inD && /^\s*[-*]\s+/.test(l)) dec.push(l.replace(/^\s*[-*]\s+/, '')); }
  $('dec').innerHTML = dec.length ? '<p class="mut small">Open questions from the checklist. Edit the note to settle them.</p>' + dec.map(d => `<div class="card" style="margin-bottom:10px">${inl(d)}</div>`).join('') : '<div class="empty">No open decisions.</div>';
  if ($('addr').value) test();
}
function test() {
  const a = $('addr').value; const m = match(a);
  $('res').innerHTML = !a.trim() ? '' : m.length ? m.map(r => `Filter ${r.n}: goes to <b>${esc(r.folder)}</b>${r.labels.length ? ', labelled ' + r.labels.map(esc).join(', ') : ''}${r.subj ? ' (only when the subject has “' + esc(r.subj) + '”)' : ''}`).join('<br>') : 'No filter matches. It stays in the Inbox.';
}
$('testf').onsubmit = e => { e.preventDefault(); test(); }; $('addr').oninput = test;
document.addEventListener('change', async e => {
  const d = e.target.dataset || {};
  if (d.r) { const r = rules.find(x => x.n === +d.r); return setBuilt(r, e.target.checked); }
  if (d.l !== undefined) { const t = parseTasks(text).find(x => x.line === +d.l); if (!t) return; try { await Vault.replaceLine(NOTE, t.line, t.raw, toggleLine(t.raw, e.target.checked)); toast('Saved'); } catch (er) { toast(er.message); } load(); }
});
function drawTabs() { $('tabs').innerHTML = Object.entries(TABS).map(([k, l]) => `<button class="chip" data-t="${k}" aria-pressed="${k === tab}">${l}</button>`).join(''); for (const k in TABS) $('v-' + k).hidden = k !== tab; }
$('tabs').onclick = e => { const b = e.target.closest('button'); if (b) { tab = b.dataset.t; drawTabs(); } };
// Read-only sender check through the Mail app's helper (installed by Content Calendar & Mail).
$('scan').onclick = async () => {
  const st = $('scanst');
  if (!Vault.live) { st.textContent = 'Works in the installed app on the desktop, with Proton Mail Bridge running.'; return; }
  const dk = Vault.dk; let home; try { home = await dk.os.homedir(); } catch (e) { st.textContent = e.message; return; }
  const helper = home + '/.local/share/symbiote-mail/bridge_helper.py';
  if (!await dk.fs.exists(helper)) { st.textContent = 'Open the Mail tab in Content Calendar & Mail and connect to Bridge once first; this uses its helper.'; return; }
  st.textContent = 'Reading senders…'; $('scan').disabled = true;
  const pr = dk.childProcess.spawn('python3', ['-I', helper]); let buf = '';
  const got = await new Promise(res => {
    const to = setTimeout(() => res({ ok: false, error: 'Bridge didn\'t answer in time.' }), 45000);
    pr.stdout.on('data', ch => { buf += ch; const i = buf.indexOf('\n'); if (i >= 0) { clearTimeout(to); try { res(JSON.parse(buf.slice(0, i))); } catch { res({ ok: false, error: 'Unexpected answer from the helper.' }); } } });
    pr.on('error', e => { clearTimeout(to); res({ ok: false, error: e.message }); });
    pr.stdin.write(JSON.stringify({ id: 1, cmd: 'list', args: { folder: 'INBOX', limit: 200 } }) + '\n').catch(() => { });
  });
  pr.kill().catch(() => { }); $('scan').disabled = false;
  if (!got.ok) { st.textContent = 'Couldn\'t read the inbox: ' + (got.error || 'unknown error'); return; }
  const by = new Map(); for (const m of got.result.items) { const a = (m.addr || '').toLowerCase(); if (!a) continue; const x = by.get(a) || { a, name: m.from, n: 0 }; x.n++; by.set(a, x); }
  const rows = [...by.values()].sort((a, b) => b.n - a.n).map(x => ({ ...x, m: match(x.a) }));
  const none = rows.filter(r => !r.m.length).length;
  st.textContent = `${got.result.items.length} messages from ${rows.length} senders; ${none} with no filter.`;
  $('scanout').innerHTML = `<div class="scroll"><table class="stack"><thead><tr><th>Sender</th><th>Mails</th><th>Goes to</th></tr></thead><tbody>${rows.map(r => `<tr><td>${esc(r.name && r.name !== r.a ? r.name + ' · ' : '')}<code>${esc(r.a)}</code></td><td>${r.n}</td><td>${r.m.length ? r.m.map(x => esc(x.folder) + ' (filter ' + x.n + ')').join('<br>') : '<span class="none">No filter yet</span>'}</td></tr>`).join('')}</tbody></table></div>`;
};
drawTabs();
refreshOnFocus(load);
boot({ sample: SAMPLE, ready: load, iconName: 'mailroute' });
