// Symbiote Orbweaver tab for Symbiote Hypha's Apps panel.
// It installs, updates, checks and launches the native Symbiote Orbweaver (Firefox ESR engine).
// It runs only fixed shell commands against the user's own files; the only inputs it passes are
// a URL (as a quoted argument) and two settings. No outside network calls from this page.
const $ = id => document.getElementById(id);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const EMB = (() => { try { return window.parent !== window && !!window.parent.document; } catch { return false; } })();
if (EMB) document.documentElement.classList.add('emb');
const VERSION = '1.2.1';
let dk = null, preview = false;
const D = '$HOME/.local/share/symbiote-browser', C = '$HOME/.config/symbiote-browser';

function toast(m) { const t = $('toast'); t.textContent = m; t.hidden = false; clearTimeout(toast.t); toast.t = setTimeout(() => t.hidden = true, 3500); }
function logOut(title, text) { const o = $('out'); o.hidden = false; $('outt').textContent = title; $('outb').textContent = (text || '').trim() || '(no output)'; o.scrollIntoView({ block: 'nearest' }); }

// Run one bash command (login shell, so PATH matches the user's terminal). Optional stdin text.
function sh(cmd, { input = null, args = [] } = {}) {
  if (preview) return Preview.sh(cmd);
  return new Promise(res => {
    let out = '', err = '', p;
    try { p = dk.childProcess.spawn('bash', ['-lc', cmd, '_', ...args]); } catch (e) { return res({ code: -1, out: '', err: String(e.message || e) }); }
    p.stdout.on('data', d => { if (out.length < 2e6) out += d; });
    p.stderr.on('data', d => { if (err.length < 2e5) err += d; });
    p.on('error', e => res({ code: -1, out, err: err + (e.message || e) }));
    p.on('close', code => res({ code, out, err }));
    if (input != null) p.stdin.write(input).then(() => p.stdin.end()).catch(() => { }); else p.stdin.end().catch(() => { });
  });
}

// ---------- status ----------
let S = { engine: '', installed: false, ver: '', hook: false, hookLog: '' };
async function refresh() {
  const r = await sh(`echo "engine=$(command -v firefox-esr || command -v firefox)"
echo "installed=$([ -x ${D}/bin/symbiote-browser ] && echo 1 || echo 0)"
echo "ver=$(cat ${D}/VERSION 2>/dev/null)"
a="$(dirname "$(readlink -f "$(command -v firefox-esr || command -v firefox)" 2>/dev/null)" 2>/dev/null)"
echo "hook=$([ -f /usr/lib/firefox-esr/symbiote.cfg ] || [ -f /usr/lib64/firefox/symbiote.cfg ] || [ -f "$a/symbiote.cfg" ] && echo 1 || echo 0)"
echo "hooklog=$(grep -c '^.* ok ' ${D}/hook.log 2>/dev/null || echo 0)/$(grep -c 'FAIL' ${D}/hook.log 2>/dev/null || echo 0)"`);
  const kv = Object.fromEntries(r.out.split('\n').map(l => { const i = l.indexOf('='); return i > 0 ? [l.slice(0, i), l.slice(i + 1).trim()] : null; }).filter(Boolean));
  S = { engine: kv.engine || '', installed: kv.installed === '1', ver: kv.ver || '', hook: kv.hook === '1', hookLog: kv.hooklog || '0/0' };
  drawStatus();
}
function card(ok, title, text, state) {
  return `<div class="card st ${state || (ok ? 'ok' : 'no')}"><div class="h"><span class="dot"></span><b>${esc(title)}</b></div><p class="small mut">${text}</p></div>`;
}
function drawStatus() {
  const [okN, failN] = S.hookLog.split('/').map(Number);
  $('status').innerHTML =
    card(!!S.engine, 'Engine', S.engine ? `Firefox ESR found at <code>${esc(S.engine)}</code>` : 'Not installed yet. Install it below (asks for your password).') +
    card(S.installed, 'Symbiote Orbweaver', S.installed ? `Installed${S.ver ? ', version ' + esc(S.ver) : ''}${S.ver && S.ver !== VERSION ? `. Version ${VERSION} is ready to install.` : '.'}` : 'Not installed yet.', S.installed && S.ver && S.ver !== VERSION ? 'warn' : '') +
    card(S.hook && okN > 0 && !failN, 'SymbioteOS look', S.hook ? (okN > 0 ? `Active. ${okN} steps ran${failN ? ', ' + failN + ' failed (see Run check)' : ''}.` : 'Hook installed. Open the browser once, then press Refresh.') : 'Not enabled. Gives the browser its own name, About page, new tab and VPN button.', S.hook && okN > 0 && !failN ? 'ok' : S.hook ? 'warn' : 'no');
  $('btnEngine').hidden = !!S.engine;
  $('btnInstall').textContent = S.installed ? (S.ver !== VERSION ? 'Update Symbiote Orbweaver' : 'Reinstall') : 'Install Symbiote Orbweaver';
  $('btnHook').hidden = !S.installed || !S.engine;
  $('btnHook').textContent = S.hook ? 'Reinstall SymbioteOS look' : 'Enable SymbioteOS look';
  $('btnOpen').disabled = !S.installed;
  $('btnOpenUrl').disabled = !S.installed;
}

