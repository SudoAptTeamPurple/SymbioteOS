// Our own icons and wallpaper, drawn as SVG. Nothing here is traced from GNOME's or anyone else's artwork.
const P = require('../palette.js');

// 24 px line glyphs
const G = {
  files: '<path d="M3 7a2 2 0 0 1 2-2h4.5l2 2.5H19a2 2 0 0 1 2 2V18a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/><path d="M3 11.5h18"/>',
  settings: '<circle cx="12" cy="12" r="3"/><circle cx="12" cy="12" r="6.5"/><path d="M12 2.8v2.4M12 18.8v2.4M2.8 12h2.4M18.8 12h2.4M5.5 5.5l1.7 1.7M16.8 16.8l1.7 1.7M5.5 18.5l1.7-1.7M16.8 7.2l1.7-1.7"/>',
  calculator: '<rect x="5" y="3" width="14" height="18" rx="2.5"/><rect x="8" y="6" width="8" height="3.5" rx="1"/><path d="M8.5 13h.01M12 13h.01M15.5 13h.01M8.5 17h.01M12 17h.01M15.5 17h.01"/>',
  terminal: '<rect x="3" y="4" width="18" height="16" rx="3"/><path d="m7 9 3 3-3 3M12.5 15H17"/>',
  clock: '<circle cx="12" cy="12" r="8.5"/><path d="M12 7v5l3.5 2"/>',
  person: '<circle cx="12" cy="8.5" r="3.5"/><path d="M5 20a7 7 0 0 1 14 0"/>',
  camera: '<path d="M4 8a2 2 0 0 1 2-2h2l1.5-2h5L16 6h2a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2z"/><circle cx="12" cy="13" r="3.5"/>',
  picture: '<rect x="3" y="4" width="18" height="16" rx="3"/><circle cx="9" cy="9.5" r="1.8"/><path d="m3.5 17 5-5 4 4 3-3 5 5"/>',
  weather: '<circle cx="9" cy="9" r="3.5"/><path d="M9 2.5v1.5M2.5 9H4M4.4 4.4l1 1M13.6 4.4l-1 1"/><path d="M9 19a3.5 3.5 0 0 1 0-7 4.5 4.5 0 0 1 8.6 1.4A3 3 0 0 1 17 19z"/>',
  pin: '<path d="M12 21s-7-6.2-7-11.5A7 7 0 0 1 19 9.5C19 14.8 12 21 12 21z"/><circle cx="12" cy="9.5" r="2.6"/>',
  bag: '<path d="M5 8h14l-1 12H6z"/><path d="M9 8V6.5a3 3 0 0 1 6 0V8"/>',
  calendar: '<rect x="3" y="5" width="18" height="16" rx="3"/><path d="M3 10h18M8 3v4M16 3v4M7.5 14h.01M12 14h.01M16.5 14h.01M7.5 17.5h.01M12 17.5h.01"/>',
  pen: '<path d="M5 3.5h9l4 4v5M5 3.5v17h6"/><path d="M8 9h5M8 13h3"/><path d="m13.5 20.5.8-3.2 5-5 2.4 2.4-5 5z"/>',
  document: '<path d="M6 3h9l4 4v14H6z"/><path d="M14 3v5h5M9 12h7M9 16h7"/>',
  puzzle: '<path d="M4 9.5V7a1.5 1.5 0 0 1 1.5-1.5H9a2.5 2.5 0 1 1 5 0h3.5A1.5 1.5 0 0 1 19 7v3.5a2.5 2.5 0 1 1 0 5V19a1.5 1.5 0 0 1-1.5 1.5H14a2.5 2.5 0 1 0-5 0H5.5A1.5 1.5 0 0 1 4 19v-3.5"/><path d="M4 9.5a3 3 0 0 1 0 6"/>',
  disk: '<rect x="3.5" y="4" width="17" height="16" rx="3"/><circle cx="12" cy="11" r="4"/><path d="M12 11h.01M7 17.2h.01M10 17.2h7"/>',
  pie: '<path d="M11 4a8.5 8.5 0 1 0 9 9h-9z"/><path d="M15 3.5A8.5 8.5 0 0 1 20.5 9H15z"/>',
  pulse: '<rect x="3" y="4" width="18" height="16" rx="3"/><path d="M6 13h2.5l2-5 3 8 2-4.5H18"/>',
  letter: '<path d="M5 19.5 11.2 4.5h1.6L19 19.5M7.4 14h9.2M3.5 19.5h4M16.5 19.5h4"/>',
  smile: '<circle cx="12" cy="12" r="8.5"/><path d="M9 10h.01M15 10h.01M8.5 14a4.3 4.3 0 0 0 7 0"/>',
  help: '<circle cx="12" cy="12" r="8.5"/><path d="M9.6 9.6a2.5 2.5 0 1 1 3.6 2.3c-.8.4-1.2.9-1.2 1.8M12 16.6h.01"/>',
  list: '<rect x="4" y="3" width="16" height="18" rx="2.5"/><path d="M8 8h.01M11 8h5M8 12h.01M11 12h5M8 16h.01M11 16h5"/>',
  screens: '<rect x="3" y="4" width="12.5" height="10" rx="2"/><path d="M8.5 17.5V18a2 2 0 0 0 2 2H19a2 2 0 0 0 2-2v-6a2 2 0 0 0-2-2h-.5"/>',
  cube: '<path d="m12 3 8 4.5v9L12 21l-8-4.5v-9z"/><path d="m4 7.5 8 4.5 8-4.5M12 12v9"/>',
  play: '<rect x="3" y="4.5" width="18" height="15" rx="3"/><path d="M10 9v6l5-3z"/>',
  sound: '<path d="M4 10v4M8 7v10M12 4v16M16 8v8M20 10.5v3"/>',
  scan: '<path d="M4 8V6a2 2 0 0 1 2-2h2M16 4h2a2 2 0 0 1 2 2v2M20 16v2a2 2 0 0 1-2 2h-2M8 20H6a2 2 0 0 1-2-2v-2M3.5 12h17"/>',
  compass: '<circle cx="12" cy="12" r="8.5"/><path d="m15.5 8.5-2 5-5 2 2-5z"/>',
  code: '<path d="m8 7-5 5 5 5M16 7l5 5-5 5M13.5 5l-3 14"/>',
  keyboard: '<rect x="2.5" y="6" width="19" height="12" rx="2.5"/><path d="M6 10h.01M9 10h.01M12 10h.01M15 10h.01M18 10h.01M8 14h8"/>',
  mail: '<rect x="3" y="5" width="18" height="14" rx="3"/><path d="m4 7 8 6 8-6"/>',
  download: '<path d="M12 4v10M8 10.5l4 4 4-4M5 19h14"/>', music: '<circle cx="7.5" cy="17" r="2.5"/><circle cx="16.5" cy="15" r="2.5"/><path d="M10 17V6l9-2v11"/>',
  home: '<path d="m4 11 8-7 8 7M6 9.5V20h12V9.5M10 20v-5h4v5"/>', share: '<circle cx="6" cy="12" r="2.3"/><circle cx="17" cy="6" r="2.3"/><circle cx="17" cy="18" r="2.3"/><path d="m8 11 7-4M8 13l7 4"/>',
  template: '<rect x="4" y="4" width="16" height="16" rx="2"/><path d="M4 9.5h16M10 9.5V20"/>', desktop: '<rect x="3" y="4" width="18" height="12" rx="2"/><path d="M9 20h6M12 16v4"/>',
  net: '<circle cx="12" cy="12" r="8.5"/><path d="M3.5 12h17M12 3.5c3 3 3 14 0 17M12 3.5c-3 3-3 14 0 17"/>', star: '<path d="m12 4 2.4 5 5.6.7-4.1 3.8 1.1 5.5-5-2.8-5 2.8 1.1-5.5L4 9.7 9.6 9z"/>', plus: '<path d="M12 6v12M6 12h12"/>',
};
// Icon name -> glyph. Apps with their own trademark, such as Firefox, keep their own icon.
const APPS = {
  'org.gnome.Nautilus': 'files', 'org.gnome.Settings': 'settings', 'org.gnome.Calculator': 'calculator', 'org.gnome.Ptyxis': 'terminal', 'org.gnome.Console': 'terminal',
  'org.gnome.Terminal': 'terminal', 'org.gnome.clocks': 'clock', 'org.gnome.Contacts': 'person', 'org.gnome.Snapshot': 'camera', 'org.gnome.Cheese': 'camera',
  'org.gnome.Loupe': 'picture', 'org.gnome.eog': 'picture', 'org.gnome.Weather': 'weather', 'org.gnome.Maps': 'pin', 'org.gnome.Software': 'bag',
  'org.gnome.Calendar': 'calendar', 'org.gnome.TextEditor': 'pen', 'org.gnome.gedit': 'pen', 'org.gnome.Papers': 'document', 'org.gnome.Evince': 'document',
  'org.gnome.Extensions': 'puzzle', 'org.gnome.Shell.Extensions': 'puzzle', 'com.mattjakeman.ExtensionManager': 'puzzle', 'org.gnome.DiskUtility': 'disk',
  'org.gnome.baobab': 'pie', 'org.gnome.SystemMonitor': 'pulse', 'org.gnome.font-viewer': 'letter', 'org.gnome.Characters': 'smile', 'org.gnome.Yelp': 'help',
  'org.gnome.Logs': 'list', 'org.gnome.Connections': 'screens', 'org.gnome.Boxes': 'cube', 'org.gnome.Totem': 'play', 'org.gnome.Showtime': 'play',
  'org.gnome.Decibels': 'sound', 'org.gnome.SoundRecorder': 'sound', 'org.gnome.SimpleScan': 'scan', 'simple-scan': 'scan', 'org.gnome.Tour': 'compass',
  'org.gnome.Builder': 'code', 'org.gnome.Tecla': 'keyboard', 'org.gnome.Evolution': 'mail', 'org.gnome.Geary': 'mail',
};
const tile = g => `<svg xmlns="http://www.w3.org/2000/svg" width="128" height="128" viewBox="0 0 128 128"><defs>
<linearGradient id="t" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#6A35BD"/><stop offset=".5" stop-color="#34195F"/><stop offset="1" stop-color="${P.black}"/></linearGradient>
<radialGradient id="l" cx=".28" cy=".2" r=".75"><stop offset="0" stop-color="${P.bright}" stop-opacity=".75"/><stop offset="1" stop-color="${P.bright}" stop-opacity="0"/></radialGradient>
<linearGradient id="r" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${P.soft}"/><stop offset=".35" stop-color="${P.bright}"/><stop offset="1" stop-color="${P.deep}"/></linearGradient>
<linearGradient id="g" x1="0" y1="2" x2="0" y2="22" gradientUnits="userSpaceOnUse"><stop offset="0" stop-color="#FFFFFF"/><stop offset="1" stop-color="${P.soft}"/></linearGradient></defs>
<rect x="8" y="12" width="112" height="110" rx="28" fill="#08040F"/><rect x="8" y="7" width="112" height="110" rx="28" fill="url(#t)"/><rect x="8" y="7" width="112" height="110" rx="28" fill="url(#l)"/>
<g fill="none" stroke="${P.soft}" stroke-opacity=".16" stroke-width="1.6" stroke-linecap="round"><path d="M9 92C36 74 62 104 119 82M12 60C28 46 24 28 44 8M88 116C96 92 112 88 119 60"/></g>
<rect x="9.5" y="8.5" width="109" height="107" rx="26.5" fill="none" stroke="url(#r)" stroke-width="3"/>
<g transform="translate(28 28.5) scale(3)" fill="none" stroke-linecap="round" stroke-linejoin="round"><g stroke="#0A0514" stroke-opacity=".55" stroke-width="1.8" transform="translate(0 .9)">${G[g]}</g><g stroke="url(#g)" stroke-width="1.8">${G[g]}</g></g></svg>`;

