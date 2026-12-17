// StoryDeck: tarot-inspired spreads for writers. Reads the deck from the vault, saves readings as new notes.
const DATA_PATH = 'WritingProjects/StoryDeck Printables/App/storydeck-cards.json';
const READ_DEFAULT = 'WritingProjects/StoryDeck Readings';
const SUITS = {
  Majors: ['#8a6a22', '#efe2c2', 'M12 3l2.6 5.6 6.1.7-4.5 4.2 1.2 6L12 16.6 6.6 19.5l1.2-6L3.3 9.3l6.1-.7z'],
  Hearts: ['#9e3a55', '#f2dcdc', 'M12 20s-7-4.4-7-10a4 4 0 017-2.6A4 4 0 0119 10c0 5.6-7 10-7 10z'],
  Flames: ['#96520f', '#f3e0c6', 'M12 21c-4 0-6-2.8-6-6 0-4 4-6 4-11 3 2 8 6 8 11 0 3.2-2 6-6 6zm0 0c-1.7 0-3-1.2-3-3 0-2 3-4 3-4s3 2 3 4c0 1.8-1.3 3-3 3z'],
  Quills: ['#41597a', '#dfe3ea', 'M20 4C12 5 7 10 5 19M20 4c-1 6-5 10-11 11M9 15l-4 4'],
  Roots: ['#46653a', '#e0e6d2', 'M12 3v18M12 13c0 3-3 5-6 6M12 13c0 3 3 5 6 6M7 7c2 0 5 1 5 4M17 7c-2 0-5 1-5 4'],
  Places: ['#665c53', '#e8e2da', 'M12 21s-6-6.2-6-11a6 6 0 0112 0c0 4.8-6 11-6 11zm0-8.5a2.5 2.5 0 100-5 2.5 2.5 0 000 5z']
};
const DOTS = { Majors: '#c9a45c', Hearts: '#c96a84', Flames: '#d9913f', Quills: '#7f9bc0', Roots: '#87a86f', Places: '#a99d90' };
const COURTS = ['Page', 'Knight', 'Queen', 'King'];
const RANKNO = { Ace: 'A', Two: '2', Three: '3', Four: '4', Five: '5', Six: '6', Seven: '7', Eight: '8', Nine: '9', Ten: '10', Page: 'P', Knight: 'Kn', Queen: 'Q', King: 'K' };
let DECK = [], SPREADS = [], spreadIx = 1, dealt = [], libFilter = 'All', readFolder = pick('storydeck.readings', READ_DEFAULT), readings = [], openRead = null;

const suitOf = c => c.deck === 'majors' ? 'Majors' : c.deck === 'places' ? 'Places' : c.suit;
const style = c => { const s = SUITS[suitOf(c)] || SUITS.Majors; return `--sc:${s[0]};--st:${s[1]}`; };
const icon = (c, n = 40) => `<svg width="${n}" height="${n}" viewBox="0 0 24 24" fill="none" stroke="${(SUITS[suitOf(c)] || SUITS.Majors)[0]}" stroke-width="1.3" aria-hidden="true"><path d="${(SUITS[suitOf(c)] || SUITS.Majors)[2]}"/></svg>`;
const corner = c => c.deck === 'suits' ? RANKNO[c.rank] || '' : c.number || '';
const tarot = c => c.tarot_name ? '“' + c.tarot_name + '”' : c.hides ? 'Hides: ' + c.hides : '';
const tidy = s => String(s || '').replace(/\bThe the\b/g, 'The');
function rand(n) { return crypto.getRandomValues(new Uint32Array(1))[0] % n; }

function faceHTML(c, rev) {
  return `<div class="sdcard${rev ? ' rev' : ''}" style="${style(c)}"><div class="frame">
<div class="art"><span class="no">${esc(corner(c))}</span>${icon(c, 46)}<span class="su">${esc(suitOf(c))}</span></div>
<div class="txt"><div class="nm"><span>${esc(c.name)}</span><span class="tag">${rev ? 'Reversed' : 'Upright'}</span></div>
${tarot(c) ? `<div class="tn">${esc(tarot(c))}</div>` : ''}<div class="mean">${esc(tidy(rev ? c.reversed : c.upright))}</div><div class="pr">${esc(c.prompt)}</div></div></div></div>`;
}

