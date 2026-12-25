// The graph: every note is a dot, every link a line. Drag to move, scroll or pinch to zoom.
export function createGraph(canvas, { open }) {
  let nodes = [], edges = [], here = "", frame = 0, heat = 0, view = { x: 0, y: 0, k: 1 }, hover = null, colors = {};
  const pointers = new Map();
  let drag = null, moved = 0, spread = 0, fit = true; // `fit` frames every dot until someone moves the view

  function load(vault, current) {
    here = current;
    const css = getComputedStyle(document.body), c = (n) => css.getPropertyValue(n).trim();
    colors = { acc: c("--acc"), soft: c("--soft"), deep: c("--deep"), ink: c("--ink"), line: c("--line") };
    const old = new Map(nodes.map((n) => [n.path, n])), index = new Map();
    nodes = vault.list().filter((n) => !vault.isTemplate(n.path)).slice(0, 1500).map((n, i) => {
      const o = old.get(n.path), a = i * 2.4, r = 14 * Math.sqrt(i + 1);
      return { path: n.path, name: n.name, x: o?.x ?? Math.cos(a) * r, y: o?.y ?? Math.sin(a) * r, vx: 0, vy: 0, links: 0 };
    });
    nodes.forEach((n) => index.set(n.path, n));
    const seen = new Set();
    edges = [];
    for (const n of nodes) for (const l of vault.get(n.path).links) {
      const to = index.get(vault.resolve(l.target, n.path));
      if (!to || to === n || seen.has(n.path + "\n" + to.path) || seen.has(to.path + "\n" + n.path)) continue;
      seen.add(n.path + "\n" + to.path);
      edges.push([n, to]); n.links++; to.links++;
    }
    heat = 1; fit = true;
    if (matchMedia("(prefers-reduced-motion: reduce)").matches) { for (let i = 0; i < 200; i++) step(); heat = 0; }
    tick();
  }
  function step() {
    // Dots push only on neighbours in nearby squares, so a large vault stays quick.
    const size = 90, grid = new Map();
    for (const n of nodes) { const k = `${Math.floor(n.x / size)},${Math.floor(n.y / size)}`; if (!grid.has(k)) grid.set(k, []); grid.get(k).push(n); }
    for (const n of nodes) {
      const gx = Math.floor(n.x / size), gy = Math.floor(n.y / size);
      for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) for (const m of grid.get(`${gx + i},${gy + j}`) || []) {
        if (m === n) continue;
        const dx = n.x - m.x || Math.random() - 0.5, dy = n.y - m.y || Math.random() - 0.5, d2 = Math.max(dx * dx + dy * dy, 25);
        if (d2 < size * size) { const f = 260 / d2; n.vx += dx * f * 0.1; n.vy += dy * f * 0.1; }
      }
      n.vx -= n.x * 0.004; n.vy -= n.y * 0.004;
    }
    for (const [a, b] of edges) {
      const dx = b.x - a.x, dy = b.y - a.y, d = Math.hypot(dx, dy) || 1, f = ((d - 60) / d) * 0.03;
      a.vx += dx * f; a.vy += dy * f; b.vx -= dx * f; b.vy -= dy * f;
    }
    for (const n of nodes) { if (n !== drag?.node) { n.x += n.vx * heat; n.y += n.vy * heat; } n.vx *= 0.8; n.vy *= 0.8; }
    heat *= 0.992;
  }
  function tick() { cancelAnimationFrame(frame); if (heat > 0.02) step(); draw(); if (heat > 0.02) frame = requestAnimationFrame(tick); }
  const radius = (n) => 4 + Math.min(9, Math.sqrt(n.links) * 1.8);
  function draw() {
    const w = canvas.clientWidth, h = canvas.clientHeight, dpr = devicePixelRatio || 1;
    if (!w) return;
    if (canvas.width !== Math.round(w * dpr) || canvas.height !== Math.round(h * dpr)) { canvas.width = Math.round(w * dpr); canvas.height = Math.round(h * dpr); }
    if (fit && nodes.length) {
      const xs = nodes.map((n) => n.x), ys = nodes.map((n) => n.y), [l, r, t, b] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
      const k = Math.min(2, Math.max(0.15, Math.min((w - 160) / (r - l || 1), (h - 120) / (b - t || 1))));
      view = { k, x: (-(l + r) / 2) * k, y: (-(t + b) / 2) * k };
    }
    const g = canvas.getContext("2d");
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    g.clearRect(0, 0, w, h);
    g.translate(w / 2 + view.x, h / 2 + view.y); g.scale(view.k, view.k);
    const near = new Set(hover ? [hover] : []);
    if (hover) for (const [a, b] of edges) { if (a === hover) near.add(b); if (b === hover) near.add(a); }
    g.lineWidth = 1 / view.k;
    for (const [a, b] of edges) { const lit = a === hover || b === hover; g.strokeStyle = colors.soft; g.globalAlpha = lit ? 1 : 0.3; g.beginPath(); g.moveTo(a.x, a.y); g.lineTo(b.x, b.y); g.stroke(); }
    for (const n of nodes) {
      g.globalAlpha = hover && !near.has(n) ? 0.35 : 1;
      g.fillStyle = n.path === here ? colors.ink : n.links ? colors.acc : colors.deep;
      g.beginPath(); g.arc(n.x, n.y, radius(n), 0, 7); g.fill();
    }
    g.font = `${12 / view.k}px Inter, sans-serif`; g.textAlign = "center"; g.fillStyle = colors.ink;
    for (const n of nodes) if (near.has(n) || n.path === here || (view.k > 0.9 && n.links > 3) || view.k > 1.7 || nodes.length <= 40) { g.globalAlpha = hover && !near.has(n) ? 0.35 : 1; g.fillText(n.name.slice(0, 40), n.x, n.y + radius(n) + 14 / view.k); }
    g.globalAlpha = 1;
  }
  const spot = (e) => { const r = canvas.getBoundingClientRect(); return { x: (e.clientX - r.left - r.width / 2 - view.x) / view.k, y: (e.clientY - r.top - r.height / 2 - view.y) / view.k }; };
  const hit = (p, slack) => { let best = null, far = Infinity; for (const n of nodes) { const d = Math.hypot(n.x - p.x, n.y - p.y) - radius(n); if (d < slack / view.k && d < far) { best = n; far = d; } } return best; };
  function zoom(f, e) { fit = false; const r = canvas.getBoundingClientRect(), x = e.clientX - r.left - r.width / 2, y = e.clientY - r.top - r.height / 2, k = Math.min(5, Math.max(0.15, view.k * f)); view.x = x - ((x - view.x) * k) / view.k; view.y = y - ((y - view.y) * k) / view.k; view.k = k; draw(); }
  canvas.addEventListener("wheel", (e) => { e.preventDefault(); zoom(Math.exp(-e.deltaY * 0.0015), e); }, { passive: false });
  canvas.addEventListener("pointerdown", (e) => { canvas.setPointerCapture(e.pointerId); pointers.set(e.pointerId, e); moved = 0; spread = 0; drag = pointers.size === 1 ? { node: hit(spot(e), e.pointerType === "touch" ? 16 : 6), x: e.clientX, y: e.clientY } : null; });
  canvas.addEventListener("pointermove", (e) => {
    if (!pointers.has(e.pointerId)) { const n = hit(spot(e), 6); if (n !== hover) { hover = n; canvas.style.cursor = n ? "pointer" : ""; draw(); } return; }
    pointers.set(e.pointerId, e);
    if (pointers.size === 2) { const [a, b] = [...pointers.values()], d = Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY); if (spread) zoom(d / spread, { clientX: (a.clientX + b.clientX) / 2, clientY: (a.clientY + b.clientY) / 2 }); spread = d; moved = 99; return; }
    if (!drag) return;
    fit = false;
    const dx = e.clientX - drag.x, dy = e.clientY - drag.y; drag.x = e.clientX; drag.y = e.clientY; moved += Math.abs(dx) + Math.abs(dy);
    if (drag.node) { drag.node.x += dx / view.k; drag.node.y += dy / view.k; if (heat < 0.3) { heat = 0.3; tick(); } } else { view.x += dx; view.y += dy; }
    draw();
  });
  const up = (e) => { pointers.delete(e.pointerId); if (e.type === "pointerup" && drag?.node && moved < 6) open(drag.node.path); drag = null; };
  canvas.addEventListener("pointerup", up); canvas.addEventListener("pointercancel", up);
  new ResizeObserver(draw).observe(canvas);
  return { load, stop() { cancelAnimationFrame(frame); heat = 0; }, count: () => ({ notes: nodes.length, links: edges.length }) };
}
