const ORDER = 'Manuscript.md';
let folder = '', items = [], orderText, dirty = false;
const isChapter = p => !/(^|\/)Exports\//.test(p) && !/^(Manuscript|Untitled( \d+)?|Chapter Index)$/i.test(baseName(p));
const byChapter = (a, b) => chapterNo(baseName(a)) - chapterNo(baseName(b)) || sceneNo(baseName(a)) - sceneNo(baseName(b)) || a.localeCompare(b, undefined, { numeric: true });
// Status from front matter, else from a title suffix like "(revised)" or "— Outline (working)".
const statusOf = (fm, name) => (fm.status || (name.match(/\(([^)]+)\)\s*$/) || [])[1] || (/outline/i.test(name) ? 'outline' : '')).toLowerCase();
function parseOrder(t) { return [...(t || '').matchAll(/^\s*\d+\.\s+\[\[([^\]|#]+)/gm)].map(m => m[1].trim()); }
async function load(f) {
  folder = f ?? folder; $('ofile').textContent = (folder ? folder + '/' : '') + ORDER;
  const pre = folder ? folder + '/' : '';
  const files = (await Vault.walk(folder, '.md', 3)).filter(p => isChapter(p.slice(pre.length)));
  orderText = await Vault.read(pre + ORDER) ?? undefined;
  const rels = files.map(p => p.slice(pre.length).replace(/\.md$/i, ''));
  const ord = parseOrder(orderText).filter(r => rels.includes(r));
  const rest = rels.filter(r => !ord.includes(r)).sort(byChapter);
  items = [];
  for (const r of [...ord, ...rest]) { const t = await Vault.read(pre + r + '.md') ?? ''; if (!t.trim()) continue; const fm = yaml(t); items.push({ rel: r, words: words(t), status: statusOf(fm, baseName(r)), pov: typeof fm.pov === 'string' ? fm.pov : '', text: t }); }
  const ft = frontmatter(orderText || ''); $('target').value = pick('target:' + folder, +ft.target || 80000);
  dirty = false; render();
}
function render() {
  const max = Math.max(1, ...items.map(i => i.words)), total = items.reduce((s, i) => s + i.words, 0), target = +$('target').value || 0;
  $('list').innerHTML = items.length ? items.map((it, i) => `<li draggable="true" data-i="${i}"><span class="n">${i + 1}</span><span class="t"><b>${esc(baseName(it.rel))}${it.status ? `<span class="st">${esc(it.status)}</span>` : ''}</b><small>${esc([it.rel.includes('/') ? it.rel.slice(0, it.rel.lastIndexOf('/')) : '', it.pov ? 'POV ' + it.pov : ''].filter(Boolean).join(' · '))}</small></span><span class="w">${fmt(it.words)}<div class="bar"><i style="width:${it.words / max * 100}%"></i></div></span><span class="mv"><button data-up="${i}" aria-label="Move up" ${i ? '' : 'disabled'}>↑</button><button data-dn="${i}" aria-label="Move down" ${i < items.length - 1 ? '' : 'disabled'}>↓</button></span></li>`).join('')
    : '<li class="empty" style="display:block;cursor:default">No notes in this folder yet. Pick the folder that holds your chapters or scenes.</li>';
  const done = items.filter(i => /final|done|revised|author-confirmed/.test(i.status)).length;
  $('stats').innerHTML = [[fmt(total), 'words in the draft'], [items.length, 'chapters and scenes'], [total && total < 250 ? '<1' : fmt(Math.round(total / 250)), 'pages, at 250 words a page'], [items.length ? fmt(Math.round(total / items.length)) : 0, 'words on average'], [done + ' of ' + items.length, 'revised or final']].map(([b, s]) => `<div><b>${b}</b><span>${s}</span></div>`).join('');
  $('tbar').style.width = Math.min(100, target ? total / target * 100 : 0) + '%';
  $('tline').textContent = target ? (total >= target ? `Target reached: ${fmt(total)} of ${fmt(target)} words.` : `${fmt(target - total)} words to go, ${Math.round(total / target * 100)}% of ${fmt(target)}.`) : 'Set a target to see progress.';
  const by = {}; items.forEach(i => { const k = i.status || 'no status'; by[k] = (by[k] || 0) + 1; });
  $('sbars').innerHTML = Object.entries(by).sort((a, b) => b[1] - a[1]).map(([k, n]) => `<div class="srow"><span>${esc(k)}</span><div class="bar"><i style="width:${n / items.length * 100}%"></i></div><span>${n}</span></div>`).join('') || '<p class="mut small">Add <code>status: draft</code> to a chapter\'s front matter, or end its name with (draft), to track it here.</p>';
  $('saveo').disabled = !dirty; $('dirty').textContent = dirty ? 'Order changed, not saved' : '';
}
function move(a, b) { if (b < 0 || b >= items.length || a === b) return; const [x] = items.splice(a, 1); items.splice(b, 0, x); dirty = true; render(); }
$('list').onclick = e => { const u = e.target.closest('[data-up]'), d = e.target.closest('[data-dn]'); if (u) move(+u.dataset.up, +u.dataset.up - 1); if (d) move(+d.dataset.dn, +d.dataset.dn + 1); };
let dragI = -1;
$('list').addEventListener('dragstart', e => { const li = e.target.closest('li[data-i]'); if (!li) return; dragI = +li.dataset.i; li.classList.add('drag'); e.dataTransfer.effectAllowed = 'move'; });
$('list').addEventListener('dragover', e => { const li = e.target.closest('li[data-i]'); if (!li || dragI < 0) return; e.preventDefault(); document.querySelectorAll('.over').forEach(x => x.classList.remove('over')); li.classList.add('over'); });
$('list').addEventListener('drop', e => { e.preventDefault(); const li = e.target.closest('li[data-i]'); if (li) move(dragI, +li.dataset.i); dragI = -1; });
$('list').addEventListener('dragend', () => { dragI = -1; document.querySelectorAll('.drag,.over').forEach(x => x.classList.remove('drag', 'over')); });
$('target').oninput = () => { keep('target:' + folder, +$('target').value || 0); render(); };
$('saveo').onclick = async () => {
  const pre = folder ? folder + '/' : '';
  const txt = `---\ntype: manuscript-order\ntarget: ${+$('target').value || 0}\nupdated: ${ymd()}\n---\n# Manuscript order\n\nKept by the Manuscript app. Reorder there, or edit this list by hand.\n\n` + items.map((it, i) => `${i + 1}. [[${it.rel}]]`).join('\n') + '\n';
  try { await rewriteOwned(pre + ORDER, orderText, txt); orderText = txt; dirty = false; render(); toast('Order saved' + (Vault.live ? '' : ' (preview only)')); } catch (e) { toast(e.message); }
};
const bookName = () => { const s = folder.split('/'); return (s.length > 1 && /chapter|manuscript|draft|scene/i.test(s[s.length - 1]) ? s[s.length - 2] : s[s.length - 1]) || 'Manuscript'; };
function draft() {
  const title = bookName();
  return `# ${title}\n\n` + items.map(it => { const body = stripFront(it.text).replace(/^#\s+.*\n+/, '').trim(); return ($('headings').checked ? `## ${baseName(it.rel).replace(/^\d+[\s._-]+/, '')}\n\n` : '') + body; }).join('\n\n---\n\n') + '\n';
}
$('compile').onclick = async () => {
  if (!items.length) return toast('Nothing to compile yet.');
  try { const pre = folder ? folder + '/' : ''; const p = await Vault.uniquePath(`${pre}Exports/${safeName(bookName())} draft ${ymd()}.md`); await Vault.create(p, draft()); $('cout').textContent = 'Saved ' + p + (Vault.live ? '' : ' (preview only)'); toast('Draft compiled'); } catch (e) { toast(e.message); }
};
$('copy').onclick = async () => { try { await navigator.clipboard.writeText(draft()); toast('Draft copied'); } catch { toast('Copy was blocked here. Use Compile draft instead.'); } };
refreshOnFocus(() => dirty || load());
boot({ sample: SAMPLE, iconName: 'manuscript', ready: () => folderPicker('fsel', 'ms.folder', load, { deep: true, depth: 3, prefer: [f => /^Example/i.test(f) && /chapter|manuscript|draft|scene/i.test(f.split('/').pop()), f => /chapter|manuscript|draft|scenes/i.test(f)] }) });
