// Small pieces every screen uses: icons, questions, menus and short messages.
import { esc } from "./read.js";
export const $ = (s, root = document) => root.querySelector(s);

const PATHS = {
  notes: "M7 3h7l4 4v14H7zM14 3v4h4M10 12h5M10 16h5", search: "M11 5a6 6 0 1 0 0 12 6 6 0 0 0 0-12M15.5 15.5 20 20", check: "M5 5h14v14H5zM8.5 12l2.5 2.5 4.5-5", bell: "M6 17V11a6 6 0 0 1 12 0v6l1.5 1.5h-15zM10.5 21h3",
  plus: "M12 5v14M5 12h14", back: "M14.5 5 8 12l6.5 7", next: "M9.5 5 16 12l-6.5 7", more: "M12 5.5v.01M12 12v.01M12 18.5v.01", pin: "M9 4h6l-1 6 3 3H7l3-3zM12 13v7", graph: "M6 8a2 2 0 1 0 0-4 2 2 0 0 0 0 4M18 11a2 2 0 1 0 0-4 2 2 0 0 0 0 4M9 20a2 2 0 1 0 0-4 2 2 0 0 0 0 4M8 6.5l8 2M7 8l1.5 8M10.5 16.5 16.5 10.5",
  today: "M12 8a4 4 0 1 0 0 8 4 4 0 0 0 0-8M12 3v2M12 19v2M3 12h2M19 12h2M5.6 5.6 7 7M17 17l1.4 1.4M5.6 18.4 7 17M17 7l1.4-1.4", calendar: "M5 6h14v14H5zM5 10h14M9 3v4M15 3v4M9 14h.01M12 14h.01M15 14h.01M9 17h.01M12 17h.01", folder: "M4 6h6l2 2h8v11H4z", trash: "M5 7h14M10 4h4M7 7l1 13h8l1-13M10.5 11v5M13.5 11v5", eye: "M3 12s3.5-6 9-6 9 6 9 6-3.5 6-9 6-9-6-9-6M12 9.5a2.5 2.5 0 1 0 0 5 2.5 2.5 0 0 0 0-5",
  pen: "M5 19l1-4L16 5l3 3L9 18zM14 7l3 3", bold: "M8 5h5a3.5 3.5 0 0 1 0 7H8zM8 12h6a3.5 3.5 0 0 1 0 7H8z", italic: "M14 5h-4M14 19h-4M13.5 5l-3 14", head: "M7 5v14M17 5v14M7 12h10", list: "M9 7h10M9 12h10M9 17h10M5 7v.01M5 12v.01M5 17v.01", link: "M8 7H5v10h3M16 7h3v10h-3M9.5 12h5",
  picture: "M4 5h16v14H4zM4 16l5-5 4 4 3-2 4 4M15.5 9v.01", in: "M10 7h10M10 12h10M10 17h10M4 9l3 3-3 3", out: "M10 7h10M10 12h10M10 17h10M7 9l-3 3 3 3", gear: "M12 9a3 3 0 1 0 0 6 3 3 0 0 0 0-6M12 3v3M12 18v3M3 12h3M18 12h3M5.6 5.600l2.1 2.100M16.3 16.300l2.1 2.100M5.6 18.400l2.1-2.100M16.3 7.700l2.1-2.1",
  close: "M6 6l12 12M18 6 6 18", down: "M6 9.5l6 6 6-6", send: "M12 19V5M6 11l6-6 6 6", side: "M4 5h16v14H4zM9 5v14", board: "M4 5h4.500v14H4zM10 5h4.500v9H10zM16 5h4v6h-4z",
};
export const icon = (name) => `<svg class="i" viewBox="0 0 24 24" aria-hidden="true"><path d="${PATHS[name]}"/></svg>`;

/** The mark: one cell in three lobes with a gold wall. The open vault's lobe is lit. */
export const cell = (vault) => `<svg class="cell" viewBox="40 56 432 352" aria-hidden="true" data-lit="${vault}"><path class="os" d="M256 66C194 66 158 120 172 180c11 49 50 72 84 85 34-13 73-36 84-85C354 120 318 66 256 66Z"/><path class="work" d="M88 246c-49 34-33 111 20 138 45 23 91-1 114-36 14-22 22-58 34-83-45-33-119-53-168-19Z"/><path class="colony" d="M424 246c49 34 33 111-20 138-45 23-91-1-114-36-14-22-22-58-34-83 45-33 119-53 168-19Z"/><circle class="core" cx="256" cy="272" r="32"/></svg>`;

