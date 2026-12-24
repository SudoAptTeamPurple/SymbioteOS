{
/* Calendar: items are { id, d: 'YYYY-MM-DD', tm: 'HH:MM' or '' for all day, len: minutes, ch, title, notes, done }.
   They live in the app's own data (collection sos_items). */
const $ = id => document.getElementById(id);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
// name, mark (so a type never depends on colour alone), label in exported files, default minutes
const CH = { build: ['Build', '◆', '🛠 BUILD', 120], ship: ['Ship', '▲', '🚀 SHIP', 30], deadline: ['Deadline', '!', '⏳ DEADLINE', 30], review: ['Review', '○', '🔍 REVIEW', 30], event: ['Event', '•', '', 60] };
const COLL = 'sos_items';
const pd = s => { const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d); };
const two = n => String(n).padStart(2, '0');
const key = d => d.getFullYear() + '-' + two(d.getMonth() + 1) + '-' + two(d.getDate());
const today = () => key(new Date());
const fmt = d => d.toLocaleDateString(undefined, { weekday: 'long', month: 'long', day: 'numeric' });
const when = tm => tm ? new Date(2000, 0, 1, ...tm.split(':').map(Number)).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' }) : 'All day';
const byTime = (a, b) => a.tm < b.tm ? -1 : a.tm > b.tm ? 1 : a.title.localeCompare(b.title);
const kind = x => CH[x.ch] ? x.ch : 'event';
let items = [], db = null, sel = today(), shown = pd(sel), on = new Set(Object.keys(CH)), undo = null;
shown.setDate(1);

/* ---------- drawing ---------- */
$('keys').innerHTML = Object.entries(CH).map(([k, [n, m]]) => `<button class="mfc k-${k}" aria-pressed="true" data-k="${k}"><i aria-hidden="true">${m}</i>${n}</button>`).join('');
$('keys').onclick = e => { const b = e.target.closest('button'); if (!b) return; const k = b.dataset.k; on.has(k) ? on.delete(k) : on.add(k); b.setAttribute('aria-pressed', on.has(k)); draw(); };
function draw() {
  const by = {}; items.filter(i => on.has(kind(i))).sort(byTime).forEach(i => (by[i.d] ||= []).push(i));
  $('month').textContent = shown.toLocaleDateString(undefined, { month: 'long', year: 'numeric' });
  const d = new Date(shown); d.setDate(1 - d.getDay());
  const t = today(); let h = '';
  do {
    h += '<div class="week">';
    for (let i = 0; i < 7; i++, d.setDate(d.getDate() + 1)) {
      const k = key(d), it = by[k] || [];
      h += `<button class="day${d.getMonth() !== shown.getMonth() ? ' out' : ''}${k === t ? ' today' : ''}" data-d="${k}" aria-pressed="${k === sel}" tabindex="${k === sel ? 0 : -1}" aria-label="${esc(fmt(d))}${k === t ? ', today' : ''}, ${it.length} ${it.length === 1 ? 'item' : 'items'}"><span class="n">${d.getDate()}</span>${it.slice(0, 4).map(x => `<span class="it k-${kind(x)}${x.done ? ' done' : ''}"><i>${x.done ? '✓' : CH[kind(x)][1]}</i>${esc(x.title)}</span>`).join('')}${it.length > 4 ? `<span class="more">${it.length - 4} more</span>` : ''}</button>`;
    }
    h += '</div>';
  } while (d.getMonth() === shown.getMonth());
  $('cal').innerHTML = h;
  if (!$('cal').querySelector('[tabindex="0"]')) $('cal').querySelector('.day:not(.out)').tabIndex = 0;
  const open = items.filter(i => !i.done).length, nx = items.filter(i => i.ch === 'deadline' && !i.done && i.d >= t).sort((a, b) => a.d < b.d ? -1 : 1)[0];
  $('prog').textContent = items.length ? `${open} open, ${items.length - open} done` : 'Nothing planned yet. Pick a day and press Add, or import an .ics file.';
  $('next').innerHTML = nx ? `Next deadline: <b>${esc(nx.title)}</b>, ${esc(fmt(pd(nx.d)))}` : '';
  list();
}
function list() {
  $('ph').textContent = fmt(pd(sel));
  const it = items.filter(i => i.d === sel && on.has(kind(i))).sort(byTime);
  $('pl').innerHTML = it.length ? it.map(x => `<li class="k-${kind(x)}${x.done ? ' done' : ''}"><input type="checkbox" data-t="${esc(x.id)}" ${x.done ? 'checked' : ''} aria-label="Done: ${esc(x.title)}"><div><b>${esc(x.title)}</b><span>${esc(when(x.tm))} · ${CH[kind(x)][0]}</span>${x.notes ? `<p>${esc(x.notes)}</p>` : ''}</div><button class="ghost" data-e="${esc(x.id)}" aria-label="Edit ${esc(x.title)}">Edit</button></li>`).join('') : '<li class="empty">Nothing on this day.</li>';
}
function pick(k, focus) { sel = k; const d = pd(k); if (d.getMonth() !== shown.getMonth() || d.getFullYear() !== shown.getFullYear()) shown = new Date(d.getFullYear(), d.getMonth(), 1); $('ed').innerHTML = ''; draw(); if (focus) $('cal').querySelector(`[data-d="${k}"]`)?.focus(); }
const move = n => { shown = new Date(shown.getFullYear(), shown.getMonth() + n, 1); draw(); };
$('prev').onclick = () => move(-1); $('nextm').onclick = () => move(1); $('tod').onclick = () => pick(today());
$('cal').onclick = e => { const b = e.target.closest('.day'); if (b) pick(b.dataset.d, true); };
$('cal').onkeydown = e => { const n = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -7, ArrowDown: 7 }[e.key], b = e.target.closest('.day'); if (!n || !b) return; e.preventDefault(); const d = pd(b.dataset.d); d.setDate(d.getDate() + n); pick(key(d), true); };