const folder = g => `<svg xmlns="http://www.w3.org/2000/svg" width="128" height="128" viewBox="0 0 128 128"><defs>
<linearGradient id="b" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#6A35BD"/><stop offset="1" stop-color="${P.deep}"/></linearGradient>
<linearGradient id="f" x1="0" y1="0" x2=".35" y2="1"><stop offset="0" stop-color="#B07CFF"/><stop offset=".45" stop-color="#8A49EF"/><stop offset="1" stop-color="#5A28AE"/></linearGradient></defs>
<path d="M12 30a10 10 0 0 1 10-10h25a10 10 0 0 1 7.6 3.5L61 31h45a10 10 0 0 1 10 10v60H12z" fill="url(#b)"/>
<rect x="19" y="37" width="90" height="40" rx="5" fill="${P.ink}" opacity=".9"/>
<rect x="10" y="49" width="108" height="66" rx="11" fill="#2A1250"/><rect x="10" y="46" width="108" height="65" rx="11" fill="url(#f)"/>
<path d="M21 47.2h86a9.8 9.8 0 0 1 9.8 9.8" fill="none" stroke="#E4D2FF" stroke-opacity=".75" stroke-width="2" stroke-linecap="round"/>
${g ? `<g transform="translate(43 57.5) scale(1.75)" fill="none" stroke="#2A1250" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round">${G[g]}</g>` : ''}</svg>`;
const FOLDERS = { folder: '', 'folder-documents': 'document', 'folder-download': 'download', 'folder-music': 'music', 'folder-pictures': 'picture', 'folder-videos': 'play',
  'folder-publicshare': 'share', 'folder-templates': 'template', 'folder-remote': 'net', 'folder-drag-accept': 'plus', 'user-home': 'home', 'user-desktop': 'desktop', 'user-bookmarks': 'star' };

