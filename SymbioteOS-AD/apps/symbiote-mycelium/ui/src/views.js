// Shows a .base file: as a table, as cards, or as a board whose cards can move. What a move writes is one property in one note.
import "../gen/bases.js";
import { $, icon, menu } from "./bits.js";
import { columnsOf, groupProp, labelOf, seedOf, viewOf, viewsOf, yamlValue } from "./boards.js";
import { esc } from "./read.js";
import { baseOf, dirOf, frontMatter, iconOf, linksIn, listProp, nameOf, pictureIn, tagsIn } from "./text.js";

/** Load `<img data-src>` pictures when they come near the screen. `load(target, from)` gives the picture or "". */
export function lazyPictures(root, load) {
  const show = (img) => load(img.dataset.src, img.dataset.from || "").then((src) => { if (!src) throw new Error("missing"); img.src = src; img.hidden = false; }).catch(() => img.closest(".pic")?.classList.add("gone"));
  const eye = new IntersectionObserver((seen) => { for (const s of seen) if (s.isIntersecting) { eye.unobserve(s.target); show($("img", s.target)); } }, { rootMargin: "300px" });
  for (const p of root.querySelectorAll(".pic")) eye.observe(p);
}

/**
 * ctx: { path, text, find(target, from), note(path), files(), picture(target, from), shown(path), show(path, view), open(path),
 *        set(path, properties), create({ folder, tags, props }) }. `fixed` is the view an embed names.
 */
