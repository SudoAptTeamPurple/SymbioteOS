const BOARD = 'Board.md';
let mode = 'notes', deck = '', cards = [], pile = '', lanes = [], boardText, dirty = false;
const firstLines = t => stripFront(t).replace(/^#\s+.*\n+/, '').trim().split('\n').filter(l => l.trim()).slice(0, 3).join(' ').slice(0, 220);
const field = (body, k) => (body.match(new RegExp('\\*\\*' + k + ':?\\*\\*:?\\s*(.*)', 'i')) || [])[1]?.trim() || '';
// A deck note (type: story-deck, or three or more ### headings) holds one card per ### section.
function deckCards(p, rel, t) {
  const fm = yaml(t), parts = stripFront(t).split(/^###\s+/m).slice(1);
  if (!(String(fm.type).toLowerCase() === 'story-deck' || parts.length >= 3) || !parts.length) return null;
  const deckName = baseName(p).replace(/^Deck\s+\d+\s*[—–-]\s*/i, '');
  return parts.map(sec => { const [h, ...rest] = sec.split('\n'), body = rest.join('\n'), head = h.trim();
    return { p, id: rel + '#' + head, name: head, pile: deckName, up: field(body, 'Upright'), rev: field(body, 'Reversed'), prompt: field(body, 'Prompt'), anchor: field(body, 'Anchor'), blurb: body.replace(/^#+.*$/gm, '').replace(/^\s*[-*]\s+\*\*[^*]+\*\*:?.*$/gm, '').trim().split('\n').filter(Boolean).slice(0, 2).join(' ').slice(0, 200) }; });
}
function card(c, acts = '', rev = false) {
  const drag = acts.includes('draggable'); acts = acts.replace('draggable', '');
  const lines = c.up || c.rev || c.prompt ? `${rev ? `<p><i class="rv">Reversed</i> ${inl(c.rev || c.up)}</p>` : c.up ? `<p>${inl(c.up)}</p>` : ''}${c.prompt ? `<p class="pr">${inl(c.prompt)}</p>` : ''}` : `<p>${inl(c.blurb)}</p>`;
  return `<div class="icard${rev ? ' rev' : ''}" data-id="${esc(c.id)}" data-rev="${rev ? 1 : ''}" ${drag ? 'draggable="true"' : ''}><b>${esc(c.name)}</b>${lines}<small>${esc([c.pile, c.anchor].filter(Boolean).join(' · '))}</small><div class="acts">${acts}</div></div>`;
}
function parseBoard(t) {
  const L = []; let cur = null;
  for (const l of (t || '').split('\n')) { let m; if ((m = l.match(/^##\s+(.*)/))) L.push(cur = { name: m[1].trim(), items: [] }); else if (cur && (m = l.match(/^\s*[-*]\s+\[\[([^\]|]+)(?:\|[^\]]*)?\]\](\s*\(reversed\))?/))) cur.items.push({ id: m[1].trim(), rev: !!m[2] }); }
  return L;
}
async function load(f) {
  deck = f ?? deck; const pre = deck ? deck + '/' : ''; $('bfile').textContent = pre + BOARD;
  const notes = []; for (const p of await Vault.walk(deck, '.md', 2)) { const r = p.slice(pre.length); if (r === BOARD) continue; notes.push({ p, r, t: await Vault.read(p) ?? '' }); }
  const fromDecks = notes.flatMap(n => deckCards(n.p, n.r.replace(/\.md$/i, ''), n.t) || []);
  cards = fromDecks.length ? fromDecks : notes.filter(n => n.t.trim()).map(n => ({ p: n.p, id: n.r.replace(/\.md$/i, ''), name: baseName(n.p), pile: n.r.includes('/') ? n.r.slice(0, n.r.lastIndexOf('/')) : '', blurb: firstLines(n.t) }));
  mode = fromDecks.length ? 'sections' : 'notes';
  boardText = await Vault.read(pre + BOARD) ?? undefined;
  const parsed = parseBoard(boardText);
  lanes = (parsed.length ? parsed : ['Act One', 'Act Two', 'Act Three'].map(name => ({ name, items: [] }))).map(L => ({ name: L.name, items: L.items.filter(x => cards.some(c => c.id === x.id)) }));
  dirty = false; if (pile && !cards.some(c => c.pile === pile)) pile = '';
  const piles = [...new Set(cards.map(c => c.pile))].filter(Boolean);
  $('pilelist').innerHTML = piles.map(p => `<option value="${esc(p)}">`).join('');
  $('dinfo').textContent = cards.length + ' card' + (cards.length === 1 ? '' : 's') + (mode === 'sections' ? ' in ' + piles.length + ' deck' + (piles.length === 1 ? '' : 's') : '');
  $('piles').innerHTML = piles.length ? `<button class="chip" data-pile="" aria-pressed="${!pile}">All decks</button>` + piles.map(p => `<button class="chip" data-pile="${esc(p)}" aria-pressed="${p === pile}">${esc(p)} ${cards.filter(c => c.pile === p).length}</button>`).join('') : '';
  $('hand').innerHTML = cards.length ? '<div class="empty">Press Shuffle and deal to draw cards.</div>' : '<div class="empty">No cards here yet. Add one below.</div>';
  $('npilel').textContent = mode === 'sections' ? 'Deck' : 'Pile';
  renderBoard(); renderAll();
}
const pool = () => cards.filter(c => !pile || c.pile === pile);
const laneSel = (c, rev) => `<select data-pin="${esc(c.id)}" data-rev="${rev ? 1 : ''}" aria-label="Pin to lane"><option value="">Pin to…</option>${lanes.map((L, i) => `<option value="${i}">${esc(L.name)}</option>`).join('')}</select>`;
function renderAll() { const list = pool(); $('acount').textContent = list.length + ' card' + (list.length === 1 ? '' : 's'); $('all').innerHTML = list.map(c => card(c, laneSel(c))).join(''); }
function renderBoard() {
  $('board').innerHTML = lanes.map((L, i) => `<div class="lane" data-l="${i}"><h3><input value="${esc(L.name)}" data-ln="${i}" aria-label="Lane name"><button class="ghost" data-dl="${i}" aria-label="Remove lane" title="Remove lane" style="min-height:32px;padding:0 10px">×</button></h3>${L.items.map(x => { const c = cards.find(y => y.id === x.id); return c ? card(c, `draggable<button data-un="${esc(x.id)}" data-from="${i}">Unpin</button>`, x.rev) : ''; }).join('') || '<p class="mut small" style="margin:4px">Drop cards here</p>'}</div>`).join('');
  $('saveb').disabled = !dirty; $('dirty').textContent = dirty ? 'Board changed, not saved' : '';
}
function change() { dirty = true; renderBoard(); renderAll(); }
function pin(id, li, rev) { const c = cards.find(x => x.id === id); if (!c || !lanes[li]) return; lanes.forEach(L => L.items = L.items.filter(x => x.id !== id)); lanes[li].items.push({ id, rev }); change(); toast('Pinned to ' + lanes[li].name); }
document.addEventListener('change', e => { const s = e.target.closest('[data-pin]'); if (s && s.value !== '') { pin(s.dataset.pin, +s.value, !!s.dataset.rev); s.value = ''; } });
$('piles').onclick = e => { const b = e.target.closest('[data-pile]'); if (!b) return; pile = b.dataset.pile; $('piles').querySelectorAll('[data-pile]').forEach(x => x.setAttribute('aria-pressed', x === b)); renderAll(); };
$('deal').onclick = () => {
  const list = pool().slice(), n = Math.min(+$('hn').value, list.length);
  for (let i = list.length - 1; i > 0; i--) { const j = crypto.getRandomValues(new Uint32Array(1))[0] % (i + 1); [list[i], list[j]] = [list[j], list[i]]; }
  $('hand').innerHTML = n ? list.slice(0, n).map(c => { const rev = $('revs').checked && !!c.rev && crypto.getRandomValues(new Uint8Array(1))[0] < 77; return card(c, laneSel(c, rev), rev); }).join('') : '<div class="empty">No cards to deal.</div>';
};
$('board').addEventListener('input', e => { const i = e.target.closest('[data-ln]'); if (i) { lanes[+i.dataset.ln].name = i.value.replace(/\n/g, ' ') || 'Lane'; dirty = true; $('saveb').disabled = false; $('dirty').textContent = 'Board changed, not saved'; } });
$('board').addEventListener('click', e => {
  const u = e.target.closest('[data-un]'); if (u) { const L = lanes[+u.dataset.from]; L.items = L.items.filter(x => x.id !== u.dataset.un); change(); }
  const d = e.target.closest('[data-dl]'); if (d) { const L = lanes[+d.dataset.dl]; if (L.items.length && !confirmLane(L)) return; lanes.splice(+d.dataset.dl, 1); change(); }
});
function confirmLane(L) { toast('Unpin the cards in ' + L.name + ' first.'); return false; }
let drag = null;
$('board').addEventListener('dragstart', e => { const c = e.target.closest('.icard'); if (!c) return; drag = { id: c.dataset.id, rev: !!c.dataset.rev }; c.classList.add('drag'); e.dataTransfer.effectAllowed = 'move'; });
$('board').addEventListener('dragover', e => { const l = e.target.closest('.lane'); if (!l || !drag) return; e.preventDefault(); document.querySelectorAll('.lane.over').forEach(x => x.classList.remove('over')); l.classList.add('over'); });
$('board').addEventListener('drop', e => {
  e.preventDefault(); const l = e.target.closest('.lane'); if (!l || !drag) return; const li = +l.dataset.l, it = drag;
  const before = e.target.closest('.icard'); lanes.forEach(L => L.items = L.items.filter(x => x.id !== it.id));
  const at = before && before.dataset.id !== it.id ? lanes[li].items.findIndex(x => x.id === before.dataset.id) : -1;
  if (at >= 0) lanes[li].items.splice(at, 0, it); else lanes[li].items.push(it); drag = null; change();
});
$('board').addEventListener('dragend', () => { drag = null; document.querySelectorAll('.drag,.over').forEach(x => x.classList.remove('drag', 'over')); });
$('addlane').onclick = () => { lanes.push({ name: 'Lane ' + (lanes.length + 1), items: [] }); change(); };
$('saveb').onclick = async () => {
  const txt = `---\ntype: story-board\nupdated: ${ymd()}\n---\n# Board\n\nKept by the Story decks app. Each lane is a heading, each card a link.\n\n` + lanes.map(L => `## ${L.name}\n` + L.items.map(x => `- [[${x.id}]]${x.rev ? ' (reversed)' : ''}`).join('\n')).join('\n\n') + '\n';
  try { await rewriteOwned((deck ? deck + '/' : '') + BOARD, boardText, txt); boardText = txt; dirty = false; renderBoard(); toast('Board saved' + (Vault.live ? '' : ' (preview only)')); } catch (e) { toast(e.message); }
};
$('nform').onsubmit = async e => {
  e.preventDefault(); const t = $('ntitle').value.trim().replace(/\n/g, ' '), body = $('ntext').value.trim(), pl = $('npile').value.trim();
  try {
    if (mode === 'sections') {
      const c = cards.find(x => x.pile === pl) || cards.find(x => x.pile === pile) || cards[0]; if (!c) throw new Error('Pick a deck');
      if (cards.some(x => x.p === c.p && x.name === t)) throw new Error('EEXIST');
      await Vault.append(c.p, `\n### ${t}\n- **Upright:** ${body.replace(/\n+/g, ' ')}\n- **Reversed:** \n- **Prompt:** \n- **Anchor:** \n`);
    } else {
      const p = (deck ? deck + '/' : '') + (pl ? pl.split('/').map(safeName).join('/') + '/' : '') + safeName(t) + '.md';
      await Vault.create(p, `# ${t}\n\n${body}\n`);
    }
    $('nform').reset(); const keepLanes = dirty ? lanes : null; await load(); if (keepLanes) { lanes = keepLanes; dirty = true; renderBoard(); } toast('Card added' + (Vault.live ? '' : ' (preview only)'));
  } catch (er) { toast(er.message.startsWith('EEXIST') ? 'A card with that title is already there.' : er.message); }
};
refreshOnFocus(() => dirty || load());
boot({ sample: SAMPLE, iconName: 'decks', ready: () => folderPicker('fsel', 'decks.folder', load, { deep: true, depth: 3, prefer: [f => /^Example/i.test(f) && /deck/i.test(f.split('/').pop()), f => /deck/i.test(f.split('/').pop())] }) });