let hide;
export function toast(text, action) {
  const t = $("#toast");
  t.innerHTML = `<span>${esc(text)}</span>${action ? `<button class="text">${esc(action.label)}</button>` : ""}`;
  t.hidden = false;
  if (action) $("button", t).onclick = () => { t.hidden = true; action.run(); };
  clearTimeout(hide);
  hide = setTimeout(() => { t.hidden = true; }, action ? 8000 : 4000);
}

/** Open a dialog with `html`; resolves with what `done(value)` gets, or null when it is closed. */
export function sheet(html, setup, cls = "") {
  return new Promise((resolve) => {
    const d = document.createElement("dialog");
    let value = null;
    d.className = cls;
    d.innerHTML = html;
    document.body.append(d);
    const done = (v) => { value = v; d.close(); };
    d.onclose = () => { d.remove(); resolve(value); };
    d.onclick = (e) => { if (e.target === d) d.close(); };
    d.addEventListener("click", (e) => { const b = e.target.closest("[data-pick]"); if (b) done(b.dataset.pick); });
    setup?.(d, done);
    d.showModal();
  });
}
/** Ask for a yes, or for a line of text. `gold` marks a step that crosses the Membrane. */
export const ask = ({ title, text = "", value, label = "Name", yes = "OK", gold = false, bad = false }) => sheet(
  `<form method="dialog"${gold ? ' class="membrane"' : ""}>${gold ? '<p class="mono gold">Membrane</p>' : ""}<h2>${esc(title)}</h2>${text ? `<p>${esc(text).replace(/\n/g, "<br>")}</p>` : ""}
  ${value === undefined ? "" : `<label>${esc(label)}<input name="v" value="${esc(value)}" autocomplete="off" spellcheck="false"></label>`}
  <div class="row end"><button type="button" class="btn" data-no>Cancel</button><button class="btn ${bad ? "bad" : gold ? "goldbtn" : "main"}">${esc(yes)}</button></div></form>`,
  (d, done) => {
    $("[data-no]", d).onclick = () => done(null);
    $("form", d).onsubmit = (e) => { e.preventDefault(); done(value === undefined ? true : $("input", d).value.trim()); };
    requestAnimationFrame(() => $("input", d)?.select());
  });
/** A menu beside a button, or from the bottom of the phone. items: [{ label, icon, run, bad }] or null for a line. */
export async function menu(at, items) {
  const phone = document.body.dataset.form === "phone";
  const list = items.filter((i, n) => i || (n && items[n - 1]));
  const picked = await sheet(`<div class="menu">${list.map((i, n) => (i ? `<button data-pick="${n}" class="${i.bad ? "badtext" : ""}">${i.icon ? icon(i.icon) : ""}<span>${esc(i.label)}</span>${i.note ? `<small>${esc(i.note)}</small>` : ""}</button>` : "<hr>")).join("")}</div>`, (d) => {
    if (phone || !at) return;
    const r = at.getBoundingClientRect?.() || at;
    d.style.cssText = `margin:0;left:${Math.max(8, Math.min(r.left, innerWidth - 268))}px;top:0;visibility:hidden`;
    requestAnimationFrame(() => { d.style.top = `${Math.max(8, Math.min((r.bottom ?? r.top) + 4, innerHeight - d.offsetHeight - 8))}px`; d.style.visibility = ""; });
  }, "menubox");
  if (picked !== null) await list[picked].run();
}

export function ago(time) {
  const m = Math.round((Date.now() - time) / 60000);
  if (m < 1) return "just now";
  if (m < 60) return `${m} min ago`;
  if (m < 60 * 24 && new Date(time).getDate() === new Date().getDate()) return `${Math.round(m / 60)} h ago`;
  return dayName(new Date(time));
}
export function dayName(d) {
  const now = new Date(), days = Math.round((new Date(d.getFullYear(), d.getMonth(), d.getDate()) - new Date(now.getFullYear(), now.getMonth(), now.getDate())) / 86400000);
  if (days === 0) return "today";
  if (days === 1) return "tomorrow";
  if (days === -1) return "yesterday";
  if (days > 1 && days < 7) return d.toLocaleDateString(undefined, { weekday: "long" });
  return d.toLocaleDateString(undefined, { day: "numeric", month: "short", ...(d.getFullYear() === now.getFullYear() ? {} : { year: "numeric" }) });
}
export const when = (d) => `${dayName(d)}, ${d.toLocaleTimeString(undefined, { hour: "2-digit", minute: "2-digit", hourCycle: "h23" })}`;