export function base(el, path, fixed, ctx) {
  const SNB = window.SNB, box = document.createElement("div");
  box.className = "base";
  let board = null, held = null;

  const cell = (v, id, file) => (id === "file.name" ? `<a href="#" class="wiki" data-note="${esc(file.path)}">${file.icon ? `<span class="ico">${esc(file.icon)}</span>` : ""}${esc(file.name)}</a>`
    : v?.__link ? `<a href="#" class="wiki" data-note="${esc(v.__link)}">${esc(v.label || nameOf(v.__link))}</a>`
    : v?.__file ? `<a href="#" class="wiki" data-note="${esc(v.__file.path)}">${esc(v.__file.name)}</a>`
    : Array.isArray(v) ? v.map((x) => cell(x, "", file)).join(", ") : v instanceof Date ? esc(SNB.fmtDate(v)) : v == null ? "" : esc(typeof v === "object" ? JSON.stringify(v) : v));

  function draw() {
    const at = [...box.querySelectorAll(".board,.scroll")].map((s) => s.scrollLeft), text = path === ctx.path ? ctx.text : ctx.note(path);
    try {
      const file = SNB.yaml(text) || {}, view = viewOf(file, fixed || ctx.shown(path)), all = viewsOf(file);
      const files = ctx.files().map((n) => {
        const f = frontMatter(n.text);
        return { path: n.path, name: nameOf(n.path), base: baseOf(n.path), folder: dirOf(n.path), ext: "md", icon: iconOf(n.text), mtime: n.time, ctime: n.time, size: n.text.length, tags: tagsIn(n.text).map((t) => t.toLowerCase()), links: linksIn(n.text).map((l) => ctx.find(l.target, n.path) || l.target), props: { ...(f ? SNB.yaml(f.body) || {} : {}), tags: listProp(n.text, "tags") } };
      });
      const r = SNB.run(text, view.name, files, { resolve: (t) => ctx.find(t), thisFile: files.find((x) => x.path === ctx.path) });
      const columns = r.columns.map((c) => ({ ...c, label: labelOf(file, c.id) })), image = view.image ? String(view.image) : "", isBoard = view.type === "kanban" && !!view.groupBy;
      const card = (row, move) => {
        const cover = image && pictureIn(row.file.props[image.replace(/^note\./, "")]);
        return `<article class="bcard" data-card="${esc(row.file.path)}"${move ? ' draggable="true"' : ""}>${cover ? `<span class="pic${view.imageFit === "contain" ? " fit" : ""}"><img hidden alt="" data-src="${esc(cover)}" data-from="${esc(row.file.path)}"></span>` : ""}
          <div class="btop">${columns.some((c) => c.id === "file.name") || !columns.length ? `<b>${cell(null, "file.name", row.file)}</b>` : `<b>${cell(row.cells[0], columns[0].id, row.file)}</b>`}${move ? `<button class="ib" data-move aria-label="Move ${esc(row.file.name)}" title="Move">${icon("next")}</button>` : ""}</div>
          ${columns.map((c, i) => [c, cell(row.cells[i], c.id, row.file)]).filter(([c, html], i) => html && c.id !== "file.name" && c.id !== image && `note.${c.id}` !== image && (i || columns.some((x) => x.id === "file.name"))).map(([c, html]) => `<p><small>${esc(c.label)}</small>${html}</p>`).join("")}</article>`;
      };
      board = null;
      let body;
      if (isBoard) {
        const prop = groupProp(view), { columns: cols, left } = columnsOf(view, r.groups);
        board = { prop, cols, seed: seedOf(file.filters, view.filters) };
        body = `<div class="board" tabindex="0" role="group" aria-label="${esc(r.name || "Board")}">${cols.map((c, i) => `<section class="bcol" data-col="${i}"><h4>${esc(c.key || `No ${labelOf(file, view.groupBy.property ?? view.groupBy).toLowerCase()}`)} <small>${c.rows.length}</small></h4>${c.rows.map((row) => card(row, prop && !Array.isArray(row.file.props[prop]))).join("")}${prop && !Array.isArray(c.value) ? `<button class="bnew" data-new>${icon("plus")}New</button>` : ""}</section>`).join("")}</div>${left ? `<p class="dim">${left} more ${left === 1 ? "note is" : "notes are"} in none of these columns.</p>` : ""}`;
      } else if (view.type === "cards") body = r.groups.map((g) => `${g.key ? `<h4>${esc(g.key)}</h4>` : ""}<div class="gallery">${g.rows.map((row) => card(row, false)).join("")}</div>`).join("");
      else body = r.groups.map((g) => `${g.key ? `<h4>${esc(g.key)}</h4>` : ""}<div class="scroll"><table><thead><tr>${columns.map((c) => `<th>${esc(c.label)}</th>`).join("")}</tr></thead><tbody>${g.rows.map((row) => `<tr>${row.cells.map((v, i) => `<td>${cell(v, columns[i].id, row.file)}</td>`).join("")}</tr>`).join("")}</tbody></table></div>`).join("");
      const count = `${r.count} ${r.count === 1 ? "note" : "notes"}`;
      box.innerHTML = `<div class="basehead">${all.length > 1 && !fixed ? `<div class="chips" role="group" aria-label="Views">${all.map((x) => `<button data-view="${esc(x.name || "")}" aria-pressed="${x === view || x.name === view.name}">${esc(x.name || x.type)}</button>`).join("")}</div><span class="mono">${count}</span>` : `<span class="mono">${esc(r.name || nameOf(path).replace(/\.base$/i, ""))} · ${count}</span>`}</div>${r.count || isBoard ? body : '<p class="dim">No notes fit this view.</p>'}`;
      lazyPictures(box, ctx.picture);
      [...box.querySelectorAll(".board,.scroll")].forEach((s, i) => { s.scrollLeft = at[i] || 0; });
    } catch (e) { box.textContent = `This view could not be read: ${e.message}`; }
  }

  const place = (card) => { const path = card.dataset.card, from = +card.closest(".bcol").dataset.col; return { path, from, row: board.cols[from].rows.find((r) => r.file.path === path) }; };
  const move = async ({ path, from }, to) => { if (to !== from && board.cols[to] && !Array.isArray(board.cols[to].value)) await ctx.set(path, { [board.prop]: yamlValue(board.cols[to].value) }); };
  box.addEventListener("click", (e) => {
    const b = e.target.closest("button"), card = e.target.closest("[data-card]");
    if (b?.dataset.view !== undefined) { ctx.show(path, b.dataset.view); draw(); $('[aria-pressed="true"]', box)?.focus(); return; }
    if (b && "new" in b.dataset) { const c = board.cols[+b.closest(".bcol").dataset.col], near = board.cols.flatMap((x) => x.rows)[0]; ctx.create({ ...board.seed, folder: board.seed.folder || (near ? near.file.folder : dirOf(path)), props: { ...board.seed.props, ...(c.value === null ? {} : { [board.prop]: c.value }) } }); return; }
    if (b && "move" in b.dataset) { const p = place(card); menu(b, board.cols.map((c, i) => ({ label: c.key || "None", note: i === p.from ? "Now" : "", run: () => move(p, i) }))); return; }
    if (card && !e.target.closest("a,button")) ctx.open(card.dataset.card);
  });
  box.addEventListener("dragstart", (e) => { const card = e.target.closest?.("[data-card]"); held = card && board ? place(card) : null; if (held) { e.dataTransfer.setData("text/plain", nameOf(held.path)); e.dataTransfer.effectAllowed = "move"; } });
  const light = (col) => { $(".bcol.drop", box)?.classList.remove("drop"); col?.classList.add("drop"); };
  box.addEventListener("dragover", (e) => { const col = held && e.target.closest?.(".bcol"); if (col) { e.preventDefault(); light(col); } });
  box.addEventListener("dragend", () => { held = null; light(); });
  box.addEventListener("drop", (e) => { const col = e.target.closest?.(".bcol"), h = held; held = null; light(); if (!col || !h) return; e.preventDefault(); move(h, +col.dataset.col); });

  box.redraw = () => { if (!held) draw(); };
  draw();
  el.replaceWith(box);
}