// ---- Deck ----
async function loadDeck() {
  let txt = null, src = 'built-in copy';
  try { txt = await Vault.read(DATA_PATH); if (txt) src = Vault.live ? DATA_PATH.split('/').pop() + ' in your vault' : 'sample'; } catch { }
  let d; try { d = JSON.parse(txt || SAMPLE[DATA_PATH]); } catch { d = JSON.parse(SAMPLE[DATA_PATH]); src = 'built-in copy (the vault file could not be read)'; }
  DECK = d.cards || []; SPREADS = d.spreads || [];
  $('dsrc').textContent = DECK.length + ' cards · ' + src;
  renderSpreads(); renderLib();
}
function pool(deck) {
  if (deck === 'majors') return DECK.filter(c => c.deck === 'majors');
  if (deck === 'suits') return DECK.filter(c => c.deck === 'suits');
  if (deck === 'places') return DECK.filter(c => c.deck === 'places');
  if (deck === 'courts') return DECK.filter(c => c.deck === 'suits' && COURTS.includes(c.rank));
  return DECK.filter(c => c.deck !== 'places');
}
function positions(sp) {
  if (Array.isArray(sp.positions)) return sp.positions;
  // The Masquerade: one suit card per character, plus one place.
  const names = $('masq').value.split(',').map(s => s.trim()).filter(Boolean).slice(0, 10);
  return names.map(label => ({ label, deck: 'suits' })).concat([{ label: 'The place', deck: 'places' }]);
}

// ---- Draw ----
function renderSpreads() {
  $('spreads').innerHTML = SPREADS.map((s, i) => `<button data-sp="${i}" aria-pressed="${i === spreadIx}">${esc(s.name)}</button>`).join('');
  const sp = SPREADS[spreadIx]; if (!sp) return;
  $('spname').textContent = sp.name; $('spbased').textContent = 'Based on: ' + sp.based_on; $('spuse').textContent = 'Use it when: ' + sp.use;
  $('masqw').hidden = Array.isArray(sp.positions);
}
$('spreads').onclick = e => { const b = e.target.closest('[data-sp]'); if (!b) return; spreadIx = +b.dataset.sp; keep('storydeck.spread', spreadIx); renderSpreads(); };
$('draw').onclick = () => {
  const sp = SPREADS[spreadIx], used = new Set();
  const pos = positions(sp); if (!pos.length) return toast('Type at least one character name.');
  dealt = pos.map(p => {
    const opts = pool(p.deck).filter(c => !used.has(c.id)); const c = opts[rand(opts.length)]; used.add(c.id);
    return { label: p.label, c, rev: $('revs').checked && rand(100) < 30, up: false, note: '' };
  });
  renderDealt(); $('saveform').hidden = false; $('flipall').disabled = false;
};
$('flipall').onclick = () => { dealt.forEach(d => d.up = true); document.querySelectorAll('.flip').forEach(b => b.setAttribute('aria-pressed', 'true')); };
function renderDealt() {
  $('spread').innerHTML = dealt.map((d, i) => `<div class="slot"><div class="pos">${i + 1} · ${esc(d.label)}</div>
<button class="flip" data-fl="${i}" aria-pressed="${d.up}" aria-label="Card ${i + 1}, ${esc(d.label)}: turn over"><div class="in"><div class="back">${icon({ deck: 'majors' }, 44).replace(/stroke="[^"]*"/, 'stroke="#c9a45c"')}<span>TAP TO TURN</span></div><div class="face">${faceHTML(d.c, d.rev)}</div></div></button>
<label class="mut small">Notes<textarea rows="2" data-nt="${i}" placeholder="What does this card mean for your story?">${esc(d.note)}</textarea></label></div>`).join('');
}
$('spread').addEventListener('click', e => { const b = e.target.closest('[data-fl]'); if (!b) return; const d = dealt[+b.dataset.fl]; d.up = !d.up; b.setAttribute('aria-pressed', d.up); if (d.up) b.setAttribute('aria-label', d.c.name + (d.rev ? ', reversed' : '')); });
$('spread').addEventListener('input', e => { const t = e.target.closest('[data-nt]'); if (t) dealt[+t.dataset.nt].note = t.value; });

