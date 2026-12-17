const STAGES = ['Idea', 'Planning', 'In progress', 'Draft', 'Scheduled', 'Published'];
const PCOL = { substack: '#c41f80', threads: '#6a2fb0', pinterest: '#a8173a' };
const PLATS = ['Substack', 'Threads', 'Pinterest']; // the only platforms this publication uses
let retired = 0;
const SERIES = [['Old Roots', /^\[old roots\]/i], ['From the Ledger', /^\[from the ledger\]/i], ['Novel', /^\[novel\]/i], ['Paired Musing', /^paired musing/i], ['Five Pillars', /five pillars/i]];
const SKIP = /(^|\/)(categories|campaigns|zz archive|brandkit|references|storydeck printables\/app)(\/|$)/i;
let root = '', posts = [], loose = [], prods = [], plat = '', ser = '', month = new Date(), cur = null;
month.setDate(1);
const clean = v => String(v || '').replace(/\[([^\]]+)\]\([^)]*\)/g, '$1').replace(/\s+[0-9a-f]{32}\b/g, '').replace(/%20/g, ' ').trim();
const stageOf = s => { s = clean(s).toLowerCase(); if (!s) return ''; if (s.startsWith('draft')) return 'Draft'; if (/progress|writing/.test(s)) return 'In progress'; return STAGES.find(x => s.startsWith(x.toLowerCase())) || (s === 'published-original-recovered' ? 'Published' : ''); };
const pDate = s => { s = clean(s); if (!s) return null; const d = /^\d{4}-\d\d-\d\d$/.test(s) ? parseYmd(s) : new Date(s); return isNaN(d) ? null : d; };
const title = (t, p) => (stripFront(t).match(/^#\s+(.+)$/m) || [])[1]?.trim() || baseName(p).replace(/\s+[0-9a-f]{4,32}$/i, '');
// Notion-style "Key: value" lines right under the title, or YAML front matter.
function props(t) {
  const fm = yaml(t), o = {}; for (const [k, v] of Object.entries(fm)) o[k.toLowerCase().replace(/_/g, ' ')] = Array.isArray(v) ? v.join(', ') : v;
  const lines = stripFront(t).split('\n'); let i = lines.findIndex(l => /^#\s/.test(l)); if (i < 0) i = -1;
  for (let j = i + 1, seen = 0; j < Math.min(lines.length, i + 30); j++) { const l = lines[j]; if (!l.trim()) { if (seen) break; continue; } const m = l.match(/^([A-Z][\w /&-]{1,30}):\s*(.*)$/); if (!m) break; seen++; o[m[1].toLowerCase()] = m[2]; o['@' + m[1].toLowerCase()] = { line: j + (t.length - stripFront(t).length ? t.slice(0, t.length - stripFront(t).length).split('\n').length - 1 : 0), raw: l }; }
  return o;
}
async function load(f) {
  root = f ?? root; retired = 0; posts = []; loose = []; prods = [];
  for (const p of await Vault.walk(root, '.md', 6)) {
    const rel = p.slice(root ? root.length + 1 : 0); if (SKIP.test(rel)) continue;
    const t = await Vault.read(p) ?? '', o = props(t), st = stageOf(o.status);
    if (o.product) { prods.push({ p, name: title(t, p), status: clean(o.status), product: clean(o.product) }); continue; }
    const type = clean(o.type);
    if (st && (/article|post|carousel|letter|essay/i.test(type) || /content tracker/i.test(rel))) {
      const name = title(t, p), all = clean(o.platforms || o.platform).split(/\s*,\s*/).filter(Boolean), plats = PLATS.filter(P => all.some(a => a.toLowerCase().includes(P.toLowerCase())));
      if (all.length && !plats.length) { retired++; continue; }
      const d = pDate(o['publish date'] || o['publish_date'] || o.date);
      posts.push({ p, t, name, stage: st, rawStatus: clean(o.status), type: type || 'Article', plats, date: d, campaign: clean(o.campaigns), cat: clean(o.categories), series: (SERIES.find(([, re]) => re.test(name)) || [''])[0], sline: o['@status'] || null, yamlStatus: !o['@status'] && /^status:/m.test(t) });
    } else if (!rel.includes('/') && !o.type) loose.push({ p, name: title(t, p), words: words(t) });
  }
  $('info').textContent = posts.length + ' posts in the tracker' + (retired ? `, ${retired} on retired platforms left out` : '');
  render();
}
const today0 = () => { const d = new Date(); d.setHours(0, 0, 0, 0); return d; };
const late = x => x.stage === 'Scheduled' && x.date && x.date < today0();
const shown = () => { const q = $('q').value.trim().toLowerCase(); return posts.filter(x => (!plat || x.plats.some(p => p.toLowerCase() === plat)) && (!ser || x.series === ser) && (!q || x.name.toLowerCase().includes(q))); };
function chip(id, list, cur, attr, all) { $(id).innerHTML = `<button class="chip" data-${attr}="" aria-pressed="${!cur}">${all}</button>` + list.map(([v, l]) => `<button class="chip" data-${attr}="${esc(v)}" aria-pressed="${cur === v}">${esc(l)}</button>`).join(''); }
function postBtn(x) { const k = PCOL[(x.plats[0] || '').toLowerCase()] || 'var(--moss)'; return `<button class="post ${late(x) ? 'late' : ''}" style="--k:${k}" data-p="${esc(x.p)}"><b>${esc(x.name)}</b><small>${esc([x.type, x.plats.join(', ')].filter(Boolean).join(' · '))}${x.date ? ' · ' + esc(x.date.toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: x.date.getFullYear() === new Date().getFullYear() ? undefined : 'numeric' })) : ''}${late(x) ? ' · <span class="lt">missed date</span>' : ''}</small></button>`; }
function render() {
  chip('plats', PLATS.map(p => [p.toLowerCase(), p]), plat, 'plat', 'All platforms');
  chip('series', SERIES.filter(([s]) => posts.some(x => x.series === s)).map(([s]) => [s, s]), ser, 'ser', 'All series');
  const L = shown(), lateN = posts.filter(late).length, nextSun = (() => { const d = today0(); d.setDate(d.getDate() + ((7 - d.getDay()) % 7)); return d; })();
  const upcoming = posts.filter(x => x.date && x.date >= today0() && x.stage !== 'Published').sort((a, b) => a.date - b.date)[0];
  const pubThisMonth = posts.filter(x => x.stage === 'Published' && x.date && x.date.getMonth() === new Date().getMonth() && x.date.getFullYear() === new Date().getFullYear()).length;
  $('stats').innerHTML = [[posts.filter(x => x.stage === 'Published').length, 'published'], [posts.filter(x => ['Draft', 'In progress', 'Planning'].includes(x.stage)).length, 'in the works'], [posts.filter(x => x.stage === 'Idea').length, 'ideas waiting'], [pubThisMonth, 'published this month'], [upcoming ? upcoming.date.toLocaleDateString(undefined, { month: 'short', day: 'numeric' }) : '—', upcoming ? 'next: ' + upcoming.name.slice(0, 40) : 'nothing dated ahead']].map(([b, s]) => `<div><b>${esc(String(b))}</b><span>${esc(s)}</span></div>`).join('');
  const sunPlanned = posts.some(x => x.date && ymd(x.date) === ymd(nextSun) && x.plats.some(p => /substack/i.test(p)));
  $('alerts').innerHTML = (lateN ? `<div class="alert"><b>${lateN} scheduled post${lateN > 1 ? 's' : ''} missed ${lateN > 1 ? 'their dates' : 'its date'}.</b> They're marked in the Scheduled column: give them a new date or move them back to Draft.</div>` : '') + (!sunPlanned ? `<div class="alert">Nothing on Substack is dated for this Sunday's letter (${esc(nextSun.toLocaleDateString(undefined, { weekday: 'long', month: 'short', day: 'numeric' }))}).</div>` : '');
  $('board').innerHTML = STAGES.map(s => { const xs = L.filter(x => x.stage === s).sort((a, b) => (s === 'Published' ? (b.date || 0) - (a.date || 0) : (a.date || Infinity) - (b.date || Infinity))); return `<div class="lane"><h3>${s} <span>${xs.length}</span></h3>${xs.slice(0, s === 'Published' ? 12 : 99).map(postBtn).join('')}${s === 'Published' && xs.length > 12 ? `<p class="mut small" style="margin:4px">and ${xs.length - 12} more</p>` : ''}</div>`; }).join('');
  calendar(L);
  goal();
  overview();
  $('loose').innerHTML = loose.length ? loose.map(x => `<div class="lp">${esc(x.name)} <span class="mut">· ${fmt(x.words)} words</span></div>`).join('') : '<span class="mut">None. Everything is filed.</span>';
  $('prods').innerHTML = prods.length ? Object.entries(prods.reduce((a, x) => ((a[x.product] ||= []).push(x), a), {})).map(([k, xs]) => `<div class="lp"><b>${esc(k)}</b> · ${xs.length} part${xs.length > 1 ? 's' : ''}<br><span class="mut">${xs.map(x => esc(x.name.replace(new RegExp('^' + k + '\\s*[—-]\\s*'), '')) + ' (' + esc(x.status || '–') + ')').join(', ')}</span></div>`).join('') : '<span class="mut">No notes with <code>product:</code> in their front matter.</span>';
}
function calendar(L) {
  const y = month.getFullYear(), m = month.getMonth(), first = new Date(y, m, 1), start = new Date(first); start.setDate(1 - first.getDay());
  $('mname').textContent = month.toLocaleDateString(undefined, { month: 'long', year: 'numeric' });
  let h = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].map(d => `<div class="h">${d}</div>`).join('');
  for (let i = 0; i < 42; i++) { const d = new Date(start); d.setDate(start.getDate() + i); const xs = L.filter(x => x.date && ymd(x.date) === ymd(d)), sun = d.getDay() === 0, inM = d.getMonth() === m;
    const gap = sun && inM && d >= today0() && !xs.some(x => x.plats.some(p => /substack/i.test(p)));
    h += `<div class="d ${sun ? 'sun' : ''} ${gap ? 'gap' : ''} ${inM ? '' : 'out'} ${ymd(d) === ymd() ? 'today' : ''}" ${gap ? 'title="No Sunday letter planned"' : ''}><span class="n">${d.getDate()}</span>${xs.map(x => `<button class="e" data-p="${esc(x.p)}" style="--k:${PCOL[(x.plats[0] || '').toLowerCase()] || 'var(--moss)'}" title="${esc(x.name)}"><i></i>${esc(x.name)}</button>`).join('')}</div>`;
    if (i >= 34 && d.getMonth() !== m && d.getDay() === 6) break; }
  $('cal').innerHTML = h;
}
function open(p) {
  cur = posts.find(x => x.p === p); if (!cur) return;
  $('dt').textContent = cur.name; $('dm').innerHTML = esc([cur.type, cur.plats.join(', '), cur.date ? cur.date.toDateString() : 'no date', cur.campaign, cur.cat].filter(Boolean).join(' · ')) + '<br><code>' + esc(cur.p.slice(root.length + 1)) + '</code>';
  $('dstat').innerHTML = STAGES.map(s => `<option ${s === cur.stage ? 'selected' : ''}>${s}</option>`).join('');
  $('dsave').disabled = !(cur.sline || cur.yamlStatus); $('dlg').showModal();
}
$('dlg').addEventListener('close', async () => {
  if ($('dlg').returnValue !== 'save' || !cur) return; const ns = $('dstat').value; if (ns === cur.stage) return;
  try {
    const t = await Vault.read(cur.p); if (t !== cur.t) throw new Error('The note changed since it was loaded. Reload and try again.');
    const lines = t.split('\n');
    if (cur.sline) { const i = lines.indexOf(cur.sline.raw); if (i < 0) throw new Error('Status line not found'); await Vault.replaceLine(cur.p, i, lines[i], lines[i].replace(/:\s*.*$/, ': ' + ns)); }
    else { const i = lines.findIndex(l => /^status:/.test(l)); await Vault.replaceLine(cur.p, i, lines[i], 'status: ' + ns.toLowerCase()); }
    toast('Status set to ' + ns + (Vault.live ? '' : ' (preview only)')); await load();
  } catch (e) { toast(e.message); }
});
document.addEventListener('click', e => { const b = e.target.closest('.post[data-p], .e[data-p]'); if (b) open(b.dataset.p); });
$('plats').onclick = e => { const b = e.target.closest('[data-plat]'); if (b) { plat = b.dataset.plat; render(); } };
$('series').onclick = e => { const b = e.target.closest('[data-ser]'); if (b) { ser = b.dataset.ser; render(); } };
$('q').oninput = render;
$('prevm').onclick = () => { month.setMonth(month.getMonth() - 1); render(); };
$('nextm').onclick = () => { month.setMonth(month.getMonth() + 1); render(); };
$('nform').onsubmit = async e => {
  e.preventDefault(); const t = ($('nser').value + $('ntitle').value.trim()).replace(/\n/g, ' '), d = $('ndate').value;
  const dir = (await subFolders(root, 4)).find(x => /content tracker\/content tracker$/i.test(x)) || (await subFolders(root, 3)).find(x => /content tracker$/i.test(x)) || (root ? root + '/' : '') + 'Content Tracker';
  const date = d ? parseYmd(d).toLocaleDateString('en-US', { month: 'long', day: 'numeric', year: 'numeric' }) : '';
  try { const p = await Vault.uniquePath(dir + '/' + safeName(t) + '.md'); await Vault.create(p, `# ${t}\n\nStatus: Idea\nType: ${$('ntype').value}\nPlatforms: ${[...document.querySelectorAll('[name=np]:checked')].map(x => x.value).join(', ') || 'Substack'}\n${date ? 'Publish Date: ' + date + '\n' : ''}\n`); $('nout').textContent = 'Added ' + p.slice(root.length + 1) + (Vault.live ? '' : ' (preview only)'); $('nform').reset(); await load(); } catch (er) { toast(er.message); }
};
refreshOnFocus(() => { if (!$('dlg').open) load(); });
boot({ sample: SAMPLE, iconName: 'publish', ready: () => folderPicker('fsel', 'pub.folder', load, { prefer: [f => /symbiote/i.test(f.replace(/\s/g, ''))] }) });

// Monthly goal: Substack articles published (or dated) this month, week by week.
function goal() {
  const g = +$('mgoal').value || 4, now = new Date(), y = now.getFullYear(), mo = now.getMonth();
  const arts = posts.filter(x => x.date && x.date.getFullYear() === y && x.date.getMonth() === mo && x.plats.some(p => /substack/i.test(p)) && !/post|carousel/i.test(x.type));
  const pub = arts.filter(x => x.stage === 'Published'), planned = arts.filter(x => x.stage !== 'Published');
  $('gbar').style.width = Math.min(100, pub.length / g * 100) + '%';
  $('gline').textContent = `${pub.length} of ${g} published, ${planned.length} more dated this month` + (pub.length + planned.length < g ? `. ${g - pub.length - planned.length} still need a date.` : '.');
  const weeks = []; const d = new Date(y, mo, 1); d.setDate(d.getDate() - d.getDay());
  while (d.getMonth() <= mo && d.getFullYear() <= y || weeks.length === 0) { const s = new Date(d), e = new Date(d); e.setDate(e.getDate() + 6); if (e.getMonth() < mo && e.getFullYear() === y) { d.setDate(d.getDate() + 7); continue; } const xs = arts.filter(x => x.date >= s && x.date <= new Date(e.getFullYear(), e.getMonth(), e.getDate(), 23, 59)); weeks.push({ s, e, xs }); d.setDate(d.getDate() + 7); if (weeks.length > 6) break; }
  $('weeks').innerHTML = weeks.map(w => `<div class="${w.xs.length ? 'ok' : w.e >= today0() ? 'miss' : ''}"><b>${esc(w.s.toLocaleDateString(undefined, { month: 'short', day: 'numeric' }))} – ${esc(w.e.toLocaleDateString(undefined, { month: 'short', day: 'numeric' }))}</b>${w.xs.length ? w.xs.map(x => esc(x.name) + ' <span class="mut">(' + esc(x.stage.toLowerCase()) + ')</span>').join('<br>') : '<span class="mut">No article yet</span>'}</div>`).join('');
}
$('mgoal').value = pick('pub.goal', 4);
$('mgoal').oninput = () => { keep('pub.goal', +$('mgoal').value || 4); goal(); };

function overview() {
  const up = posts.filter(x => x.date && x.date >= today0() && x.stage !== 'Published').sort((a, b) => a.date - b.date).slice(0, 8);
  $('next').innerHTML = up.length ? up.map(x => `<div class="nx"><b>${esc(x.date.toLocaleDateString(undefined, { weekday: 'short', month: 'short', day: 'numeric' }))}</b>${postBtn(x)}</div>`).join('') : '<p class="mut small">Nothing dated ahead. Give a draft a publish date.</p>';
  const cnt = (P, s) => posts.filter(x => x.plats.includes(P) && (s ? s.includes(x.stage) : true)).length;
  $('byplat').innerHTML = '<div class="pr"><span></span><span>Ideas</span><span>In the works</span><span>Scheduled</span><span>Published</span></div>' + PLATS.map(P => `<div class="pr"><span><i style="display:inline-block;width:9px;height:9px;border-radius:50%;background:${PCOL[P.toLowerCase()]};margin-right:6px"></i>${P}</span><span>${cnt(P, ['Idea'])}</span><span>${cnt(P, ['Planning', 'In progress', 'Draft'])}</span><span>${cnt(P, ['Scheduled'])}</span><span>${cnt(P, ['Published'])}</span></div>`).join('');
  $('sers').innerHTML = SERIES.map(([s]) => { const xs = posts.filter(x => x.series === s); if (!xs.length) return ''; const last = xs.filter(x => x.stage === 'Published' && x.date).sort((a, b) => b.date - a.date)[0];
    return `<div class="lp"><b>${esc(s)}</b> · ${xs.length} post${xs.length > 1 ? 's' : ''}, ${xs.filter(x => x.stage === 'Published').length} published${last ? ', last on ' + esc(last.date.toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' })) : ''}</div>`; }).join('') || '<span class="mut">No series prefixes found.</span>';
}
function tab(t) { document.querySelectorAll('#tabs [data-t]').forEach(b => b.setAttribute('aria-selected', b.dataset.t === t)); document.querySelectorAll('.tp').forEach(p => p.hidden = p.id !== 't-' + t); keep('pub.tab', t); }
$('tabs').onclick = e => { const b = e.target.closest('[data-t]'); if (b) tab(b.dataset.t); };
$('tmon').onclick = () => { month = new Date(); month.setDate(1); render(); };
tab(pick('pub.tab', 'over'));
