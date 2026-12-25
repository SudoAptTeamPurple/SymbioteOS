// Workspace: project notebooks inside the vault. Each project is a folder, Workspace/<name>/, of plain Markdown:
//   Overview.md (goal, status), Tasks.md, Log.md, Sources/ (pointers to vault notes, or pasted text),
//   Notes/ (notes, saved answers, generated briefings) and Chats/ (saved conversations).
// Guardrails: nothing is deleted or rewritten. New files are created, Log/Tasks are appended to, and a task tick or a
// status change edits only that one line, and only if it is unchanged. Claude sees only the sources you tick.
const WS = 'Workspace', BUDGET = 90000;
let cur = null, tab = 'overview', sample = null, chat = [], pickCache = null;
const lsk = k => 'symbioteos.ws.' + k;
const lget = (k, d) => { try { return JSON.parse(localStorage.getItem(lsk(k))) ?? d; } catch { return d; } };
const lset = (k, v) => { try { localStorage.setItem(lsk(k), JSON.stringify(v)); } catch { } };
const P = (...a) => [WS, cur, ...a].join('/');

// small, safe Markdown to HTML (input is escaped first)
function md(t) {
  const out = []; let list = false;
  for (const l of stripFront(t).split('\n')) {
    let m;
    if ((m = l.match(/^(#{1,3})\s+(.*)/))) { if (list) { out.push('</ul>'); list = false; } out.push(`<h${m[1].length}>${inl(m[2])}</h${m[1].length}>`); continue; }
    if ((m = l.match(/^\s*[-*+]\s+(\[[ xX]\]\s+)?(.*)/))) { if (!list) { out.push('<ul>'); list = true; } out.push('<li>' + (m[1] ? (/[xX]/.test(m[1]) ? '☑ ' : '☐ ') : '') + inl(m[2]) + '</li>'); continue; }
    if (list) { out.push('</ul>'); list = false; }
    if ((m = l.match(/^>\s?(.*)/))) out.push('<blockquote>' + inl(m[1]) + '</blockquote>');
    else if (l.trim()) out.push('<p>' + inl(l) + '</p>');
  }
  if (list) out.push('</ul>'); return out.join('');
}
const today = () => ymd() + ' ' + hm();

// ---------- projects ----------
async function loadProjects() {
  const dirs = (await Vault.list(WS)).filter(e => e.isDirectory);
  const items = [];
  for (const d of dirs) { const ov = await Vault.read(`${WS}/${d.name}/Overview.md`); const fm = ov ? frontmatter(ov) : {}; items.push({ name: d.name, status: fm.status || '' }); }
  items.sort((a, b) => a.name.localeCompare(b.name));
  $('plist').innerHTML = items.length ? items.map(p => `<button class="pi" data-p="${esc(p.name)}" aria-current="${p.name === cur}">${esc(p.name)}<small>${esc(p.status || 'project')}</small></button>`).join('') : '<div class="empty small">No projects yet.</div>';
  if (cur && !items.some(p => p.name === cur)) { cur = null; show(); }
}
$('plist').onclick = e => { const b = e.target.closest('.pi'); if (b) open(b.dataset.p); };
$('wform').onsubmit = e => { e.preventDefault(); $('npname').value = $('wname').value; $('npform').requestSubmit(); };
function claudeState() {
  const t = sample ? 'Claude ready' : 'Claude not available here';
  if ($('cstate')) { $('cstate').textContent = t; $('cstate').className = 'pill' + (sample ? '' : ' warn'); }
  if ($('wclaude')) $('wclaude').textContent = sample ? 'Claude is ready for chat and briefings.' : 'Claude isn\'t reachable in this window yet. Open Symbiote Hypha from the Claude desktop app while signed in; the first question asks your permission.';
}
$('newp').onclick = () => { $('npform').hidden = !$('npform').hidden; $('npname').focus(); };
$('npform').onsubmit = async e => {
  e.preventDefault(); const name = safeName($('npname').value); if (!$('npname').value.trim()) return;
  try {
    if (await Vault.exists(`${WS}/${name}`)) { toast('A project called ' + name + ' already exists.'); return open(name); }
    const d = ymd();
    await Vault.create(`${WS}/${name}/Overview.md`, `---\ntype: project\nstatus: active\ncreated: ${d}\n---\n\n# ${name}\n\n## Goal\nWhat is this project for, and what does done look like?\n`);
    await Vault.create(`${WS}/${name}/Tasks.md`, `# Tasks\n\n- [ ] Decide the first step\n`);
    await Vault.create(`${WS}/${name}/Log.md`, `# Log\n\n- ${d} Project created\n`);
    await Vault.mkdir(`${WS}/${name}/Sources`); await Vault.mkdir(`${WS}/${name}/Notes`); await Vault.mkdir(`${WS}/${name}/Chats`);
    $('npname').value = ''; $('npform').hidden = true; await loadProjects(); open(name);
  } catch (x) { toast(x.message); }
};
function open(name) { cur = name; chat = []; tab = 'chat'; loadProjects(); show(); }
const TABS = [['chat', 'Chat with Claude'], ['overview', 'Overview'], ['tasks', 'Tasks'], ['sources', 'Sources'], ['studio', 'Studio'], ['notes', 'Notes']];
async function show() {
  claudeState();
  $('welcome').hidden = !!cur; $('proj').hidden = !cur; if (!cur) return;
  $('pname').textContent = cur;
  const ov = await Vault.read(P('Overview.md')) || ''; const fm = frontmatter(ov);
  $('pstatus').value = fm.status || 'active'; $('pmeta').textContent = fm.created ? 'Started ' + fm.created : '';
  $('tabs').innerHTML = TABS.map(([k, l]) => `<button role="tab" data-t="${k}" aria-selected="${k === tab}">${l}</button>`).join('');
  await view();
}
$('tabs').onclick = e => { const b = e.target.closest('button'); if (b) { tab = b.dataset.t; show(); } };
$('pstatus').onchange = async () => {
  const ov = await Vault.read(P('Overview.md')); if (ov === null) return;
  const lines = ov.split('\n'), i = lines.findIndex(l => /^status:/.test(l)); if (i < 0) return toast('No status line in Overview.md.');
  try { await Vault.replaceLine(P('Overview.md'), i, lines[i], 'status: ' + $('pstatus').value); loadProjects(); } catch (x) { toast(x.message); show(); }
};
async function view() { const v = $('view'); v.innerHTML = ''; ({ overview: vOverview, tasks: vTasks, sources: vSources, chat: vChat, studio: vStudio, notes: vNotes })[tab](v); }

// ---------- overview ----------
async function vOverview(v) {
  const ov = await Vault.read(P('Overview.md')) || '', log = await Vault.read(P('Log.md')) || '';
  const tasks = parseTasks(await Vault.read(P('Tasks.md')) || ''), open_ = tasks.filter(t => !t.done);
  const srcs = await sources();
  v.innerHTML = `<div class="grid"><div class="card md">${md(ov)}</div>
   <div class="card"><h3 style="margin-top:0">Now</h3><p>${open_.length} open task${open_.length === 1 ? '' : 's'}, ${tasks.length - open_.length} done. ${srcs.length} source${srcs.length === 1 ? '' : 's'}.</p>
    ${open_.slice(0, 4).map(t => `<div class="task"><span>${inl(t.text)}</span></div>`).join('')}</div></div>
   <h3>Log</h3><form id="lf" class="row2"><input id="li" placeholder="What happened or what was decided?" aria-label="Add to the log"><button class="pri">Add</button></form>
   <div class="card md">${md(log)}</div>`;
  $('lf').onsubmit = async e => { e.preventDefault(); const t = $('li').value.trim(); if (!t) return; try { await Vault.append(P('Log.md'), `- ${ymd()} ${t}\n`); vOverview(v); } catch (x) { toast(x.message); } };
}

// ---------- tasks ----------
async function vTasks(v) {
  const txt = await Vault.read(P('Tasks.md')) || '', tasks = parseTasks(txt);
  v.innerHTML = `<form id="tf" class="row2"><input id="ti" placeholder="Add a task" aria-label="Add a task"><button class="pri">Add</button></form>
   <div class="card">${tasks.length ? tasks.map(t => `<label class="task ${t.done ? 'done' : ''}"><input type="checkbox" data-l="${t.line}" ${t.done ? 'checked' : ''}><span>${inl(t.text)}</span></label>`).join('') : '<div class="empty">No tasks yet.</div>'}</div>`;
  $('tf').onsubmit = async e => { e.preventDefault(); const t = $('ti').value.trim(); if (!t) return; try { await Vault.append(P('Tasks.md'), `- [ ] ${t}\n`); vTasks(v); } catch (x) { toast(x.message); } };
  v.querySelectorAll('input[type=checkbox]').forEach(cb => cb.onchange = async () => {
    const t = tasks.find(x => x.line === +cb.dataset.l);
    try { await Vault.replaceLine(P('Tasks.md'), t.line, t.raw, toggleLine(t.raw, cb.checked)); vTasks(v); } catch (x) { toast(x.message); vTasks(v); }
  });
}

// ---------- sources ----------
async function sources() {
  const out = [];
  for (const f of (await Vault.list(P('Sources'))).filter(e => e.isFile && e.name.endsWith('.md'))) {
    const rel = P('Sources', f.name), txt = await Vault.read(rel) || '', fm = frontmatter(txt);
    out.push({ rel, title: f.name.replace(/\.md$/, ''), origin: fm.origin || '', body: stripFront(txt).trim() });
  }
  return out.sort((a, b) => a.title.localeCompare(b.title));
}
const sourceText = async s => s.origin ? stripFront(await Vault.read(s.origin) || '(that note is no longer there)') : s.body;
const picked = () => new Set(lget('ctx.' + cur, null) || []);
async function vSources(v) {
  const list = await sources(); const sel = lget('ctx.' + cur, null); const on = new Set(sel === null ? list.map(s => s.rel) : sel);
  v.innerHTML = `<p class="small mut">Tick the sources Claude may use in Chat and Studio. Notes from your vault are read live, so edits show up automatically.</p>
   <div class="card" id="sl">${list.length ? list.map(s => `<div class="src"><input type="checkbox" data-r="${esc(s.rel)}" ${on.has(s.rel) ? 'checked' : ''} aria-label="Use ${esc(s.title)}"><div><div class="t">${esc(s.title)}${s.origin ? '' : '<span class="badge">pasted</span>'}</div><div class="o">${esc(s.origin || (s.body.length + ' characters'))}</div></div></div>`).join('') : '<div class="empty">No sources yet. Add notes from your vault or paste text below.</div>'}</div>
   <div class="row2"><button id="addv" class="pri">Add notes from the vault</button><button id="addp">Paste text</button></div>
   <div id="addbox"></div>`;
  v.querySelectorAll('#sl input').forEach(cb => cb.onchange = () => { const s = new Set([...v.querySelectorAll('#sl input:checked')].map(x => x.dataset.r)); lset('ctx.' + cur, [...s]); });
  $('addv').onclick = () => addVault(v, list); $('addp').onclick = () => addPaste(v);
}
async function addVault(v, have) {
  const box = $('addbox'); box.innerHTML = '<p class="mut small">Reading the vault…</p>';
  if (!pickCache) pickCache = (await Vault.walk('', '.md', 6)).filter(p => !p.startsWith(WS + '/') && !p.startsWith('7.Archive/')).sort();
  const known = new Set(have.map(s => s.origin));
  box.innerHTML = `<div class="card"><input id="pf" placeholder="Filter notes" aria-label="Filter notes"><div class="pick" id="pk"></div><button id="padd" class="pri">Add selected</button></div>`;
  const draw = () => { const q = $('pf').value.toLowerCase(); $('pk').innerHTML = pickCache.filter(p => !known.has(p) && p.toLowerCase().includes(q)).slice(0, 150).map(p => `<label><input type="checkbox" data-p="${esc(p)}"> ${esc(p)}</label>`).join('') || '<span class="mut small">Nothing matches.</span>'; };
  draw(); $('pf').oninput = draw;
  $('padd').onclick = async () => {
    const chosen = [...$('pk').querySelectorAll('input:checked')].map(x => x.dataset.p); if (!chosen.length) return toast('Pick at least one note.');
    let n = 0; for (const p of chosen) { try { const base = p.split('/').pop().replace(/\.md$/, ''); const rel = await Vault.uniquePath(P('Sources', safeName(base) + '.md')); await Vault.create(rel, `---\ntype: source\norigin: ${p}\nadded: ${ymd()}\n---\n`); n++; } catch (x) { toast(x.message); } }
    const cur2 = lget('ctx.' + cur, null); if (cur2) lset('ctx.' + cur, cur2); toast(n + ' source' + (n === 1 ? '' : 's') + ' added.'); vSources(v);
  };
}
function addPaste(v) {
  $('addbox').innerHTML = `<div class="card"><label for="pt">Title</label><input id="pt"><label for="px">Text</label><textarea id="px" style="min-height:160px"></textarea><div class="row2"><button id="psave" class="pri">Save as source</button></div></div>`;
  $('psave').onclick = async () => { const t = $('pt').value.trim(), x = $('px').value.trim(); if (!t || !x) return toast('Add a title and some text.');
    try { const rel = await Vault.uniquePath(P('Sources', safeName(t) + '.md')); await Vault.create(rel, `---\ntype: source\nadded: ${ymd()}\n---\n\n${x}\n`); toast('Source saved.'); vSources(v); } catch (e) { toast(e.message); } };
}

// ---------- Claude ----------
async function context() {
  const list = await sources(); const sel = lget('ctx.' + cur, null); const on = new Set(sel === null ? list.map(s => s.rel) : sel);
  const use = list.filter(s => on.has(s.rel)); if (!use.length) return { text: '', names: [] };
  const share = Math.max(3000, Math.floor(BUDGET / use.length)); let text = '', cut = 0;
  for (const s of use) { let t = (await sourceText(s)).trim(); if (t.length > share) { t = t.slice(0, share) + '\n[…cut for length]'; cut++; } text += `\n<source name="${s.title}">\n${t}\n</source>\n`; }
  return { text, names: use.map(s => s.title), cut };
}
const SYS = 'You are the research assistant for a project workspace. Answer only from the sources below and the conversation. Quote or cite the source name in square brackets, like [Source name], after each claim. If the sources do not cover something, say so plainly instead of guessing. Be concise and use short Markdown.';
async function ask(prompt, history, onText, signal) {
  if (!sample) throw new Error('Claude isn\'t available in this window. Open Symbiote Hypha from the Claude desktop app while signed in.');
  const c = await context(); if (!c.names.length) throw new Error('Tick at least one source first (Sources tab).');
  const first = `${SYS}\n\nProject: ${cur}\n\nSources:${c.text}\n\n`;
  const arr = history.length
    ? [{ role: 'user', content: first + 'Conversation:\n\n' + history[0].content }, ...history.slice(1), { role: 'user', content: prompt }]
    : [{ role: 'user', content: first + prompt }];
  const r = await sample(arr, { onText: ({ text }) => onText(text), signal, cache: false, modelTier: 'default' });
  return { text: r?.text || '', names: c.names, cut: c.cut };
}
async function vChat(v) {
  const list = await sources(); const sel = lget('ctx.' + cur, null); const n = sel === null ? list.length : sel.filter(x => list.some(s => s.rel === x)).length;
  v.innerHTML = `<p class="small mut">${sample ? `Claude answers from the ${n} ticked source${n === 1 ? '' : 's'} (change them in Sources).` : 'Claude isn\'t available in this window.'}</p>
   <div class="chat" id="cl"></div>
   <form class="ask" id="cf"><textarea id="cq" aria-label="Ask about this project" placeholder="Ask about this project…"></textarea><button class="pri" id="cgo">Ask</button><button type="button" id="cstop" hidden>Stop</button></form>
   <div class="row2"><button id="csave" class="ghost" ${chat.length ? '' : 'disabled'}>Save this chat to the project</button></div>`;
  drawChat();
  let ab = null;
  $('cf').onsubmit = async e => {
    e.preventDefault(); const q = $('cq').value.trim(); if (!q) return; $('cq').value = ''; $('cgo').disabled = true; $('cstop').hidden = false;
    const hist = chat.map(m => ({ role: m.role === 'u' ? 'user' : 'assistant', content: m.text }));
    chat.push({ role: 'u', text: q }); const a = { role: 'a', text: '…', src: [] }; chat.push(a); drawChat();
    ab = new AbortController(); $('cstop').onclick = () => ab.abort();
    try { const r = await ask(q, hist, t => { a.text = t; drawChat(); }, ab.signal); a.text = r.text; a.src = r.names; a.q = q; if (r.cut) a.text += `\n\n_${r.cut} long source${r.cut === 1 ? ' was' : 's were'} shortened to fit._`; }
    catch (x) { a.text = x.name === 'AbortError' ? 'Stopped.' : '⚠ ' + (x.message || 'Claude could not answer.'); a.err = true; }
    $('cgo').disabled = false; $('cstop').hidden = true; drawChat(); $('csave').disabled = false;
  };
  $('csave').onclick = async () => {
    const body = chat.map(m => m.role === 'u' ? `**You:** ${m.text}\n` : `**Claude:** ${m.text}\n`).join('\n');
    try { const rel = await Vault.uniquePath(P('Chats', `${ymd()} ${safeName((chat[0]?.text || 'Chat').slice(0, 40))}.md`)); await Vault.create(rel, `---\ntype: chat\ndate: ${ymd()}\nproject: ${cur}\n---\n\n# Chat\n\n${body}`); toast('Chat saved.'); } catch (x) { toast(x.message); }
  };
}
function drawChat() {
  const el = $('cl'); if (!el) return;
  el.innerHTML = chat.map((m, i) => m.role === 'u' ? `<div class="msg u">${esc(m.text)}</div>` : `<div class="msg a ${m.err ? 'err' : ''}"><div class="md">${md(m.text)}</div>${m.src?.length && !m.err ? `<div class="small mut">From: ${esc(m.src.join(', '))}</div><div class="acts"><button data-s="${i}">Save as note</button></div>` : ''}</div>`).join('');
  el.querySelectorAll('[data-s]').forEach(b => b.onclick = async () => { const m = chat[+b.dataset.s];
    try { const rel = await Vault.uniquePath(P('Notes', `${ymd()} ${safeName((m.q || 'Answer').slice(0, 50))}.md`)); await Vault.create(rel, `---\ntype: note\nsource: chat\ndate: ${ymd()}\n---\n\n# ${(m.q || 'Answer').slice(0, 80)}\n\n${m.text}\n\nSources: ${m.src.map(s => '[[' + s + ']]').join(', ')}\n`); toast('Saved to Notes.'); } catch (x) { toast(x.message); } });
}

// ---------- studio ----------
const GENS = [
  ['Briefing', 'A one page summary of where the project stands', 'Write a briefing document: a short summary, the key facts, decisions already made, risks, and open questions. Use headings and short bullets.'],
  ['FAQ', 'Questions a newcomer would ask, with answers', 'Write a FAQ of the 8 to 12 most useful questions about this project, each with a short answer from the sources.'],
  ['Timeline', 'Dated events and what comes next', 'Build a timeline of the dated events and milestones in the sources, oldest first, then a short list of what is coming up. Say clearly where a date is missing.'],
  ['Study guide', 'Key terms, ideas and a self-test', 'Write a study guide: key terms with definitions, the main ideas, and 6 short self-test questions with answers.'],
  ['Next steps', 'What to do next, in order', 'Propose the next 5 to 8 concrete steps, ordered, with the reason for each and any blocker. Format them as a Markdown task list using "- [ ]".'],
  ['Gaps', 'What the sources do not cover', 'List what is missing, unclear or contradictory across the sources, and what to find out or decide to close each gap.'],
];
function vStudio(v) {
  v.innerHTML = `<p class="small mut">Pick what to make from the ticked sources. The result is shown first, and you choose whether to save it to Notes.</p>
   <div class="gen">${GENS.map((g, i) => `<button data-g="${i}"><b>${g[0]}</b><span>${g[1]}</span></button>`).join('')}</div><div id="gres"></div>`;
  v.querySelectorAll('[data-g]').forEach(b => b.onclick = async () => {
    const g = GENS[+b.dataset.g], res = $('gres'); res.innerHTML = `<div class="card md"><p class="mut">Making the ${g[0].toLowerCase()}…</p></div>`; let text = '';
    try { const r = await ask(g[2], [], t => { text = t; res.firstChild.innerHTML = md(t); }); text = r.text; res.innerHTML = `<div class="card md">${md(text)}</div><div class="row2"><button class="pri" id="gsave">Save to Notes</button><span class="small mut">From: ${esc(r.names.join(', '))}</span></div>`;
      $('gsave').onclick = async () => { try { const rel = await Vault.uniquePath(P('Notes', `${ymd()} ${g[0]}.md`)); await Vault.create(rel, `---\ntype: note\nsource: studio\ndate: ${ymd()}\n---\n\n# ${g[0]}: ${cur}\n\n${text}\n\nSources: ${r.names.map(s => '[[' + s + ']]').join(', ')}\n`); toast('Saved to Notes.'); } catch (x) { toast(x.message); } };
    } catch (x) { res.innerHTML = `<div class="card err">⚠ ${esc(x.message || 'Claude could not do that.')}</div>`; }
  });
}

// ---------- notes ----------
async function vNotes(v) {
  const files = [...(await Vault.list(P('Notes'))).filter(e => e.isFile).map(e => ['Notes', e.name]), ...(await Vault.list(P('Chats'))).filter(e => e.isFile).map(e => ['Chats', e.name])].filter(x => x[1].endsWith('.md')).sort((a, b) => b[1].localeCompare(a[1]));
  v.innerHTML = `<div class="card"><label for="nt">New note</label><input id="nt" placeholder="Title"><textarea id="nx" placeholder="Write here…" style="min-height:110px"></textarea><div class="row2"><button id="nsave" class="pri">Save note</button></div></div>
   <h3>Notes and chats</h3><div id="nl">${files.length ? files.map(([d, n]) => `<button class="nl" data-r="${esc(P(d, n))}">${esc(n.replace(/\.md$/, ''))}<small>${d}</small></button>`).join('') : '<div class="empty">Nothing saved yet.</div>'}</div><div id="nv"></div>`;
  $('nsave').onclick = async () => { const t = $('nt').value.trim(), x = $('nx').value.trim(); if (!t || !x) return toast('Add a title and some text.');
    try { const rel = await Vault.uniquePath(P('Notes', `${ymd()} ${safeName(t)}.md`)); await Vault.create(rel, `---\ntype: note\ndate: ${ymd()}\n---\n\n# ${t}\n\n${x}\n`); vNotes(v); } catch (e) { toast(e.message); } };
  v.querySelectorAll('.nl').forEach(b => b.onclick = async () => { $('nv').innerHTML = `<div class="card md">${md(await Vault.read(b.dataset.r) || '')}</div>`; $('nv').scrollIntoView({ block: 'nearest' }); });
}

async function load() { pickCache = null; await loadProjects(); if (cur) show(); else { const last = lget('last', ''); if (last && await Vault.exists(`${WS}/${last}`)) open(last); } }
$('plist').addEventListener('click', e => { const b = e.target.closest('.pi'); if (b) lset('last', b.dataset.p); });
(async () => {
  if (EMB) { for (let i = 0; i < 40 && !window.parent.__sosSample; i++) await new Promise(r => setTimeout(r, 100)); sample = window.parent.__sosSample || null; }
  if (!sample) { try { sample = await window.claude?.use?.('sample'); } catch { } }
  claudeState(); if (cur && tab === 'chat') view();
})();
refreshOnFocus(load);
boot({ sample: SAMPLE, ready: load, iconName: 'workspace' });
