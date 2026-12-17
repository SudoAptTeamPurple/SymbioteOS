const MOODS = ['Low', 'Flat', 'Okay', 'Good', 'Great'], ENERGY = ['Empty', 'Low', 'Steady', 'Good', 'High'];
const DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const TEMPLATE_FALLBACK = '# {{date}}\n\n## 🎯 Top 3\n- [ ]\n- [ ]\n- [ ]\n\n## 📝 Captures\n-\n\n## 🔁 Reflection\n**Win:** \n**Friction:** \n**Tomorrow:** \n';
let day = new Date(), mood = 0, energy = 0, cur = null;
const rel = d => '5.Journal/Daily/' + ymd(d) + '.md';
// Sample history so the preview has something to show.
(() => { const t = new Date(); for (let i = 1; i <= 9; i++) { if (i === 4) continue; const d = new Date(t); d.setDate(t.getDate() - i);
  const m = 2 + (i * 7) % 4, e = 1 + (i * 3) % 5;
  SAMPLE['5.Journal/Daily/' + ymd(d) + '.md'] = `# ${ymd(d)} (${DAYS[d.getDay()]})\n\n## 🎯 Top 3\n- [x] Sample priority\n- [${i % 2 ? 'x' : ' '}] Sample errand\n- [ ] Sample stretch goal\n\n## ⚡ Check-in 09:1${i % 10}\n**Mood:** ${m}/5 ${MOODS[m - 1]} · **Energy:** ${e}/5 ${ENERGY[e - 1]}\n`; } })();