/* ---------- editing ---------- */
const blank = () => ({ id: '', d: sel, tm: '10:00', len: 60, ch: 'event', title: '', notes: '', done: false });
function form(x) {
  $('ed').innerHTML = `<form id="f"><label class="wide">Title<input id="fT" required maxlength="200" value="${esc(x.title)}"></label>
  <label>Type<select id="fC">${Object.entries(CH).map(([k, [n]]) => `<option value="${k}" ${k === kind(x) ? 'selected' : ''}>${n}</option>`).join('')}</select></label><label>Date<input type="date" id="fD" required value="${esc(x.d)}"></label>
  <label>Starts<input type="time" id="fM" value="${esc(x.tm)}"></label><label>Minutes<input type="number" id="fL" min="5" max="1440" step="5" value="${x.len || CH[kind(x)][3]}"></label>
  <p class="note wide">Leave Starts empty for an all-day item.</p>
  <label class="wide">Notes<textarea id="fN">${esc(x.notes)}</textarea></label>
  <div class="btns"><button class="act" type="submit">Save</button><button class="ghost" type="button" id="fX">Cancel</button>${x.id ? '<button class="ghost del" type="button" id="fDel">Delete</button>' : ''}</div></form>`;
  $('fT').focus(); $('f').scrollIntoView({ block: 'nearest' });
  $('f').onsubmit = e => { e.preventDefault(); const n = { ...x, title: $('fT').value.trim(), d: $('fD').value, tm: $('fM').value, len: +$('fL').value || 30, ch: $('fC').value, notes: $('fN').value };
    if (!n.title) return; if (!n.id) n.id = 'u' + Date.now().toString(36); save(n); pick(n.d); };
  $('fX').onclick = () => { $('ed').innerHTML = ''; };
  if (x.id) $('fDel').onclick = () => { remove(x); $('ed').innerHTML = ''; };
}
const failed = (what, e) => toast(`Couldn't ${what}: ${e.message}`);
async function save(n) { const i = items.findIndex(x => x.id === n.id); i < 0 ? items.push(n) : items[i] = n; draw(); if (db) try { await db.doc(COLL + '/' + n.id).set(n); } catch (e) { failed('save', e); } }
async function remove(x) { items = items.filter(i => i.id !== x.id); undo = x; draw(); toast('Deleted “' + x.title + '”', true); if (db) try { await db.doc(COLL + '/' + x.id).delete(); } catch (e) { failed('delete', e); } }
let tt; function toast(m, u) { $('tmsg').textContent = m; $('undo').hidden = !u; $('toast').hidden = false; clearTimeout(tt); tt = setTimeout(() => $('toast').hidden = true, 6000); }
$('undo').onclick = () => { if (undo) save(undo); undo = null; $('toast').hidden = true; };
$('pl').onclick = e => { const c = e.target.closest('[data-t]'); if (c) { const x = items.find(i => i.id === c.dataset.t); if (x) save({ ...x, done: c.checked }); return; }
  const b = e.target.closest('[data-e]'), x = b && items.find(i => i.id === b.dataset.e); if (x) form(x); };
$('add').onclick = $('quick').onclick = () => form(blank());

