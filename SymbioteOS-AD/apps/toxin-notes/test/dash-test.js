const { JSDOM, VirtualConsole } = require('jsdom');
const fs = require('fs'), path = require('path');
const root = process.argv[2], android = process.argv[3] === 'android';
let html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
const errs = []; const vc = new VirtualConsole(); vc.on('jsdomError', e => errs.push(e.message)); vc.on('error', e => errs.push(String(e)));
const files = { 'Home.md': '# Home\n\n- [ ] Water plants\n', '0.Inbox/Inbox.md': '# Inbox\n- 2026-12-18 10:00 idea one\n- 2026-12-18 11:00 idea two\n', '2.Areas/Calendar.md': '# Calendar\n\n- 2099-01-01 10:00 Far event\n' };
const dom = new JSDOM(html, { url: 'file://' + path.resolve(root) + '/index.html', runScripts: 'dangerously', resources: 'usable', pretendToBeVisual: true, virtualConsole: vc,
  beforeParse(w) {
    w.fetch = async (u) => { if (String(u).includes('down.example')) throw new Error('x'); return { ok: true }; };
    w.HTMLElement.prototype.scrollIntoView = () => {}; w.TextDecoder = TextDecoder; w.TextEncoder = TextEncoder;
    if (android) { const F = new Map(Object.entries(files)); const opened = w.__opened = [];
      w.ToxinAndroid = { version: () => '1', startView: () => '', single: () => false, isHome: () => true, homeSettings: () => {}, openUrl: u => opened.push(u), vaultName: () => 'Mobile', pickVault: () => {}, forget: () => {},
        list: r => { const pre = r ? r + '/' : ''; const m = new Map(); for (const k of F.keys()) if (k.startsWith(pre)) { const rest = k.slice(pre.length); m.set(rest.split('/')[0], rest.includes('/')); } return JSON.stringify([...m].map(([name, dir]) => ({ name, dir, mtime: 1000, size: 1 }))); },
        stat: r => F.has(r) ? JSON.stringify({ dir: false, mtime: 1000, size: 1 }) : JSON.stringify({ dir: true, mtime: 0, size: 0 }), read: r => F.get(r) ?? null, write: (r, x) => { F.set(r, x); return ''; }, mkdirs: () => '', rename: () => '',
        apps: () => '[]', icon: () => '', launch: () => {}, iconPack: () => false, ttsReady: () => false, stopSpeaking: () => {} }; }
  } });
const w = dom.window, $ = s => w.document.querySelector(s);
const sleep = ms => new Promise(r => setTimeout(r, ms));
const touch = (node, x0, x1) => { const s = new w.Event('touchstart', { bubbles: true }); s.touches = [{ clientX: x0, clientY: 300 }]; node.dispatchEvent(s); const e = new w.Event('touchend', { bubbles: true }); e.changedTouches = [{ clientX: x1, clientY: 310 }]; node.dispatchEvent(e); };
const vis = () => ['launcher', 'dash', 'appview'].filter(i => w.document.getElementById(i) && !w.document.getElementById(i).hidden).join(',');
(async () => {
  for (let i = 0; i < 50 && !((() => { try { return w.eval('S'); } catch { return undefined; } })() && (() => { try { return w.eval('S'); } catch { return undefined; } })().ready); i++) await sleep(100);
  const ok = (c, m) => console.log((c ? 'PASS ' : 'FAIL ') + m);
  ok((() => { try { return w.eval('S'); } catch { return undefined; } })()?.ready, 'app ready (' + (android ? 'android' : 'browser') + ')');
  ok(!!$('#dash') && vis() === 'launcher', 'dash exists and launcher shows: ' + vis());
  ok(!!$('.grid .app[aria-label=Dashboard]'), 'Dashboard tile in grid');
  touch($('#launcher'), 300, 100); await sleep(50);
  ok(vis() === 'dash', 'swipe left opens dashboard: ' + vis());
  const t = $('#dash').textContent;
  ok(t.includes('Services') && t.includes('Photos') && t.includes('add address'), 'services card with defaults');
  ok(/Today\s*\d/.test(t.replace(/\s+/g, ' ')) || t.includes('open task'), 'today card');
  ok(t.includes('captures to sort'), 'inbox card: ' + ($('#dash').textContent.match(/Inbox(\d+)/) || [])[1]);
  [...w.document.querySelectorAll('#dash .dlink')][0].click(); await sleep(20);
  const ins = w.document.querySelectorAll('#dash .srow input'); ok(ins.length === 6, 'edit form rows');
  ins[1].value = 'javascript:alert(1)'; [...w.document.querySelectorAll('#dash .btn')].find(b => b.textContent === 'Save').click(); await sleep(20);
  ok(!(() => { try { return w.eval('S'); } catch { return undefined; } })().settings.services, 'bad address refused');
  ins[1].value = 'https://photos.example/'; ins[3].value = 'https://down.example/'; [...w.document.querySelectorAll('#dash .btn')].find(b => b.textContent === 'Save').click(); await sleep(200);
  ok((() => { try { return w.eval('S'); } catch { return undefined; } })().settings.services?.[0].url === 'https://photos.example/', 'saved service url');
  const t2 = $('#dash').textContent; ok(t2.includes('reachable') && t2.includes('not reachable'), 'reachability shown');
  [...w.document.querySelectorAll('#dash .svc')][0].click(); await sleep(20);
  if (android) ok(w.__opened.includes('https://photos.example/'), 'service opens via bridge');
  [...w.document.querySelectorAll('#dash .dcard')].find(b => b.textContent.startsWith('Today')).click(); await sleep(20);
  ok(vis() === 'appview' && (() => { try { return w.eval('S'); } catch { return undefined; } })().view?.view === 'tasks', 'today card opens tasks: ' + vis());
  $('#back').click(); await sleep(20);
  ok(vis() === 'dash', 'back from tasks returns to dashboard: ' + vis());
  if (android) { ok(w.__toxinBack() === 'yes' && vis() === 'launcher', 'android back on dashboard goes home: ' + vis()); }
  else { touch($('#dash'), 100, 300); await sleep(20); ok(vis() === 'launcher', 'swipe right goes home: ' + vis()); }
  w.__toxinDash(); await sleep(20);
  [...w.document.querySelectorAll('#dash .qbtn')].find(b => b.textContent === 'Capture')?.click(); await sleep(20);
  ok((() => { try { return w.eval('S'); } catch { return undefined; } })().view?.view === 'capture', 'quick capture opens capture');
  $('#back').click(); await sleep(20); ok(vis() === 'dash', 'back again to dash');
  $('.dhead .ib').click(); await sleep(20); ok(vis() === 'launcher', 'back arrow goes home');
  console.log('errors:', errs.length ? errs : 'none');
  process.exit(0);
})();
