// SymbioteOS orchid app icons: a plum tile with faint mycelium strands, a glowing node and one light glyph.
const ORCHID = { ink: '#f8e8f6', soft: 'rgba(248,232,246,.55)', berry: '#e0359a', red: '#ff4f6d', violet: '#b98af0' };
function orchidTile(g, S = 256) {
  const k = S / 256; g.save(); g.scale(k, k);
  const r = 56, m = 8;
  g.beginPath(); g.moveTo(m + r, m); g.arcTo(256 - m, m, 256 - m, 256 - m, r); g.arcTo(256 - m, 256 - m, m, 256 - m, r); g.arcTo(m, 256 - m, m, m, r); g.arcTo(m, m, 256 - m, m, r); g.closePath();
  const bg = g.createLinearGradient(0, 0, 256, 256); bg.addColorStop(0, '#85004f'); bg.addColorStop(.45, '#3a0033'); bg.addColorStop(1, '#1f1330');
  g.fillStyle = bg; g.fill(); g.save(); g.clip();
  const gl = g.createRadialGradient(70, 60, 4, 70, 60, 170); gl.addColorStop(0, 'rgba(224,53,154,.45)'); gl.addColorStop(1, 'rgba(224,53,154,0)'); g.fillStyle = gl; g.fillRect(0, 0, 256, 256);
  g.lineCap = 'round'; g.strokeStyle = 'rgba(185,138,240,.22)'; g.lineWidth = 2.5;
  for (const [a, b, c, d] of [[[-10, 210], [60, 170], [120, 230], [270, 180]], [[0, 120], [40, 90], [30, 40], [90, -10]], [[180, 270], [200, 210], [250, 190], [270, 120]]]) { g.beginPath(); g.moveTo(...a); g.bezierCurveTo(...b, ...c, ...d); g.stroke(); }
  g.restore(); g.lineWidth = 2; g.strokeStyle = 'rgba(255,255,255,.10)'; g.stroke();
  return () => g.restore();
}
function glow(g, x, y, r, c = ORCHID.red) {
  const gr = g.createRadialGradient(x, y, 0, x, y, r * 3); gr.addColorStop(0, c); gr.addColorStop(.35, c + '88'); gr.addColorStop(1, c + '00');
  g.fillStyle = gr; g.beginPath(); g.arc(x, y, r * 3, 0, 7); g.fill(); g.fillStyle = '#fff'; g.beginPath(); g.arc(x, y, r * .55, 0, 7); g.fill();
}
const ICONS = {
  journal(g) { // open page with three ticked lines and a rising sun
    const I = ORCHID; g.lineCap = g.lineJoin = 'round';
    g.fillStyle = I.ink; g.beginPath(); g.roundRect(62, 52, 132, 156, 16); g.fill();
    g.fillStyle = I.berry; g.beginPath(); g.arc(128, 98, 16, 0, 7); g.fill(); g.strokeStyle = I.berry; g.lineWidth = 6; for (let a = 0; a < 8; a++) { const c = Math.cos(a * Math.PI / 4), d = Math.sin(a * Math.PI / 4); g.beginPath(); g.moveTo(128 + c * 24, 98 + d * 24); g.lineTo(128 + c * 31, 98 + d * 31); g.stroke(); }
    g.strokeStyle = I.berry; g.lineWidth = 9; [140, 164, 188].forEach((y, i) => { g.beginPath(); g.moveTo(84, y - 2); g.lineTo(90, y + 4); g.lineTo(100, y - 8); g.stroke(); g.strokeStyle = '#3a0033'; g.lineWidth = 8; g.beginPath(); g.moveTo(114, y - 2); g.lineTo(i === 2 ? 150 : 172, y - 2); g.stroke(); g.strokeStyle = I.berry; g.lineWidth = 9; });
    glow(g, 194, 58, 9);
  },
  protocols(g) { // checklist with a play head
    const I = ORCHID; g.lineCap = g.lineJoin = 'round';
    [72, 128, 184].forEach((y, i) => { g.lineWidth = 10; g.strokeStyle = i < 2 ? I.violet : I.ink; g.strokeRect(54, y - 20, 40, 40);
      if (i < 2) { g.strokeStyle = I.ink; g.beginPath(); g.moveTo(62, y); g.lineTo(72, y + 10); g.lineTo(88, y - 12); g.stroke(); }
      g.strokeStyle = i < 2 ? I.soft : I.ink; g.lineWidth = 12; g.beginPath(); g.moveTo(i === 2 ? 132 : 116, y); g.lineTo(204, y); g.stroke(); });
    g.fillStyle = I.red; g.beginPath(); g.moveTo(124, 184); g.lineTo(106, 170); g.lineTo(106, 198); g.closePath(); g.fill();
  },
  network(g) { // a strand through phases, the current one glowing
    const I = ORCHID; g.lineCap = 'round'; g.lineWidth = 9; g.strokeStyle = I.soft;
    const P = [[52, 190], [100, 150], [150, 124], [204, 70]];
    g.beginPath(); g.moveTo(...P[0]); g.bezierCurveTo(80, 160, 120, 150, 150, 124); g.bezierCurveTo(176, 102, 186, 86, 204, 70); g.stroke();
    g.strokeStyle = I.violet; g.lineWidth = 9; g.beginPath(); g.moveTo(...P[0]); g.bezierCurveTo(70, 170, 86, 158, 100, 150); g.stroke();
    P.forEach(([x, y], i) => { if (i === 2) return glow(g, x, y, 14); g.fillStyle = i < 2 ? I.violet : I.ink; g.beginPath(); g.arc(x, y, 15, 0, 7); g.fill(); });
  },
  clipper(g) { // a tray catching a falling bookmark
    const I = ORCHID; g.lineCap = g.lineJoin = 'round';
    g.fillStyle = I.ink; g.beginPath(); g.moveTo(48, 150); g.lineTo(90, 150); g.lineTo(104, 172); g.lineTo(152, 172); g.lineTo(166, 150); g.lineTo(208, 150); g.lineTo(208, 200); g.quadraticCurveTo(208, 212, 196, 212); g.lineTo(60, 212); g.quadraticCurveTo(48, 212, 48, 200); g.closePath(); g.fill();
    g.fillStyle = I.berry; g.beginPath(); g.moveTo(104, 44); g.lineTo(152, 44); g.lineTo(152, 136); g.lineTo(128, 116); g.lineTo(104, 136); g.closePath(); g.fill();
    glow(g, 200, 56, 8);
  },
  mailroute(g) { // envelope whose line splits to two folders
    const I = ORCHID; g.lineCap = g.lineJoin = 'round';
    g.fillStyle = I.ink; g.beginPath(); g.roundRect(36, 74, 112, 80, 12); g.fill();
    g.strokeStyle = '#3a0033'; g.lineWidth = 8; g.beginPath(); g.moveTo(46, 86); g.lineTo(92, 120); g.lineTo(138, 86); g.stroke();
    g.strokeStyle = I.berry; g.lineWidth = 10; g.beginPath(); g.moveTo(150, 114); g.lineTo(170, 114); g.bezierCurveTo(186, 114, 186, 70, 202, 70); g.moveTo(170, 114); g.bezierCurveTo(186, 114, 186, 178, 202, 178); g.stroke();
    g.fillStyle = I.violet; g.beginPath(); g.arc(210, 70, 14, 0, 7); g.fill(); glow(g, 210, 178, 12);
  },
  projects(g) { // staggered timeline bars and a deadline marker
    const I = ORCHID; g.lineCap = 'round';
    [[52, 76, 96, I.violet], [84, 124, 104, I.ink], [120, 172, 72, I.berry]].forEach(([x, y, w, c]) => { g.fillStyle = c; g.beginPath(); g.roundRect(x, y - 15, w, 30, 15); g.fill(); });
    g.strokeStyle = I.soft; g.lineWidth = 5; g.setLineDash([2, 12]); g.beginPath(); g.moveTo(206, 48); g.lineTo(206, 214); g.stroke(); g.setLineDash([]);
    g.fillStyle = I.red; g.beginPath(); g.moveTo(206, 194); g.lineTo(222, 210); g.lineTo(206, 226); g.lineTo(190, 210); g.closePath(); g.fill();
  },
  notes(g) { // linked notes: a small graph with one glowing note
    const I = ORCHID, P = [[74, 172], [124, 74], [186, 140], [120, 200]]; g.lineCap = 'round';
    g.strokeStyle = I.soft; g.lineWidth = 9; [[0, 1], [1, 2], [2, 3], [3, 0], [1, 3]].forEach(([a, b]) => { g.beginPath(); g.moveTo(...P[a]); g.lineTo(...P[b]); g.stroke(); });
    P.forEach(([x, y], i) => { if (i === 1) return glow(g, x, y, 15, ORCHID.berry); g.fillStyle = i === 2 ? I.violet : I.ink; g.beginPath(); g.arc(x, y, 19, 0, 7); g.fill(); });
  },
  mail(g) { // calendar page with an envelope tucked in front
    const I = ORCHID; g.lineCap = g.lineJoin = 'round';
    g.fillStyle = I.ink; g.beginPath(); g.roundRect(48, 54, 140, 124, 16); g.fill();
    g.fillStyle = I.berry; g.beginPath(); g.roundRect(48, 54, 140, 34, [16, 16, 0, 0]); g.fill();
    g.fillStyle = '#3a0033'; g.fillRect(78, 40, 12, 30); g.fillRect(146, 40, 12, 30);
    g.fillStyle = 'rgba(58,0,51,.55)'; for (let r = 0; r < 2; r++) for (let c = 0; c < 4; c++) g.fillRect(64 + c * 30, 102 + r * 28, 18, 14);
    g.fillStyle = I.violet; g.beginPath(); g.roundRect(118, 138, 100, 70, 10); g.fill();
    g.strokeStyle = '#1f1330'; g.lineWidth = 7; g.beginPath(); g.moveTo(128, 148); g.lineTo(168, 176); g.lineTo(208, 148); g.stroke();
    glow(g, 206, 52, 8);
  },
};
function orchidIcon(name, S = 256) {
  const c = document.createElement('canvas'); c.width = c.height = S; const g = c.getContext('2d');
  const done = orchidTile(g, S); ICONS[name](g); done();
  return c;
}

