const LENS = [10, 15, 25, 45, 60];
let mins = pick('sprint.mins', 25), left = mins * 60, timer = null, startedAt = null, startWords = null, notePath = null, ddir = 'Daily';
const goal = () => +$('goal').value || 500;
const drel = d => ddir + '/' + ymd(d) + '.md';
const clock = s => pad(Math.floor(s / 60)) + ':' + pad(s % 60);
// Preview: a few past sprints so the chart has something to show.
(() => { const t = new Date(); [1, 2, 3, 5, 6, 8, 9, 12].forEach(i => { const d = new Date(t); d.setDate(t.getDate() - i); SAMPLE['Daily/' + ymd(d) + '.md'] = `# ${ymd(d)}\n\n## ✍️ Sprint 09:30\n**Minutes:** 25 · **Words:** ${300 + (i * 137) % 500}\n`; }); })();
function parseSprints(t) { return [...(t || '').matchAll(/^## ✍️ Sprint (\d\d:\d\d)\n([^\n]*)(?:\n\*\*Note:\*\*\s*([^\n]*))?/gm)].map(m => ({ time: m[1], mins: +(m[2].match(/\*\*Minutes:\*\*\s*(\d+)/) || [])[1] || 0, words: +(m[2].match(/\*\*Words:\*\*\s*(\d+)/) || [])[1] || 0, on: (m[2].match(/\*\*On:\*\*\s*\[\[([^\]|]+)/) || [])[1] || '', note: m[3] || '' })); }
function lens() { $('lens').innerHTML = LENS.map(m => `<button class="chip" data-m="${m}" aria-pressed="${m === mins}" ${timer ? 'disabled' : ''}>${m} min</button>`).join(''); }
$('lens').onclick = e => { const b = e.target.closest('[data-m]'); if (!b || timer) return; mins = +b.dataset.m; keep('sprint.mins', mins); left = mins * 60; tick(); lens(); };
function tick() { $('clock').textContent = clock(left); $('ring').style.setProperty('--p', startedAt ? (1 - left / (mins * 60)) * 100 : 0); }
async function noteWords() { if (!notePath) return null; const t = await Vault.read(notePath); return t === null ? null : words(t); }
let lastLive = 0;
async function step() {
  left = Math.max(0, left - 1); tick();
  if (notePath && Date.now() - lastLive > 8000) { lastLive = Date.now(); const w = await noteWords(); if (w !== null && startWords !== null) $('live').textContent = Math.max(0, w - startWords) + ' words so far'; }
  if (!left) finish(true);
}
$('start').onclick = async () => {
  const n = $('note').value.trim(); notePath = null;
  if (n) { notePath = [...$('notes').options].map(o => o.value).find(v => v === n || baseName(v) === n) || null; if (!notePath) return toast('No note called that. Pick one from the list, or leave it empty.'); }
  startWords = await noteWords(); startedAt = new Date(); left = mins * 60; lastLive = Date.now();
  timer = setInterval(step, 1000); $('start').hidden = true; $('pause').hidden = $('stop').hidden = false; $('done').hidden = true; $('pause').textContent = 'Pause';
  $('live').textContent = notePath ? 'Counting words in ' + baseName(notePath) : 'Write!'; lens(); tick();
};
$('pause').onclick = () => { if (timer) { clearInterval(timer); timer = null; $('pause').textContent = 'Resume'; $('live').textContent = 'Paused'; } else { timer = setInterval(step, 1000); $('pause').textContent = 'Pause'; $('live').textContent = 'Write!'; } };
$('stop').onclick = () => finish(false);
function chime() { try { const a = new AudioContext(), o = a.createOscillator(), g = a.createGain(); o.frequency.value = 660; g.gain.setValueAtTime(.2, a.currentTime); g.gain.exponentialRampToValueAtTime(.001, a.currentTime + 1.2); o.connect(g).connect(a.destination); o.start(); o.stop(a.currentTime + 1.2); } catch { } }
async function finish(rang) {
  clearInterval(timer); timer = null; if (rang) chime();
  const w = await noteWords(); $('wrote').value = w !== null && startWords !== null ? Math.max(0, w - startWords) : '';
  $('pause').hidden = $('stop').hidden = true; $('done').hidden = false; $('live').textContent = rang ? 'Time!' : 'Stopped early'; $('wrote').focus(); lens();
}
function reset() { startedAt = null; left = mins * 60; $('done').hidden = true; $('start').hidden = false; $('live').textContent = 'Ready'; $('done').reset(); tick(); lens(); }
$('skip').onclick = reset;
$('done').onsubmit = async e => {
  e.preventDefault(); const spent = Math.max(1, Math.round((Date.now() - startedAt) / 60000)), wn = +$('wrote').value || 0, line = $('dnote').value.trim().replace(/\n+/g, ' ');
  const block = `\n## ✍️ Sprint ${hm(startedAt)}\n**Minutes:** ${Math.min(spent, mins)} · **Words:** ${wn}${notePath ? ` · **On:** [[${notePath.replace(/\.md$/i, '')}|${baseName(notePath)}]]` : ''}\n${line ? '**Note:** ' + line + '\n' : ''}`;
  try { const p = drel(new Date()); if (!(await Vault.exists(p))) await Vault.create(p, `# ${ymd()}\n`); await Vault.append(p, block); toast('Sprint logged' + (Vault.live ? '' : ' (preview only)')); reset(); stats(); } catch (er) { toast("Couldn't log it: " + er.message); }
};
$('goal').oninput = () => { keep('sprint.goal', goal()); stats(); };
async function stats() {
  $('dfile').textContent = drel(new Date());
  const days = []; for (let i = 29; i >= 0; i--) { const d = new Date(); d.setDate(d.getDate() - i); const s = parseSprints(await Vault.read(drel(d))); days.push({ d, s, w: s.reduce((a, x) => a + x.words, 0) }); }
  const today = days[29], g = goal(); $('tw').textContent = fmt(today.w); $('tbar').style.width = Math.min(100, today.w / g * 100) + '%';
  let streak = 0; for (let i = 29; i >= 0; i--) { if (days[i].w >= g) streak++; else if (i === 29) continue; else break; }
  const total = days.reduce((a, x) => a + x.w, 0), best = Math.max(...days.map(x => x.w));
  $('kpis').innerHTML = [[streak, 'day streak at goal'], [fmt(total), 'words in 30 days'], [fmt(best), 'best day']].map(([b, s]) => `<div><b>${b}</b><span>${s}</span></div>`).join('');
  $('tlist').innerHTML = today.s.length ? today.s.map(x => `<div class="sp"><b>${esc(x.time)}</b> · ${x.mins} min · ${fmt(x.words)} words${x.on ? ' · ' + esc(baseName(x.on)) : ''}${x.note ? '<br><span class="mut">' + inl(x.note) + '</span>' : ''}</div>`).join('') : '<span class="mut">No sprints yet today.</span>';
  const max = Math.max(g * 1.2, best, 1);
  $('hist').innerHTML = days.map(x => `<i class="${x.w >= g ? 'met' : ''}" style="height:${x.w / max * 100}%" title="${esc(ymd(x.d))}: ${x.w} words"></i>`).join('') + `<div class="gl" style="bottom:${g / max * 100}%"></div>`;
}
async function ready() {
  ddir = await dailyDir(); $('goal').value = pick('sprint.goal', 500);
  $('notes').innerHTML = (await Vault.walk('', '.md', 6)).filter(p => !/^(\d+\.)?\s*(Daily|Journal|Templates?)\b|\/Daily\//i.test(p)).map(p => `<option value="${esc(p)}">${esc(baseName(p))}</option>`).join('');
  lens(); tick(); stats();
}
refreshOnFocus(() => { if (!timer) stats(); });
boot({ sample: SAMPLE, iconName: 'sprints', ready });