const bin = full => `<svg xmlns="http://www.w3.org/2000/svg" width="128" height="128" viewBox="0 0 128 128"><defs>
<linearGradient id="b" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="#5A28AE"/><stop offset=".3" stop-color="#9A5FF7"/><stop offset="1" stop-color="${P.deep}"/></linearGradient></defs>
${full ? `<path d="M36 34 48 12l18 12 14-10 14 20z" fill="${P.ink}"/><path d="m48 12 6 20M66 24l-4 9M80 14l2 18" stroke="${P.muted}" stroke-width="2"/>` : ''}
<path d="M26 38h76l-7 72a9 9 0 0 1-9 8H42a9 9 0 0 1-9-8z" fill="url(#b)"/><path d="M48 52l3 52M64 52v52M80 52l-3 52" stroke="#2A1250" stroke-width="5" stroke-linecap="round" opacity=".75"/>
<ellipse cx="64" cy="38" rx="42" ry="9" fill="${P.deep}"/><ellipse cx="64" cy="37" rx="42" ry="8.5" fill="none" stroke="${P.soft}" stroke-width="3.5"/>${full ? `<path d="M34 35 48 18l18 10 14-10 14 17z" fill="${P.ink}"/>` : ''}</svg>`;

function icons() {
  const out = {};
  for (const [name, g] of Object.entries(APPS)) { if (!G[g]) throw new Error('no glyph ' + g); out['apps/' + name] = tile(g); }
  for (const [name, g] of Object.entries(FOLDERS)) out['places/' + name] = folder(g);
  out['places/user-trash'] = bin(false); out['places/user-trash-full'] = bin(true);
  return out;
}