/* ---------- .ics files ---------- */
const utc = d => d.toISOString().replace(/[-:]/g, '').slice(0, 15) + 'Z';
function fold(line) { // lines are at most 75 bytes; a longer one goes on after a space
  const enc = new TextEncoder(); let out = '', len = 0;
  for (const c of line) { const n = enc.encode(c).length; if (len + n > 73) { out += '\r\n '; len = 1; } out += c; len += n; }
  return out;
}
function toIcs(list) {
  const e = s => String(s).replace(/\\/g, '\\\\').replace(/\r?\n/g, '\\n').replace(/,/g, '\\,').replace(/;/g, '\\;');
  const lines = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//SymbioteOS//Calendar//EN', 'CALSCALE:GREGORIAN', 'METHOD:PUBLISH', 'X-WR-CALNAME:SymbioteOS'];
  for (const x of list) {
    const label = CH[kind(x)][2], day = x.d.replace(/-/g, '');
    lines.push('BEGIN:VEVENT', 'UID:' + (x.uid || x.id + '@user'), 'DTSTAMP:' + utc(new Date()));
    if (x.tm) { const s = new Date(x.d + 'T' + x.tm + ':00'); lines.push('DTSTART:' + utc(s), 'DTEND:' + utc(new Date(+s + (x.len || CH[kind(x)][3]) * 60000))); }
    else { const n = pd(x.d); n.setDate(n.getDate() + 1); lines.push('DTSTART;VALUE=DATE:' + day, 'DTEND;VALUE=DATE:' + key(n).replace(/-/g, '')); }
    lines.push('SUMMARY:' + e((x.done ? '✓ ' : '') + (label ? label + ' — ' : '') + x.title), 'DESCRIPTION:' + e(x.notes || ''), 'END:VEVENT');
  }
  return lines.concat('END:VCALENDAR').map(fold).join('\r\n') + '\r\n';
}
/** The moment a wall-clock time in another time zone names. */
function inZone(y, mo, d, h, mi, zone) {
  const wall = Date.UTC(y, mo - 1, d, h, mi);
  const offset = t => { const p = Object.fromEntries(new Intl.DateTimeFormat('en-US', { timeZone: zone, hourCycle: 'h23', year: 'numeric', month: 'numeric', day: 'numeric', hour: 'numeric', minute: 'numeric' }).formatToParts(t).map(x => [x.type, +x.value])); return Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute) - t; };
  let t = wall - offset(wall); t = wall - offset(t); return new Date(t);
}
function readTime(prop) {
  const m = /^(\d{4})(\d\d)(\d\d)(?:T(\d\d)(\d\d)(\d\d)?(Z)?)?$/.exec(prop?.value || ''); if (!m) return null;
  const n = m.slice(1, 6).map(Number); if (m[4] === undefined) return { d: `${m[1]}-${m[2]}-${m[3]}`, tm: '', at: new Date(n[0], n[1] - 1, n[2]) };
  let at; if (m[7]) at = new Date(Date.UTC(n[0], n[1] - 1, n[2], n[3], n[4]));
  else { const zone = /TZID="?([^";:]+)/i.exec(prop.params)?.[1]; try { at = zone ? inZone(...n, zone) : null; } catch { /* a zone name this computer does not know: keep the time as written */ } at ||= new Date(n[0], n[1] - 1, n[2], n[3], n[4]); }
  return { d: key(at), tm: two(at.getHours()) + ':' + two(at.getMinutes()), at };
}
const hash = s => { let h = 5381; for (const c of s) h = (h * 33 ^ c.codePointAt(0)) >>> 0; return h.toString(36); };
function fromIcs(text) {
  const un = s => s.replace(/\\([nN\\,;])/g, (m, c) => /n/i.test(c) ? '\n' : c), out = []; let ev = null, depth = 0, repeats = 0, skipped = 0;
  for (const line of text.replace(/\r?\n[ \t]/g, '').split(/\r?\n/)) {
    if (/^BEGIN:VEVENT$/i.test(line)) { ev = {}; depth = 0; continue; }
    if (!ev) continue;
    if (/^BEGIN:/i.test(line)) { depth++; continue; } // an alarm inside the event
    if (/^END:VEVENT$/i.test(line)) {
      const s = readTime(ev.DTSTART), t = readTime(ev.DTEND);
      if (!s || /^CANCELLED$/i.test(ev.STATUS?.value || '')) skipped++;
      else {
        let title = un(ev.SUMMARY?.value || 'Untitled').trim(), ch = 'event', done = false; if (/^✓ /.test(title)) { done = true; title = title.slice(2); }
        for (const [k, [, , label]] of Object.entries(CH)) if (label && title.startsWith(label + ' — ')) { ch = k; title = title.slice(label.length + 3); }
        const uid = ev.UID?.value || title + ev.DTSTART.value, own = /^([\w-]{1,100})@user$/.exec(uid), x = { id: own ? own[1] : 'i' + hash(uid + (ev['RECURRENCE-ID']?.value || '')), d: s.d, tm: s.tm, len: s.tm && t ? Math.min(1440, Math.max(5, Math.round((t.at - s.at) / 60000))) : 60, ch, title: title.trim().slice(0, 200) || 'Untitled', notes: un(ev.DESCRIPTION?.value || '').slice(0, 5000), done };
        if (!own) x.uid = uid; if (ev.RRULE) repeats++; out.push(x);
      }
      ev = null; continue;
    }
    if (/^END:/i.test(line)) { depth--; continue; }
    const m = /^([\w-]+)((?:;(?:"[^"]*"|[^:"])*)?):(.*)$/.exec(line); if (m && !depth) ev[m[1].toUpperCase()] = { params: m[2], value: m[3] };
  }
  return { items: out, repeats, skipped };
}
$('imp').onclick = () => $('impf').click();
$('impf').onchange = async e => {
  const f = e.target.files[0]; e.target.value = ''; if (!f) return;
  if (f.size > 5e6) return toast('That file is larger than 5 MB.');
  const r = fromIcs(await f.text()); if (!r.items.length) return toast('No calendar items were found in that file.');
  const known = r.items.filter(x => items.some(i => i.id === x.id)).length;
  $('ed').innerHTML = `<div class="notice"><b>Import ${r.items.length} ${r.items.length === 1 ? 'item' : 'items'}?</b><br>${known ? `${known} ${known === 1 ? 'is' : 'are'} already here and will be updated. ` : ''}${r.repeats ? `${r.repeats} repeating ${r.repeats === 1 ? 'event comes' : 'events come'} in once, on the first date. ` : ''}<div class="btns"><button class="act" id="iY">Import</button><button class="ghost" id="iN">Cancel</button></div></div>`;
  $('iY').focus(); $('iN').onclick = () => { $('ed').innerHTML = ''; };
  $('iY').onclick = async () => { $('iY').disabled = true; let bad = 0; const all = new Map(items.map(i => [i.id, i])); for (const x of r.items) { all.set(x.id, x); if (db) await db.doc(COLL + '/' + x.id).set(x).catch(() => bad++); }
    items = [...all.values()]; pick(r.items.map(x => x.d).sort().find(d => d >= today()) || r.items[0].d); toast(bad ? `${bad} items could not be saved.` : `Imported ${r.items.length}.`); };
};
window.CAL = { items: () => items.slice(), when, CH, toIcs, fromIcs };