// ---------- actions ----------
async function act(btn, title, fn) { const keep = btn.textContent; btn.disabled = true; btn.textContent = 'Working…'; try { await fn(); } finally { btn.disabled = false; btn.textContent = keep; await refresh(); } }

$('btnEngine').onclick = e => act(e.target, 'Install engine', async () => {
  const r = await sh('if command -v dnf >/dev/null; then set -- dnf install -y firefox; else set -- apt-get install -y firefox-esr; fi; pkexec "$@" 2>&1 || sudo -n "$@" 2>&1');
  logOut('Install engine', r.out + r.err + (r.code ? '\nIf no password window appeared, run in a terminal: sudo apt install firefox-esr (on RHEL: sudo dnf install firefox)' : ''));
});
$('btnInstall').onclick = e => act(e.target, 'Install', async () => {
  const r = await sh(`set -e; mkdir -p ${D}/pkg; base64 -d | tar xz -C ${D}/pkg --strip-components=1; chmod +x ${D}/pkg/install.sh ${D}/pkg/bin/*; bash ${D}/pkg/install.sh && echo ${VERSION} > ${D}/VERSION`, { input: window.PKG_B64 });
  logOut('Install Symbiote Orbweaver', r.out + r.err);
  if (!r.code) toast('Symbiote Orbweaver installed.');
});
$('btnHook').onclick = e => act(e.target, 'Hook', async () => {
  const r = await sh(`pkexec bash ${D}/pkg/install.sh --system-hook 2>&1`);
  logOut('SymbioteOS look', r.out + r.err + (r.code ? '\nIf no password window appeared, run in a terminal: sudo bash ~/.local/share/symbiote-browser/pkg/install.sh --system-hook' : '\nNow open Symbiote Orbweaver (close it first if it was running).'));
});
$('btnOpen').onclick = () => launch('');
$('urlform').onsubmit = e => { e.preventDefault(); launch($('url').value.trim()); };
async function launch(url) {
  let u = url;
  if (u && !/^[a-z][a-z0-9+.-]*:/i.test(u)) u = /\s/.test(u) || !/[.:]|^localhost$/.test(u) ? 'https://duckduckgo.com/?q=' + encodeURIComponent(u) : (/^(\d|localhost|.*\.ts\.net)/.test(u) ? 'http://' : 'https://') + u;
  const r = await sh('nohup setsid "$HOME/.local/bin/symbiote-browser" ${1:+"$1"} >/dev/null 2>&1 &\nsleep 0.3; echo started', { args: u ? [u] : [] });
  toast(r.out.includes('started') ? 'Opening Symbiote Orbweaver…' : 'Could not start: ' + (r.err || r.out));
}
$('btnDoctor').onclick = async () => { const r = await sh('"$HOME/.local/bin/symbiote-browser" --doctor 2>&1'); logOut('Run check', r.out + r.err); };
$('btnRefresh').onclick = () => { refresh(); net(); };

// ---------- settings ----------
async function loadSettings() {
  const r = await sh(`cat ${C}/config 2>/dev/null`);
  const g = k => (r.out.match(new RegExp('^' + k + '="?([^"\\n]*)"?', 'm')) || [])[1] || '';
  $('reqvpn').checked = g('SYMBIOTE_REQUIRE_VPN') === '1';
  $('socks').value = g('SYMBIOTE_SOCKS');
}
async function saveSettings() {
  const socks = $('socks').value.trim();
  if (socks && !/^[A-Za-z0-9.\-]+:\d{1,5}$/.test(socks)) { toast('Proxy must look like localhost:1055'); return; }
  const req = $('reqvpn').checked ? 1 : 0;
  const r = await sh(`mkdir -p ${C}; f=${C}/config; touch $f
set_kv(){ if grep -q "^$1=" $f; then sed -i "s|^$1=.*|$1=$2|" $f; else echo "$1=$2" >> $f; fi; }
set_kv SYMBIOTE_REQUIRE_VPN ${req}; set_kv SYMBIOTE_SOCKS "\\"${socks}\\""; echo saved`);
  toast(r.out.includes('saved') ? 'Saved. Applies next time the browser starts.' : 'Could not save: ' + r.err);
}
$('reqvpn').onchange = saveSettings; $('socks').onchange = saveSettings;

