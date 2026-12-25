// Small helpers for building the page.
export function h(tag, props = {}, ...children) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(props ?? {})) {
    if (v === undefined || v === null || v === false) continue;
    if (k === "css") el.style.cssText = v;
    else if (k.startsWith("on")) el.addEventListener(k.slice(2), v);
    else if (k in el && typeof v !== "string") el[k] = v;
    else el.setAttribute(k === "cls" ? "class" : k, v === true ? "" : v);
  }
  el.append(...children.flat().filter((c) => c !== null && c !== undefined && c !== false));
  return el;
}
const PATHS = {
  home: "M4 11.5 12 5l8 6.5M6.5 10v9h11v-9", undo: "M9 7 4.5 11.5 9 16M5 11.5h9a5 5 0 0 1 0 10h-2", redo: "m15 7 4.5 4.5L15 16M19 11.5h-9a5 5 0 0 0 0 10h2", more: "M12 5.5v.01M12 12v.01M12 18.5v.01",
  bullets: "M9 6h11M9 12h11M9 18h11M4.5 6v.01M4.5 12v.01M4.5 18v.01", numbers: "M10 6h10M10 12h10M10 18h10M4 4.5l1.5-1V8M4 11.5c.5-1.5 3-1 2.5.5L4 15h3M4 17.5h2.5L5 19c2.500 0 2 2.500-1 2", indent: "M11 6h9M11 12h9M11 18h9M4 9l3 3-3 3", outdent: "M11 6h9M11 12h9M11 18h9M7 9l-3 3 3 3",
  left: "M4 6h16M4 10h10M4 14h16M4 18h10", center: "M4 6h16M7 10h10M4 14h16M7 18h10", right: "M4 6h16M10 10h10M4 14h16M10 18h10", justify: "M4 6h16M4 10h16M4 14h16M4 18h16",
  link: "M10 14a4 4 0 0 0 5.700 0l3-3a4 4 0 0 0-5.700-5.700l-1 1M14 10a4 4 0 0 0-5.700 0l-3 3a4 4 0 0 0 5.700 5.700l1-1", image: "M4 5h16v14H4zM4 16l5-5 4 4 3-3 4 4M15.500 8.500v.01", table: "M4 5h16v14H4zM4 10h16M4 14.500h16M10 5v14", search: "M10.500 17a6.500 6.500 0 1 0 0-13 6.500 6.500 0 0 0 0 13ZM15.500 15.500 20 20", plus: "M12 5v14M5 12h14",
  star: "m12 4 2.500 5.200 5.700.800-4.100 4 1 5.700-5.100-2.700-5.100 2.700 1-5.700-4.100-4 5.700-.800z", down: "m7 10 5 5 5-5", close: "M6 6l12 12M18 6 6 18", check: "m5 12.500 4.500 4.500L19 7.500", merge: "M4 5h16v14H4zM8 12h8M10 9.500 8 12l2 2.500M14 9.500l2 2.500-2 2.500", wrap: "M4 6h16M4 12h13a3 3 0 0 1 0 6h-4M15 15.500 12.500 18l2.500 2.500M4 18h5", borders: "M4 4h16v16H4zM12 4v16M4 12h16", filter: "M4 5h16l-6 7.500V19l-4-2v-4.500z", file: "M7 3.500h7l4.500 4.500v12.500H7zM14 3.500V8h4.500", folder: "M3.500 6h6l2 2.500h9V19h-17z", clear: "M6 5h12M12 5v6M9 19h5M4 4l16 16", sum: "M17 6V5H7l5.500 7L7 19h10v-1", copy: "M9 9h11v11H9zM15 9V4H4v11h5", paste: "M8 5H5.500v15h13V5H16M9 3.500h6V7H9z",
};
export function icon(name, size = 20) {
  const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
  for (const [k, v] of Object.entries({ viewBox: "0 0 24 24", width: size, height: size, fill: "none", stroke: "currentColor", "stroke-width": /^(more)$/.test(name) ? 3 : 1.8, "stroke-linecap": "round", "stroke-linejoin": "round", "aria-hidden": "true" })) svg.setAttribute(k, v);
  const p = document.createElementNS(svg.namespaceURI, "path");
  p.setAttribute("d", PATHS[name]);
  svg.append(p);
  return svg;
}
/** A toolbar button. `look` is an icon name or a short text. It never takes the focus away from the text. */
export function tool(look, label, action, props = {}) {
  const b = h("button", { type: "button", cls: "tool", title: label, "aria-label": label, onmousedown: (e) => e.preventDefault(), onclick: (e) => action(e, b), ...props }, look in PATHS ? icon(look) : look);
  return b;
}
let toastTimer;
export function toast(text, action) {
  const box = document.getElementById("toast");
  box.replaceChildren(h("span", {}, text), ...(action ? [h("button", { cls: "plain", onclick: () => { box.replaceChildren(); action.run(); } }, action.label)] : []));
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => box.replaceChildren(), action ? 9000 : 4500);
}
const wide = () => matchMedia("(min-width: 700px)").matches;
/** A question. `buttons`: [{label, value, main, wall}]; `value` may be a function that returns undefined to stay open. */
export function ask({ title, body = [], buttons = [{ label: "OK", value: true, main: true }], wall = false, focus }) {
  return new Promise((done) => {
    const back = document.activeElement;
    let result = null;
    const d = h("dialog", { cls: wall ? "ask wall" : "ask", "aria-labelledby": "ask-title", onclose: () => { d.remove(); back?.focus?.({ preventScroll: true }); done(result); } });
    const end = async (b) => { const v = typeof b.value === "function" ? await b.value() : b.value; if (v === undefined) return; result = v; d.close(); };
    const form = h("form", { method: "dialog", noValidate: true, onsubmit: (e) => { e.preventDefault(); const b = buttons.find((x) => x.main) ?? buttons.at(-1); end(b); } },
      h("h2", { id: "ask-title" }, title), h("div", { cls: "body" }, body), h("div", { cls: "row end" }, buttons.map((b) => h("button", { type: "button", cls: b.main ? "main" : "", onclick: () => end(b) }, b.label))));
    d.append(form);
    document.body.append(d);
    d.showModal();
    (focus ?? d.querySelector("input,select,textarea") ?? d.querySelector("button.main"))?.focus();
    focus?.select?.();
  });
}
export async function askText({ title, label, value = "", ok = "OK", check = () => "" }) {
  const input = h("input", { type: "text", id: "ask-text", autocomplete: "off", spellcheck: "false" });
  input.value = value;
  const problem = h("p", { cls: "bad", role: "alert" });
  return ask({ title, body: [h("label", {}, label, input), problem], focus: input, buttons: [{ label: "Cancel", value: null }, { label: ok, main: true, value: () => { const p = check(input.value.trim()); problem.textContent = p; return p ? undefined : input.value.trim(); } }] });
}
let openMenu = null;
/** A list of actions beside `where` (an element or {x, y}). items: [label, action, {off, on, key}] | "-" | element */
export function menu(where, items, label = "Menu") {
  openMenu?.();
  const back = document.activeElement;
  const box = h("div", { cls: "menu", role: "menu", "aria-label": label, onmousedown: (e) => { if (!e.target.closest("input,select")) e.preventDefault(); } });
  const close = () => { box.remove(); removeEventListener("pointerdown", away, true); removeEventListener("keydown", keys, true); openMenu = null; };
  const away = (e) => { if (!box.contains(e.target)) { close(); if (where.contains?.(e.target)) { const stop = (c) => { c.stopPropagation(); c.preventDefault(); }; addEventListener("click", stop, { capture: true, once: true }); setTimeout(() => removeEventListener("click", stop, true), 400); } } };
  const buttons = () => [...box.querySelectorAll("button:not(:disabled)")];
  const keys = (e) => {
    if (e.key === "Escape") { close(); back?.focus?.(); }
    else if (e.key === "ArrowDown" || e.key === "ArrowUp") { const list = buttons(), i = list.indexOf(document.activeElement); list[(i + (e.key === "ArrowDown" ? 1 : list.length - (i < 0 ? 0 : 1))) % list.length]?.focus(); }
    else if (e.key === "Tab") { close(); return; }
    else return;
    e.preventDefault(); e.stopPropagation();
  };
  for (const it of items) {
    if (!it) continue;
    if (it === "-") box.append(h("hr"));
    else if (it instanceof Element) box.append(it);
    else { const [text, run, o = {}] = it; box.append(h("button", { type: "button", role: o.on === undefined ? "menuitem" : "menuitemcheckbox", "aria-checked": o.on === undefined ? null : String(o.on), disabled: !!o.off, onclick: () => { close(); back?.focus?.({ preventScroll: true }); run(); } }, h("span", { cls: "tick" }, o.on ? icon("check", 16) : ""), h("span", { cls: "grow" }, text), o.key ? h("kbd", {}, o.key) : "")); }
  }
  box.close = close;
  document.body.append(box);
  const r = where.getBoundingClientRect?.() ?? { left: where.x, right: where.x, top: where.y, bottom: where.y };
  const w = box.offsetWidth, t = box.offsetHeight;
  box.style.left = `${Math.max(8, Math.min(r.left, innerWidth - w - 8))}px`;
  box.style.top = `${r.bottom + 4 + t < innerHeight - 8 ? r.bottom + 4 : Math.max(8, r.top - t - 4)}px`;
  addEventListener("pointerdown", away, true);
  addEventListener("keydown", keys, true);
  openMenu = close;
  return box;
}
export const closeMenu = () => { if (!openMenu) return false; openMenu(); return true; };
const INKS = ["#000000", "#595959", "#A6A6A6", "#FFFFFF", "#7A3EDB", "#C62F2F", "#C76A0E", "#A88400", "#1F8A4C", "#1767B0", "#0F7C86", "#B03A8E"];
const PAPERS = ["#FFFFFF", "#D9D9D9", "#E7DAFF", "#F9D3D3", "#FCE3C6", "#FFF0B3", "#D3F2DC", "#D3E6FA", "#9D5CFF", "#E24A4A", "#F08A24", "#404040"];
export function palette(where, kind, none, pick) {
  const box = menu(where, [[none, () => pick(null)], h("div", { cls: "swatches" }, (kind === "ink" ? INKS : PAPERS).map((c) => h("button", { type: "button", role: "menuitem", "aria-label": c, title: c, css: `background:${c}`, onclick: () => { box.close(); pick(c); } })))], "Colors");
}
export const phone = () => !wide();