function readingText(project) {
  const sp = SPREADS[spreadIx], date = ymd();
  const q = s => '"' + String(s).replace(/"/g, '\\"') + '"';
  let t = `---\ntype: storydeck-reading\nproject: ${q(project)}\nspread: ${q(sp.name)}\ndate: ${date}\ncards:\n${dealt.map(d => '  - ' + q(d.c.name + (d.rev ? ' (reversed)' : ''))).join('\n')}\ntags:\n  - storydeck\n---\n# ${sp.name} · ${project}\n\n*${date} · Based on ${sp.based_on}*\n`;
  dealt.forEach((d, i) => {
    t += `\n## ${i + 1}. ${d.label}: ${d.c.name}\n*${[tarot(d.c), suitOf(d.c), d.rev ? 'Reversed' : 'Upright'].filter(Boolean).join(' · ')}*\n\n${tidy(d.rev ? d.c.reversed : d.c.upright)}\n\n> ${d.c.prompt}\n`;
    if (d.note.trim()) t += `\n**Notes:** ${d.note.trim().replace(/\n+/g, ' ')}\n`;
  });
  return t;
}
$('saveform').onsubmit = async e => {
  e.preventDefault(); if (!dealt.length) return;
  const project = $('proj').value.trim() || 'Untitled'; keep('storydeck.project', project);
  try {
    const rel = await Vault.uniquePath(`${readFolder}/${safeName(project)}/${ymd()} ${safeName(SPREADS[spreadIx].name)}.md`);
    await Vault.create(rel, readingText(project));
    toast('Saved to ' + rel + (Vault.live ? '' : ' (preview only)'));
    await loadReadings();
  } catch (er) { toast(er.message); }
};

// ---- Library ----
function renderLib() {
  const F = ['All', 'Majors', 'Hearts', 'Flames', 'Quills', 'Roots', 'Places'];
  $('filters').innerHTML = F.map(f => `<button data-f="${f}" aria-pressed="${f === libFilter}">${f === 'All' ? '' : `<span class="dot" style="background:${DOTS[f]}"></span>`}${f}</button>`).join('');
  const q = $('q').value.toLowerCase().trim();
  const list = DECK.filter(c => (libFilter === 'All' || suitOf(c) === libFilter) && (!q || Object.values(c).join(' ').toLowerCase().includes(q)));
  $('lcount').textContent = list.length + ' card' + (list.length === 1 ? '' : 's');
  $('lib').innerHTML = list.map(c => `<button class="sdcard" data-card="${esc(c.id)}" style="${style(c)}" aria-label="${esc(c.name)}"><div class="frame"><div class="art"><span class="no">${esc(corner(c))}</span>${icon(c, 40)}<span class="su">${esc(suitOf(c))}</span></div><div class="txt"><div class="nm"><span>${esc(c.name)}</span></div>${tarot(c) ? `<div class="tn">${esc(tarot(c))}</div>` : ''}<div class="mean">${esc(c.upright)}</div><div class="pr">${esc(c.prompt)}</div></div></div></button>`).join('') || '<div class="empty">No cards match that search.</div>';
}
$('filters').onclick = e => { const b = e.target.closest('[data-f]'); if (!b) return; libFilter = b.dataset.f; renderLib(); };
$('q').oninput = renderLib;
$('lib').onclick = e => { const b = e.target.closest('[data-card]'); if (b) showCard(DECK.find(c => c.id === b.dataset.card), b); };
let sheetFrom = null;
function showCard(c, from) {
  if (!c) return; sheetFrom = from;
  const extra = c.character_type ? ['Character type', c.character_type] : c.hides ? ['What it hides', c.hides] : null;
  const sub = [c.tarot_name ? 'Tarot: “' + c.tarot_name + '”' : '', c.deck === 'suits' ? c.suit + ' · ' + (c.emotion || '') : c.deck === 'majors' ? 'Major card' : 'Place card'].filter(Boolean).join(' · ');
  $('sheet').querySelector('.sheetin').setAttribute('style', style(c));
  $('sheet').querySelector('.sheetin').innerHTML = `<div class="hd">${icon(c, 38)}<div><h2 id="shname">${esc(c.name)}</h2><div class="small" style="color:#5c5168;margin-top:4px">${esc(sub)}</div></div><button class="x" id="shx" aria-label="Close card">Close</button></div>
<div class="bd"><div><div class="lb">Upright</div>${esc(c.upright)}</div><div><div class="lb">Reversed</div>${esc(tidy(c.reversed))}</div>${extra ? `<div><div class="lb">${extra[0]}</div>${esc(extra[1])}</div>` : ''}<div class="pq"><div class="lb" style="font:650 11px system-ui,sans-serif;letter-spacing:.12em">Writing prompt</div>${esc(c.prompt)}</div></div>`;
  $('sheet').hidden = false; $('shx').focus();
}
const closeSheet = () => { $('sheet').hidden = true; sheetFrom?.focus(); };
$('sheet').onclick = e => { if (e.target === $('sheet') || e.target.closest('#shx')) closeSheet(); };
$('sheet').addEventListener('keydown', e => { if (e.key === 'Escape') closeSheet(); });

// ---- Readings ----
async function loadReadings() {
  $('rfolder').value = readFolder; $('rfolder1').textContent = readFolder + '/<project>/';
  const out = [];
  for (const p of await Vault.walk(readFolder, '.md', 3)) {
    const t = await Vault.read(p) ?? ''; const fm = yaml(t);
    if (String(fm.type) !== 'storydeck-reading') continue;
    out.push({ p, t, project: fm.project || 'Untitled', spread: fm.spread || baseName(p), date: fm.date || '', cards: asList(fm.cards) });
  }
  readings = out.sort((a, b) => String(b.date).localeCompare(String(a.date)) || b.p.localeCompare(a.p));
  $('projlist').innerHTML = [...new Set(readings.map(r => r.project))].map(p => `<option value="${esc(p)}">`).join('');
  renderReadings();
}
function chipFor(name) { const c = DECK.find(x => x.name === name.replace(/ \(reversed\)$/, '')); return `<span style="${c ? style(c) : ''}">${esc(name)}</span>`; }
function renderReadings() {
  if (!readings.length) { $('reads').innerHTML = `<div class="empty">No saved readings in <code>${esc(readFolder)}</code> yet. Draw a spread and press Save reading.</div>`; return; }
  const groups = [...new Set(readings.map(r => r.project))];
  $('reads').innerHTML = groups.map(g => { const rs = readings.filter(r => r.project === g); return `<div class="rgroup"><h2>${esc(g)} <span class="mut small" style="font-family:system-ui">${rs.length} reading${rs.length === 1 ? '' : 's'}</span></h2>${rs.map(r => {
    const open = r.p === openRead;
    const secs = stripFront(r.t).split(/^## /m).slice(1).map(s => { const [h, ...b] = s.split('\n'); return `<div class="rc"><h3>${esc(h)}</h3>${b.join('\n').trim().split('\n').filter(Boolean).map(l => `<div class="small">${inl(l.replace(/^>\s*/, '').replace(/^\*(.*)\*$/, '$1'))}</div>`).join('')}</div>`; }).join('');
    return `<div class="rcard"><button data-rd="${esc(r.p)}" aria-expanded="${open}"><span class="top"><span>${esc(r.spread)}</span><span class="mut small">${esc(r.date)}</span></span><span class="chipsr">${r.cards.map(chipFor).join('')}</span></button>${open ? `<div class="rbody">${secs}<div class="acts"><textarea rows="2" id="addnote" aria-label="Add a note" placeholder="Add a note to this reading"></textarea><button class="pri" data-addn="${esc(r.p)}">Add note</button><button data-copy="${esc(r.p)}">Copy as text</button></div><p class="mut small">Note: <code>${esc(r.p)}</code>. Notes are added to the end; to edit or delete it, open it in Notes.</p></div>` : ''}</div>`; }).join('')}</div>`; }).join('');
}
$('reads').onclick = async e => {
  const b = e.target.closest('[data-rd]'); if (b) { openRead = openRead === b.dataset.rd ? null : b.dataset.rd; return renderReadings(); }
  const c = e.target.closest('[data-copy]'); if (c) { const r = readings.find(x => x.p === c.dataset.copy); try { await navigator.clipboard.writeText(stripFront(r.t)); toast('Copied'); } catch { toast('Copy is not allowed here'); } return; }
  const a = e.target.closest('[data-addn]'); if (a) { const v = $('addnote').value.trim(); if (!v) return; try { await Vault.append(a.dataset.addn, `\n**Note (${ymd()}):** ${v.replace(/\n+/g, ' ')}\n`); toast('Note added' + (Vault.live ? '' : ' (preview only)')); await loadReadings(); } catch (er) { toast(er.message); } }
};
$('rreload').onclick = () => { readFolder = $('rfolder').value.trim().replace(/^\/+|\/+$/g, '') || READ_DEFAULT; keep('storydeck.readings', readFolder); loadReadings(); };

// ---- Tabs ----
document.querySelector('.sdtabs').onclick = e => { const b = e.target.closest('[data-tab]'); if (!b) return; document.querySelectorAll('[data-tab]').forEach(x => x.setAttribute('aria-selected', x === b)); ['draw', 'lib', 'reads'].forEach(t => $('t-' + t).hidden = t !== b.dataset.tab); };

refreshOnFocus(loadReadings);
boot({ sample: SAMPLE, iconName: 'storydeck', ready: async () => { spreadIx = pick('storydeck.spread', 1); $('proj').value = pick('storydeck.project', ''); await loadDeck(); if (spreadIx >= SPREADS.length) spreadIx = 0; renderSpreads(); await loadReadings(); } });