function chips(id, labels, get, set) {
  $(id).innerHTML = labels.map((l, i) => `<button class="chip" data-v="${i + 1}" aria-pressed="${get() === i + 1}" title="${i + 1} of 5">${l}</button>`).join('');
  $(id).onclick = e => { const b = e.target.closest('button'); if (!b) return; set(+b.dataset.v === get() ? 0 : +b.dataset.v); chips(id, labels, get, set); };
}
function parseChecks(text) {
  const out = [];
  const lines = text.split('\n'); let i = 0;
  while (i < lines.length) {
    const h = lines[i].match(/^## ⚡ Check-in (\d\d:\d\d)/);
    if (h) { let j = i + 1, body = []; while (j < lines.length && !/^## /.test(lines[j])) body.push(lines[j++]);
      const b = body.join('\n'), mm = b.match(/\*\*Mood:\*\*\s*(\d)\/5/), ee = b.match(/\*\*Energy:\*\*\s*(\d)\/5/), nn = b.match(/\*\*Note:\*\*\s*(.*)/);
      out.push({ time: h[1], mood: mm ? +mm[1] : 0, energy: ee ? +ee[1] : 0, note: nn ? nn[1] : '' }); i = j; } else i++;
  }
  return out;
}
const isThree = t => /Top 3/i.test(t.h2) || /Today's three/i.test(t.h3);
async function load() {
  $('dname').textContent = day.toLocaleDateString(undefined, { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
  $('dfile').textContent = rel(day); $('next').disabled = ymd(day) >= ymd();
  cur = await Vault.read(rel(day));
  const tasks = cur ? parseTasks(cur).filter(t => isThree(t) && t.text.trim()) : [];
  $('tasks').innerHTML = tasks.length ? tasks.map((t, i) => `<label class="task ${t.done ? 'done' : ''}"><input type="checkbox" data-i="${i}" ${t.done ? 'checked' : ''}><span>${inl(t.text)}</span></label>`).join('')
    : `<div class="empty">${cur ? 'No three set for this day yet.' : 'No note for this day yet. Saving a check-in creates it from your Daily Template.'}</div>`;
  $('tasks').onchange = async e => { const t = tasks[+e.target.dataset.i]; try { await Vault.replaceLine(rel(day), t.line, t.raw, toggleLine(t.raw, e.target.checked)); toast(e.target.checked ? 'Ticked off' : 'Unticked'); } catch (er) { toast(er.message); } load(); };
  const cs = cur ? parseChecks(cur) : [];
  $('checks').innerHTML = cs.length ? cs.map(c => `<div class="ci"><b>${esc(c.time)}</b> · mood ${c.mood ? c.mood + '/5 ' + MOODS[c.mood - 1] : '–'} · energy ${c.energy ? c.energy + '/5 ' + ENERGY[c.energy - 1] : '–'}${c.note ? '<br>' + inl(c.note) : ''}</div>`).join('') : '<span class="mut">None yet.</span>';
  const last = cs[cs.length - 1];
  if (last && !mood && !energy) { mood = last.mood; energy = last.energy; }
  chips('mood', MOODS, () => mood, v => mood = v); chips('energy', ENERGY, () => energy, v => energy = v);
  hist();
}
async function hist() {
  const cells = [];
  for (let i = 13; i >= 0; i--) { const d = new Date(); d.setDate(d.getDate() - i);
    const t = await Vault.read(rel(d)); const c = t ? parseChecks(t).pop() : null;
    const th = t ? parseTasks(t).filter(x => isThree(x) && x.text.trim()) : [];
    cells.push({ d, c, done: th.filter(x => x.done).length, n: th.length }); }
  $('hist').innerHTML = cells.map((x, i) => `<div class="d ${ymd(x.d) === ymd(day) ? 'sel' : ''}" data-i="${i}" title="${esc(ymd(x.d))}${x.c ? ' · mood ' + x.c.mood + ' · energy ' + x.c.energy : ''}"><div class="tk">${x.n ? x.done + '/' + x.n : ''}</div><div class="bars"><i style="height:${(x.c?.mood || 0) * 20}%"></i><i class="e" style="height:${(x.c?.energy || 0) * 20}%"></i></div><div class="lbl">${DAYS[x.d.getDay()][0]}${x.d.getDate()}</div></div>`).join('');
  $('hist').onclick = e => { const c = e.target.closest('.d'); if (!c) return; day = cells[+c.dataset.i].d; mood = energy = 0; load(); };
}
async function save() {
  const three = ['t1', 't2', 't3'].map(id => $(id).value.trim()).filter(Boolean), note = $('note').value.trim();
  if (!mood && !energy && !three.length && !note) return toast('Pick a mood or energy, or write something first.');
  $('save').disabled = true;
  try {
    const p = rel(day), d = day;
    let text = await Vault.read(p);
    if (text === null) {
      const tpl = (await Vault.read('6.Templates/Daily Template.md')) ?? TEMPLATE_FALLBACK;
      text = tpl.replace(/\{\{date\}\}/g, ymd(d) + ' (' + DAYS[d.getDay()] + ')').replace(/\{\{title\}\}/g, ymd(d)).replace(/\{\{time\}\}/g, hm()).replace(/\{\{content\}\}/g, '');
      await Vault.create(p, text);
    }
    // Fill empty "- [ ]" slots under Top 3; anything left over goes in the check-in.
    let rest = [...three];
    for (const t of parseTasks(text)) { if (!rest.length) break; if (/Top 3/i.test(t.h2) && !t.text.trim()) { text = await Vault.replaceLine(p, t.line, t.raw, t.raw.replace(/\]\s*$/, '] ') + rest.shift()); } }
    const parts = [];
    if (mood || energy) parts.push([mood ? `**Mood:** ${mood}/5 ${MOODS[mood - 1]}` : '', energy ? `**Energy:** ${energy}/5 ${ENERGY[energy - 1]}` : ''].filter(Boolean).join(' · '));
    if (note) parts.push('**Note:** ' + note.replace(/\n+/g, ' '));
    if (rest.length) parts.push("### Today's three\n" + rest.map(x => '- [ ] ' + x).join('\n'));
    await Vault.append(p, `\n## ⚡ Check-in ${hm()}\n${parts.join('\n')}\n`);
    ['t1', 't2', 't3', 'note'].forEach(id => $(id).value = '');
    $('saved').textContent = 'Saved to ' + p + (Vault.live ? '' : ' (preview only)');
    toast('Check-in saved');
  } catch (e) { toast('Couldn\'t save: ' + e.message); }
  $('save').disabled = false; load();
}
$('save').onclick = save;
$('prev').onclick = () => { day = new Date(day); day.setDate(day.getDate() - 1); mood = energy = 0; load(); };
$('next').onclick = () => { day = new Date(day); day.setDate(day.getDate() + 1); mood = energy = 0; load(); };
$('tod').onclick = () => { day = new Date(); mood = energy = 0; load(); };
chips('mood', MOODS, () => mood, v => mood = v); chips('energy', ENERGY, () => energy, v => energy = v);
refreshOnFocus(load);
boot({ sample: SAMPLE, ready: load, iconName: 'journal' });