// The wallpaper: the emblem low in the light, one thick tendril per vault and fine ones out to every edge.
function wallpaper() {
  let seed = 20261224; const rnd = () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; };
  const cx = 1920, cy = 1080, deg = Math.PI / 180;
  const strand = (ang, from, len, bend, steps = 26) => {
    let a = ang, x = cx + Math.cos(a) * from, y = cy + Math.sin(a) * from, v = 0; const pts = [[x, y]];
    for (let i = 0; i < steps; i++) { v = v * .72 + (rnd() - .5) * bend; a += v; a += (ang - a) * .08; x += Math.cos(a) * len / steps; y += Math.sin(a) * len / steps; pts.push([x, y]); }
    return pts;
  };
  // A tapering shape, not a line of one width
  const ribbon = (pts, w0, w1) => {
    const L = [], R = [];
    pts.forEach(([x, y], i) => { const [ax, ay] = pts[Math.max(0, i - 1)], [bx, by] = pts[Math.min(pts.length - 1, i + 1)], d = Math.hypot(bx - ax, by - ay) || 1, t = i / (pts.length - 1);
      const w = (w0 * (1 - t) ** 1.4 + w1) * (1 + .16 * Math.sin(i * 1.1)), nx = -(by - ay) / d * w, ny = (bx - ax) / d * w; L.push([x + nx, y + ny]); R.unshift([x - nx, y - ny]); });
    const smooth = p => p.slice(1).map((q, i) => { const o = p[i]; return `Q${o[0].toFixed(1)} ${o[1].toFixed(1)} ${((o[0] + q[0]) / 2).toFixed(1)} ${((o[1] + q[1]) / 2).toFixed(1)}`; }).join('');
    return `M${L[0].map(n => n.toFixed(1))}${smooth(L)}L${R[0].map(n => n.toFixed(1))}${smooth(R)}Z`;
  };
  const vault = d => { const a = ((d % 360) + 360) % 360; return a >= 210 && a < 330 ? 'os' : a >= 90 && a < 210 ? 'work' : 'colony'; };
  let back = '', mid = '', fine = '', nodes = '';
  for (let i = 0; i < 40; i++) { const d = i * 9 + rnd() * 6, p = strand(d * deg, 300, 1500 + rnd() * 1100, .16); back += `<path d="${ribbon(p, 9 + rnd() * 12, 1)}" fill="url(#${vault(d)}Far)"/>`; }
  for (let i = 0; i < 15; i++) {
    const d = i * 24 + 6 + rnd() * 10, k = vault(d), p = strand(d * deg, 330, 1300 + rnd() * 900, .2);
    mid += `<path d="${ribbon(p, 26 + rnd() * 20, 1.5)}" fill="url(#${k})"/>`;
    fine += `<polyline points="${p.map(([x, y]) => (x - 5).toFixed(1) + ',' + (y - 6).toFixed(1)).join(' ')}" stroke="url(#${k}Hi)"/>`;
    const [x, y] = p[18]; if (i % 3 === 0) nodes += `<circle cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="26" fill="url(#${k}Node)"/><circle cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="4" fill="#fff" opacity=".9"/>`;
  }
  const C = { os: [P.bright, P.soft, '#2A1250'], work: [P.orange, '#F7C98A', '#3A1F08'], colony: [P.red, '#F2A6A6', '#3D0F10'] };
  const defs = Object.entries(C).map(([k, [c, s, d]]) => {
    const r = (id, st) => `<radialGradient id="${id}" gradientUnits="userSpaceOnUse" cx="${cx}" cy="${cy}" r="2150">${st}</radialGradient>`, o = (p, c, a) => `<stop offset="${p}" stop-color="${c}" stop-opacity="${a}"/>`;
    const m = k === 'os' ? 1 : .8;
    return r(k, o(.14, c, .95 * m) + o(.32, d, .95) + o(.8, '#0B0713', .6) + o(1, '#0B0713', 0)) + r(k + 'Far', o(.14, d, .8) + o(.5, '#150B24', .75) + o(1, '#0B0713', 0)) + r(k + 'Hi', o(.14, s, .85) + o(.45, c, .32) + o(.8, c, 0))
      + `<radialGradient id="${k}Node"><stop stop-color="${s}" stop-opacity=".8"/><stop offset=".3" stop-color="${c}" stop-opacity=".4"/><stop offset="1" stop-color="${c}" stop-opacity="0"/></radialGradient>`
      + `<radialGradient id="${k}Lobe" cx="36%" cy="28%" r="78%"><stop stop-color="${s}"/><stop offset=".3" stop-color="${c}"/><stop offset=".8" stop-color="${d}"/><stop offset="1" stop-color="#0B0713"/></radialGradient>`;
  }).join('');
  return `<svg xmlns="http://www.w3.org/2000/svg" width="3840" height="2160" viewBox="0 0 3840 2160"><defs>${defs}
<radialGradient id="bg" cx="50%" cy="46%" r="75%"><stop stop-color="#2A1548"/><stop offset=".38" stop-color="#150B26"/><stop offset="1" stop-color="${P.void}"/></radialGradient>
<radialGradient id="halo"><stop stop-color="${P.bright}" stop-opacity=".5"/><stop offset=".5" stop-color="${P.bright}" stop-opacity=".14"/><stop offset="1" stop-color="${P.bright}" stop-opacity="0"/></radialGradient>
<radialGradient id="core"><stop offset=".6" stop-color="#1B1030"/><stop offset="1" stop-color="#090610"/></radialGradient>
<linearGradient id="gold" x2="1" y2="1"><stop stop-color="#FFE08A"/><stop offset=".5" stop-color="${P.gold}"/><stop offset="1" stop-color="#8D6500"/></linearGradient>
<radialGradient id="vig" r="72%"><stop offset=".55" stop-color="#000" stop-opacity="0"/><stop offset="1" stop-color="#000" stop-opacity=".45"/></radialGradient>
<filter id="blur" x="-20%" y="-20%" width="140%" height="140%"><feGaussianBlur stdDeviation="14"/></filter><filter id="soft"><feGaussianBlur stdDeviation="5"/></filter></defs>
<rect width="3840" height="2160" fill="url(#bg)"/><g filter="url(#soft)">${back}</g><circle cx="${cx}" cy="${cy}" r="1150" fill="url(#halo)"/>
<g fill="#000" opacity=".5" filter="url(#blur)" transform="translate(14 26)">${mid.replace(/ fill="[^"]*"/g, '')}</g>${mid}<g fill="none" stroke-width="3" stroke-linecap="round">${fine}</g>${nodes}
<g transform="translate(1440 600) scale(1.5)"><circle cx="320" cy="320" r="292" fill="#000" opacity=".55" filter="url(#blur)"/><circle cx="320" cy="320" r="274" fill="url(#core)" stroke="url(#gold)" stroke-width="7"/>
<circle cx="320" cy="320" r="252" fill="none" stroke="${P.gold}" stroke-opacity=".3" stroke-width="2" stroke-dasharray="3 13"/>
<g stroke="url(#gold)" stroke-width="9" stroke-linejoin="round"><path d="M320 83C248 83 205 145 220 214 232 270 278 299 320 313 362 299 408 270 420 214 435 145 392 83 320 83Z" fill="url(#osLobe)"/><path d="M125 291C65 333 83 426 148 458 203 486 258 457 286 414 303 388 306 348 320 313 266 275 185 250 125 291Z" fill="url(#workLobe)"/><path d="M515 291C575 333 557 426 492 458 437 486 382 457 354 414 337 388 334 348 320 313 374 275 455 250 515 291Z" fill="url(#colonyLobe)"/></g>
<g fill="none" stroke="#F7D66A" stroke-width="3.5" stroke-linecap="round" opacity=".7"><path d="M320 105C290 160 348 188 320 246 302 276 320 290 320 302"/><path d="M139 324C196 314 211 368 264 367 281 366 292 356 305 342"/><path d="M501 324C444 314 429 368 376 367 359 366 348 356 335 342"/></g>
<circle cx="320" cy="322" r="50" fill="#1A1404" stroke="url(#gold)" stroke-width="8"/><path d="M320 290C300 304 300 316 320 330 340 344 340 356 320 370M320 290C340 304 340 316 320 330 300 344 300 356 320 370" transform="translate(0 -8)" fill="none" stroke="#FFE08A" stroke-width="5" stroke-linecap="round"/></g>
<rect width="3840" height="2160" fill="url(#vig)"/></svg>`;
}
module.exports = { icons, wallpaper, APPS, FOLDERS };
