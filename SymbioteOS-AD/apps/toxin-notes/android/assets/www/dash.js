'use strict';
/* Toxin Notes: ToxinOS dashboard. A second home page, one swipe left of the launcher, with cards for
   phone-safe services, today, sync, the inbox and quick actions. Loaded last, after android.js.
   Services are only the ones the user adds here. Toxin never opens admin pages, so don't add any. */
(() => {
  if (document.documentElement.classList.contains('single') || (window.ToxinAndroid?.single && ToxinAndroid.single())) return;
  Object.assign(P, {
    dash: '<rect x="4" y="4" width="7" height="9" rx="2"/><rect x="13" y="4" width="7" height="5" rx="2"/><rect x="13" y="11" width="7" height="9" rx="2"/><rect x="4" y="15" width="7" height="5" rx="2"/>',
    photo: '<rect x="3" y="5" width="18" height="14" rx="2"/><circle cx="9" cy="10" r="2"/><path d="m21 16-5-5-9 8"/>',
    play: '<rect x="3" y="5" width="18" height="14" rx="2"/><path d="m10 9 5 3-5 3z"/>',
    spark: '<circle cx="12" cy="12" r="3"/><path d="M12 3v3M12 18v3M3 12h3M18 12h3M5.6 5.6l2.1 2.1M16.3 16.3l2.1 2.1M5.6 18.4l2.1-2.1M16.3 7.7l2.1-2.1"/>',
    globe: '<circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3c3 3 3 15 0 18M12 3c-3 3-3 15 0 18"/>',
  });
  const SVC_DEFAULT = [{ name: 'Photos', icon: 'photo', url: '' }, { name: 'Media', icon: 'play', url: '' }, { name: 'Local AI', icon: 'spark', url: '' }];
  const services = () => (Array.isArray(S.settings.services) && S.settings.services.length ? S.settings.services : SVC_DEFAULT).map(s => ({ ...s }));
  const okUrl = u => { try { const x = new URL(u); return (x.protocol === 'https:' || x.protocol === 'http:') && !x.username && !x.password ? x.href : ''; } catch { return ''; } };
  const out = url => (typeof openOut === 'function' ? openOut(url) : window.open(url, '_blank', 'noopener'));
  const reach = new Map(); // url -> 'ok' | 'down' | 'unknown'
  async function check(url) {
    if (location.protocol === 'https:' && url.startsWith('http:')) { reach.set(url, 'unknown'); return; } // mixed content can't be checked
    const c = new AbortController(); const t = setTimeout(() => c.abort(), 4000);
    try { await fetch(url, { mode: 'no-cors', cache: 'no-store', signal: c.signal, credentials: 'omit' }); reach.set(url, 'ok'); } catch { reach.set(url, 'down'); }
    clearTimeout(t);
  }

  /* screen */
  const dots = on => el('div', { class: 'pdots', 'aria-hidden': 'true' }, el('i', { class: on === 0 ? 'on' : '' }), el('i', { class: on === 1 ? 'on' : '' }));
  const dash = el('main', { id: 'dash', class: 'screen', hidden: true, 'aria-label': 'Dashboard' });
  $('#launcher').after(dash);
  $('#launcher').append(dots(0));
  const onDash = () => !dash.hidden;
  let editing = false, fromDash = false;
  function showDash() { if (!S.ready) return; S.view = null; S.hist = []; $('#launcher').hidden = true; $('#appview').hidden = true; dash.hidden = false; renderDash(); checkAll(); }
  function hideDash() { dash.hidden = true; }
  async function checkAll() { await Promise.all(services().map(s => okUrl(s.url) ? check(okUrl(s.url)) : null)); if (onDash() && !editing) renderDash(); }

  const card = (title, wide, ...kids) => el('section', { class: 'dcard' + (wide ? ' wide' : '') }, el('h2', { text: title }), ...kids);
  const big = (n, label) => [el('div', { class: 'dnum', text: String(n) }), el('div', { class: 'dl', text: label })];
  function inboxCount() { const n = S.notes.get(cleanPath(S.settings.inbox || DEFAULTS.inbox)); return n ? n.body.split('\n').filter(l => /^\s*[-*+]\s+(?!\[[xX]\])\S/.test(l)).length : 0; }

  function renderDash() {
    const d = new Date();
    const head = el('header', { class: 'dhead' }, el('div', {}, el('b', { text: 'Dashboard' }), el('small', { text: d.toLocaleDateString(undefined, { weekday: 'long', month: 'short', day: 'numeric' }) + ' · ' + d.toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' }) })),
      el('button', { class: 'ib', 'aria-label': 'Back to home', onclick: () => showLauncher() }, icon('back')));
    const svc = services();
    const svcCard = editing ? editCard(svc) : card('Services', true,
      ...svc.map(s => { const u = okUrl(s.url); const st = u ? reach.get(u) || 'checking' : 'none';
        return el('button', { class: 'svc', onclick: () => u ? out(u) : (editing = true, renderDash()) },
          el('span', { class: 'plate' }, icon(s.icon || 'globe')), el('span', { class: 'sn', text: s.name || 'Service' }),
          el('small', { text: { ok: 'reachable', down: 'not reachable', unknown: 'not checked', checking: 'checking…', none: 'add address' }[st] }),
          el('i', { class: 'sdot ' + st, title: st })); }),
      el('button', { class: 'dlink', text: 'Edit services', onclick: () => { editing = true; renderDash(); } }));
    const open = allTasks().filter(t => !t.done); const next = upcoming(1)[0];
    const today = el('button', { class: 'dcard', onclick: () => go('tasks') }, el('h2', { text: 'Today' }), ...big(open.length, open.length === 1 ? 'open task' : 'open tasks'),
      el('div', { class: 'dl', text: next ? 'Next: ' + next.text + (next.time ? ', ' + next.time : '') : 'Nothing coming up' }));
    const ls = S.lastSync;
    const sync = el('button', { class: 'dcard', onclick: () => go('sync') }, el('h2', { text: 'Notes sync' }), ...big(S.notes.size, 'notes'),
      el('div', { class: 'dl' + (ls?.err ? ' bad' : ''), text: ls ? (ls.err ? 'Last sync failed ' : 'Synced ') + ago(ls.at) : (window.ToxinAndroid ? 'Not synced yet' : 'Saved to ' + (S.store.kind === 'account' ? 'your account' : 'this browser')) }));
    const ib2 = inboxCount();
    const inbox = el('button', { class: 'dcard', onclick: () => { const p = cleanPath(S.settings.inbox || DEFAULTS.inbox); S.notes.has(p) ? openNote(p) : go('capture'); } }, el('h2', { text: 'Inbox' }), ...big(ib2, ib2 === 1 ? 'capture to sort' : 'captures to sort'));
    const agendaN = agenda(ymd()).filter(x => x.kind !== 'daily' && !x.done).length;
    const cal = el('button', { class: 'dcard', onclick: () => go('calendar', ymd()) }, el('h2', { text: 'Calendar' }), ...big(agendaN, agendaN === 1 ? 'thing today' : 'things today'));
    const quick = card('Quick actions', true, el('div', { class: 'qrow' },
      ...[['Capture', 'capture', () => go('capture')], ['Today', 'today', () => openToday()], ['Tasks', 'tasks', () => go('tasks')], ['Search', 'search', () => { showLauncher(); setTimeout(() => $('#lsearch')?.focus(), 50); }]]
        .map(([n, ic, f]) => el('button', { class: 'qbtn', onclick: f }, icon(ic), el('span', { text: n })))));
    dash.replaceChildren(head, el('div', { class: 'dgrid' }, svcCard, today, cal, sync, inbox, quick), dots(1));
  }

  function editCard(svc) {
    const rows = svc.map(s => { const n = el('input', { value: s.name || '', 'aria-label': 'Service name', maxlength: '24' }); const u = el('input', { value: s.url || '', type: 'url', inputmode: 'url', spellcheck: 'false', placeholder: 'https://…', 'aria-label': (s.name || 'Service') + ' address' }); return { s, n, u, row: el('div', { class: 'srow' }, n, u) }; });
    const save = async () => {
      for (const r of rows) { const v = r.u.value.trim(); if (v && !okUrl(v)) { toast('Use an address that starts with https:// or http://'); r.u.focus(); return; } }
      S.settings.services = rows.map(r => ({ name: r.n.value.trim() || r.s.name, icon: r.s.icon, url: okUrl(r.u.value.trim()) }));
      await S.store.saveSettings(); editing = false; toast('Saved'); renderDash(); checkAll();
    };
    return card('Edit services', true, ...rows.map(r => r.row),
      el('p', { class: 'hint', text: 'Only add services you use from the phone. Admin pages for your server stay off Toxin.' }),
      el('div', { class: 'btns' }, el('button', { class: 'btn', text: 'Save', onclick: save }), el('button', { class: 'btn alt', text: 'Cancel', onclick: () => { editing = false; renderDash(); } })));
  }

  /* swiping: left on the launcher opens the dashboard, right on the dashboard goes back */
  const swipe = (node, dir, fn) => { let x0 = null, y0 = 0;
    node.addEventListener('touchstart', e => { if (e.touches.length !== 1 || e.target.closest('input,textarea,.favrow')) { x0 = null; return; } x0 = e.touches[0].clientX; y0 = e.touches[0].clientY; }, { passive: true });
    node.addEventListener('touchend', e => { if (x0 === null) return; const t = e.changedTouches[0], dx = t.clientX - x0, dy = t.clientY - y0; x0 = null; if (Math.abs(dx) > 70 && Math.abs(dx) > 1.6 * Math.abs(dy) && Math.sign(dx) === dir) fn(); }, { passive: true }); };
  swipe($('#launcher'), -1, showDash);
  swipe(dash, 1, () => showLauncher());
  $('#launcher').querySelector('.pdots').addEventListener('click', showDash);
  window.addEventListener('keydown', e => { if (e.altKey || e.ctrlKey || e.metaKey || e.target.closest?.('input,textarea')) return; if (e.key === 'ArrowRight' && !$('#launcher').hidden) showDash(); else if (e.key === 'ArrowLeft' && onDash()) showLauncher(); });

  /* keep the other screens and the back button aware of it */
  const _sl = showLauncher; showLauncher = function () { hideDash(); editing = false; fromDash = false; _sl(); };
  const _go = go; go = function (...a) { if (onDash()) { hideDash(); fromDash = true; } _go(...a); };
  const _b = back; back = function () { if (!S.hist.length && fromDash) { fromDash = false; showDash(); return; } _b(); };
  const _rl = renderLauncher; renderLauncher = function () { _rl(); if (onDash() && !editing) renderDash(); };
  const _back = window.__toxinBack; window.__toxinBack = () => { if (onDash()) { if (editing) { editing = false; renderDash(); } else showLauncher(); return 'yes'; } return _back ? _back() : 'no'; };
  const _res = window.__toxinResume; window.__toxinResume = () => { _res?.(); if (onDash()) checkAll(); };
  APPS.push({ id: 'dash', name: 'Dashboard', icon: 'dash', bg: 'linear-gradient(140deg,#c41f80,#3d1a6e)', run: showDash });
  setInterval(() => { if (onDash() && !editing) renderDash(); }, 30000);
  window.__toxinDash = showDash;
})();