// Symbiote Genome: angle brackets around a glowing slash, a strand running into the node.
ICONS.code = function (g) {
  const I = ORCHID; g.lineCap = g.lineJoin = 'round';
  g.lineWidth = 20; g.strokeStyle = I.ink;
  g.beginPath(); g.moveTo(96, 74); g.lineTo(46, 128); g.lineTo(96, 182); g.stroke();
  g.beginPath(); g.moveTo(160, 74); g.lineTo(210, 128); g.lineTo(160, 182); g.stroke();
  g.strokeStyle = I.violet; g.lineWidth = 16; g.beginPath(); g.moveTo(144, 64); g.lineTo(112, 192); g.stroke();
  g.strokeStyle = I.soft; g.lineWidth = 4; g.beginPath(); g.moveTo(112, 192); g.bezierCurveTo(120, 220, 170, 214, 196, 204); g.stroke();
  glow(g, 198, 202, 10, ORCHID.berry);
};

// Symbiote Drive: a cloud holding a small padlock, a strand running out to a glowing node.
ICONS.drive = function (g) {
  const I = ORCHID; g.lineCap = g.lineJoin = 'round';
  g.fillStyle = I.ink; g.beginPath();
  g.moveTo(70, 172); g.bezierCurveTo(40, 172, 34, 128, 66, 120); g.bezierCurveTo(66, 84, 112, 70, 132, 96);
  g.bezierCurveTo(146, 70, 196, 76, 194, 116); g.bezierCurveTo(226, 118, 228, 172, 192, 172); g.closePath(); g.fill();
  g.fillStyle = I.berry; g.beginPath(); g.roundRect(106, 128, 46, 36, 7); g.fill();
  g.strokeStyle = I.berry; g.lineWidth = 8; g.beginPath(); g.arc(129, 128, 14, Math.PI, 0); g.stroke();
  g.fillStyle = I.ink; g.beginPath(); g.arc(129, 144, 5, 0, 7); g.fill();
  g.strokeStyle = I.violet; g.lineWidth = 8; g.beginPath(); g.moveTo(129, 172); g.bezierCurveTo(129, 200, 170, 196, 190, 206); g.stroke();
  glow(g, 194, 208, 10, ORCHID.berry);
};

