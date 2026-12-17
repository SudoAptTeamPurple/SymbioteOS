const DEFAULT = '2.Systems/Network Phase Tracker.md';
let path = DEFAULT, text = '', phases = [];
const isRail = h => /parallel|anytime|not blocking|separate rail/i.test(h);
async function find() {
  if (await Vault.exists(DEFAULT)) return DEFAULT;
  const hit = (await Vault.walk('')).find(p => /Network Phase Tracker\.md$/.test(p) && !p.startsWith('SymbioteOS-AD/'));
  return hit || DEFAULT;
}
async function load() {
  path = await find(); text = await Vault.read(path);
  $('src').textContent = 'Reads ' + path + '. Ticking an item changes only that one line of the note.';
  if (text === null) { $('nxt').textContent = 'No Network Phase Tracker note found.'; $('track').innerHTML = ''; return; }
  const tasks = parseTasks(text), lines = text.split('\n');
  // Where I am: bullet lines with a status emoji under that heading.
  let where = [], inW = false;
  for (const l of lines) { if (/^##\s/.test(l)) inW = /where i am/i.test(l); else if (inW && /^\s*[-*]\s+/.test(l)) where.push(l.replace(/^\s*[-*]\s+/, '')); }
  $('where').innerHTML = where.map(w => `<span>${inl(w)}</span>`).join('');
  const map = new Map();
  for (const t of tasks) { const k = t.h2 || 'Other'; if (!map.has(k)) map.set(k, []); map.get(k).push(t); }
  phases = [...map].map(([h, ts]) => ({ h, ts, done: ts.filter(t => t.done).length, crit: /critical path/i.test(h), rail: isRail(h) }));
  const all = tasks.length, dn = tasks.filter(t => t.done).length;
  $('pct').textContent = all ? Math.round(100 * dn / all) + '%' : '–'; $('tot').textContent = dn + ' of ' + all + ' items done';
  const main = phases.filter(p => !p.rail), crit = main.find(p => p.crit && p.done < p.ts.length) || main.find(p => p.done < p.ts.length);
  const nt = crit?.ts.find(t => !t.done);
  $('nxt').innerHTML = nt ? inl(nt.text) : 'Everything on the main track is done.'; $('nxtp').textContent = nt ? crit.h : '';
  $('nxtdo').hidden = !nt; $('nxtdo').onclick = () => tickIt(nt, true);
  const card = (p, i) => { const n = p.ts.find(t => !t.done), full = p.done === p.ts.length;
    const st = full ? 'Done' : p.crit ? 'Critical path' : p.done ? 'In progress' : 'Not started';
    return `<article class="ph ${full ? 'done' : p.crit ? 'crit' : ''}"><div class="st">${st}</div><h3>${inl(p.h)}</h3>
      <div class="bar"><i style="width:${100 * p.done / p.ts.length}%"></i></div><div class="small mut">${p.done} of ${p.ts.length} done</div>
      ${n ? `<div class="nx2"><b>Next</b> ${inl(n.text)}</div>` : ''}
      <details ${p.crit && !full ? 'open' : ''}><summary>All ${p.ts.length} items</summary>${p.ts.map(t => `<label class="task ${t.done ? 'done' : ''}"><input type="checkbox" data-l="${t.line}" ${t.done ? 'checked' : ''}><span>${inl(t.text)}</span></label>`).join('')}</details></article>`; };
  $('track').innerHTML = main.map(card).join('');
  const rails = phases.filter(p => p.rail); $('railh').hidden = !rails.length; $('rails').innerHTML = rails.map(card).join('');
}
async function tickIt(t, on) { try { await Vault.replaceLine(path, t.line, t.raw, toggleLine(t.raw, on)); toast(on ? 'Marked done' : 'Marked not done'); } catch (e) { toast(e.message); } load(); }
document.addEventListener('change', e => { const l = e.target.dataset?.l; if (l === undefined) return; const t = parseTasks(text).find(x => x.line === +l); if (t) tickIt(t, e.target.checked); });
refreshOnFocus(load);
boot({ sample: SAMPLE, ready: load, iconName: 'network' });