// ---------- VPN status ----------
async function net() {
  const r = await sh(`python3 ${D}/bin/symbiote-netstatus 2>/dev/null`);
  let n; try { n = JSON.parse(r.out.replace(/^[^{]*/, '').replace(/;\s*$/, '')); } catch { $('netline').textContent = 'Network status unavailable (install Symbiote Orbweaver first).'; $('chips').innerHTML = ''; $('peers').innerHTML = ''; return; }
  const ifs = (n.interfaces || []).filter(i => i.group !== 'guard' && i.up), ts = n.tailscale || {}, nm = n.nm || [];
  const dev = ((n.route || {}).v4 || {}).dev, via = ifs.find(i => i.name === dev);
  const L = { tailscale: 'Tailscale', wireguard: 'WireGuard', proton: 'ProtonVPN', tunnel: 'a VPN tunnel' };
  $('netline').innerHTML = via ? `Traffic goes out through <b>${esc(L[via.group])}</b> (${esc(dev)})${ts.exitNode && via.group === 'tailscale' ? ', exit node ' + esc(ts.exitNode) : ''}.` : dev ? `Traffic goes out through your normal connection (${esc(dev)}). ${ifs.length ? 'A VPN is up but is not the default route.' : 'No VPN is connected.'}` : 'No internet route found.';
  const chip = (t, on) => `<span class="chip ${on ? 'on' : ''}"><span class="dot"></span>${esc(t)}</span>`;
  const has = g => ifs.some(i => i.group === g) || (g === 'proton' && nm.some(c => /proton/i.test(c.name)));
  $('chips').innerHTML = chip(ts.installed ? 'Tailscale ' + (ts.state === 'Running' ? 'on' : (ts.state || 'off').toLowerCase()) : 'Tailscale not installed', ts.state === 'Running') + chip('WireGuard ' + (has('wireguard') ? 'on' : 'off'), has('wireguard')) + chip('ProtonVPN ' + (has('proton') ? 'on' : 'off'), has('proton')) + (n.protonKillSwitch ? chip('Proton kill switch armed', true) : '');
  $('peers').innerHTML = (ts.peers || []).slice(0, 12).map(p => `<button class="peer ${p.online ? '' : 'off'}" data-h="${esc(ts.magicDNS && p.dns ? p.dns : (p.ips || [])[0] || p.name)}" ${p.online ? '' : 'disabled'} title="Open in Symbiote Orbweaver"><span class="dot"></span><b>${esc(p.name)}</b><small>${esc((p.ips || [])[0] || '')}</small></button>`).join('');
}
$('peers').onclick = e => { const b = e.target.closest('.peer'); if (b && S.installed) launch('http://' + b.dataset.h); };

// ---------- preview (outside the installed app) ----------
const Preview = {
  sh(cmd) {
    const ok = (out = '') => Promise.resolve({ code: 0, out, err: '' });
    if (cmd.includes('engine=')) return ok('engine=/usr/bin/firefox-esr\ninstalled=1\nver=1.1\nhook=1\nhooklog=6/0');
    if (cmd.includes('symbiote-netstatus')) return ok('window.SYM_NET = ' + JSON.stringify({ interfaces: [{ name: 'proton0', group: 'proton', up: true }, { name: 'tailscale0', group: 'tailscale', up: true }], route: { v4: { dev: 'proton0' } }, nm: [], protonKillSwitch: true, tailscale: { installed: true, state: 'Running', magicDNS: true, peers: [{ name: 'nas', dns: 'nas.orchid-lab.ts.net', ips: ['100.101.7.22'], online: true }, { name: 'pixel', ips: ['100.64.3.9'], online: false }] } }) + ';');
    if (cmd.includes('cat ' + C.replace('$HOME', '$HOME') + '/config')) return ok('SYMBIOTE_REQUIRE_VPN=0\nSYMBIOTE_SOCKS=""');
    if (cmd.includes('--doctor')) return ok('Engine: /usr/bin/firefox-esr\nSystem hook: installed in /usr/lib/firefox-esr\n--- hook.log\nok newtab\nok vpn-widget\nok title');
    return ok('(preview) ' + cmd.slice(0, 80));
  }
};

// ---------- start ----------
(async function () {
  try { if (EMB) dk = window.parent.__sosDk || null; else dk = await claude.use('desktop'); } catch { }
  if (!dk?.childProcess) {
    preview = true;
    $('banner').hidden = false; $('bmsg').textContent = EMB ? 'Open Symbiote Hypha as the installed app to install and launch the browser from here.' : 'Preview only. Open this inside the installed Symbiote Hypha app.';
  }
  await refresh(); await loadSettings(); await net();
  setInterval(net, 15000);
})();