// Docs & Sheets: a page with text lines overlapping a small grid, a strand to a glowing node.
ICONS.docs = function (g) {
  const I = ORCHID; g.lineCap = g.lineJoin = 'round';
  g.fillStyle = I.ink; g.beginPath(); g.roundRect(50, 44, 104, 136, 14); g.fill();
  g.strokeStyle = '#3a0033'; g.lineWidth = 8; [78, 100, 122].forEach((y, i) => { g.beginPath(); g.moveTo(70, y); g.lineTo(i === 2 ? 112 : 134, y); g.stroke(); });
  g.fillStyle = I.violet; g.beginPath(); g.roundRect(112, 112, 100, 88, 12); g.fill();
  g.strokeStyle = '#1f1330'; g.lineWidth = 5; g.beginPath(); g.moveTo(112, 141); g.lineTo(212, 141); g.moveTo(112, 170); g.lineTo(212, 170); g.moveTo(145, 112); g.lineTo(145, 200); g.moveTo(178, 112); g.lineTo(178, 200); g.stroke();
  g.fillStyle = I.berry; g.fillRect(148, 144, 27, 23);
  g.strokeStyle = I.soft; g.lineWidth = 4; g.beginPath(); g.moveTo(80, 180); g.bezierCurveTo(80, 214, 120, 222, 150, 222); g.stroke();
  glow(g, 66, 214, 9, ORCHID.berry);
};