/* ---------- start ---------- */
$('logo').getContext('2d').drawImage(orchidIcon('mail', 64), 0, 0);
draw();
let day = today(); setInterval(() => { if (day !== today()) { day = today(); draw(); } }, 60000);
(async () => {
  const dl = await claude.use('downloads').catch(() => null);
  if (dl) { $('exp').hidden = false; $('exp').onclick = () => dl.save({ filename: 'symbioteos-calendar.ics', data: toIcs(items) }).catch(e => toast('Export didn\'t finish: ' + e.message)); }
})();
(async () => {
  const dk = await claude.use('desktop').catch(() => null);
  if (dk?.app) return void dk.app.dock.setIcon(orchidIcon('mail').toDataURL('image/png')).catch(() => { });
  const st = await dk?.install?.state().catch(() => 'unavailable');
  if (st === 'available' || (st === 'installed' && dk.install.open)) { const b = $('inst'); b.hidden = false; b.textContent = st === 'installed' ? 'Open app' : 'Install as app'; b.onclick = () => dk.install[st === 'installed' ? 'open' : 'request']().then(r => { if (r === 'installed') b.textContent = 'Installed'; }).catch(() => { }); }
})();
(async () => {
  const slow = setTimeout(() => { $('mode').textContent = 'Saving is offline right now. Changes stay on this screen.'; }, 10000);
  db = await claude.use('db').catch(() => null);
  if (!db) { clearTimeout(slow); $('mode').textContent = 'View only here. Open it in Claude, signed in, to save changes.'; return; }
  const bad = e => { clearTimeout(slow); $('mode').textContent = 'Couldn\'t load saved items: ' + e.message; };
  try { db.collection(COLL).onSnapshot(snap => { clearTimeout(slow); $('mode').textContent = ''; const got = snap.docs.map(d => ({ ...d.data(), id: d.id })); if (!got.length && snap.metadata?.fromCache) return; items = got; if ($('f')) return; draw(); }, bad); } catch (e) { bad(e); }
})();
}