// Symbiote Reader: an open book with sound waves rising from it.
ICONS.reader = function (g) {
  const I = ORCHID; g.lineCap = g.lineJoin = 'round';
  g.fillStyle = I.ink;
  g.beginPath(); g.moveTo(128, 120); g.bezierCurveTo(104, 104, 72, 100, 44, 106); g.lineTo(44, 204); g.bezierCurveTo(72, 198, 104, 202, 128, 218); g.closePath(); g.fill();
  g.fillStyle = I.violet;
  g.beginPath(); g.moveTo(128, 120); g.bezierCurveTo(152, 104, 184, 100, 212, 106); g.lineTo(212, 204); g.bezierCurveTo(184, 198, 152, 202, 128, 218); g.closePath(); g.fill();
  g.strokeStyle = '#3a0033'; g.lineWidth = 6; [134, 154, 174].forEach(y => { g.beginPath(); g.moveTo(60, y - 6); g.bezierCurveTo(80, y - 10, 100, y - 6, 114, y + 2); g.stroke(); });
  g.strokeStyle = '#1f1330'; [134, 154, 174].forEach(y => { g.beginPath(); g.moveTo(142, y + 2); g.bezierCurveTo(156, y - 6, 176, y - 10, 196, y - 6); g.stroke(); });
  g.strokeStyle = I.berry; g.lineWidth = 9;
  [[24, .9], [44, .75], [64, .6]].forEach(([r, a]) => { g.globalAlpha = a; g.beginPath(); g.arc(128, 96, r, Math.PI * 1.22, Math.PI * 1.78); g.stroke(); });
  g.globalAlpha = 1; glow(g, 128, 92, 9);
};
