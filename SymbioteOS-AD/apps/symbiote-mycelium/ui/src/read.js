// Reading view: Markdown to safe HTML, with note links, tags, callouts, embeds and .base views.
import DOMPurify from "dompurify";
import { Marked } from "marked";
import { frontMatter, headingsIn, nameOf } from "./text.js";
import { base } from "./views.js";

export const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
const PICTURE = /\.(png|jpe?g|gif|webp|svg|avif)$/i;
const NAMES = { abstract: "Summary", tldr: "Summary", todo: "To do", faq: "Question" };

const wiki = {
  name: "wiki", level: "inline", start: (s) => s.search(/!?\[\[/),
  tokenizer(src) {
    const m = /^(!?)\[\[([^[\]\n|]*)(?:\\?\|([^[\]\n]*))?\]\]/.exec(src);
    return m ? { type: "wiki", raw: m[0], embed: !!m[1], to: m[2].trim(), alias: m[3] } : undefined;
  },
  renderer: (t) => (t.embed ? `<span data-embed="${esc(t.to)}">${esc(t.to)}</span>` : `<a href="#" data-note="${esc(t.to)}">${esc(t.alias || t.to.replace(/^#/, "").replace(/#/g, " › "))}</a>`),
};
const tag = {
  name: "tag", level: "inline", start: (s) => { const m = /(?:^|[\s(>,;])#[\p{L}\p{N}_/-]/u.exec(s); return m ? m.index + m[0].indexOf("#") : undefined; },
  tokenizer(src) { const m = /^#([\p{L}\p{N}_/-]*[\p{L}_/-][\p{L}\p{N}_/-]*)/u.exec(src); return m ? { type: "tag", raw: m[0], tag: m[1] } : undefined; },
  renderer: (t) => `<a href="#" class="tag" data-tag="${esc(t.tag)}">#${esc(t.tag)}</a>`,
};
const marked1 = {
  name: "highlight", level: "inline", start: (s) => s.indexOf("=="),
  tokenizer(src) { const m = /^==(?=\S)([^=\n]+?)==/.exec(src); return m ? { type: "highlight", raw: m[0], tokens: this.lexer.inlineTokens(m[1]) } : undefined; },
  renderer(t) { return `<mark>${this.parser.parseInline(t.tokens)}</mark>`; },
};
const md = new Marked({ gfm: true, breaks: true }, { extensions: [wiki, tag, marked1] });

const QUIET = /^(type|created|updated|tags|aliases|cssclasses|icon|cover|pinned|remind|repeat)$/i;
/** The properties that say something about the subject of a note, as a small list above it. The app's own are left out. */
export function facts(text) {
  const f = frontMatter(text), all = Object.entries((f && window.SNB.yaml(f.body)) || {}).filter(([k, v]) => !QUIET.test(k) && v !== null && v !== "" && typeof v !== "object" || (Array.isArray(v) && v.length && !QUIET.test(k)));
  const say = (v) => (Array.isArray(v) ? v.map(say).join(", ") : esc(v).replace(/\[\[([^\]|]+)(?:\|([^\]]*))?\]\]/g, (_, to, as) => `<a href="#" class="wiki" data-note="${to}">${as || to}</a>`));
  return all.length ? `<dl class="facts">${all.map(([k, v]) => `<dt>${esc(k)}</dt><dd>${say(v)}</dd>`).join("")}</dl>` : "";
}

/** ctx: { path, text, exists(target), find(target), note(path), picture(target), files(), tick(index) } */
export function render(el, ctx, depth = 0) {
  const f = frontMatter(ctx.text), body = (f ? ctx.text.slice(f.end) : ctx.text).replace(/%%[\s\S]*?%%/g, "").replace(/ \^[\w-]+$/gm, "");
  el.innerHTML = DOMPurify.sanitize(md.parse(body), { FORBID_TAGS: ["style", "form", "iframe", "video", "audio", "object", "embed"], FORBID_ATTR: ["style", "id", "class", "name", "srcset"], ADD_ATTR: ["data-note", "data-embed", "data-tag"] });
  for (const a of el.querySelectorAll("a")) {
    const href = a.getAttribute("href") || "";
    if (a.dataset.tag) a.classList.add("tag");
    else if (a.dataset.note === undefined && !/^(https?|mailto):/i.test(href)) { let to = href; try { to = decodeURIComponent(href); } catch { /* as written */ } a.dataset.note = to; }
    if (a.dataset.note !== undefined) { a.classList.add("wiki"); if (!ctx.exists(a.dataset.note.split("#")[0])) { a.classList.add("missing"); a.title = "Not written yet"; } a.setAttribute("href", "#"); }
  }
  for (const q of el.querySelectorAll("blockquote")) callout(q);
  el.querySelectorAll('li > input[type="checkbox"], li > p > input[type="checkbox"]').forEach((box, i) => {
    box.closest("li").classList.add("task");
    if (!depth) { box.disabled = false; box.onclick = (e) => { e.preventDefault(); ctx.tick(i); }; }
  });
  for (const img of el.querySelectorAll("img")) {
    const src = img.getAttribute("src") || "";
    if (/^[a-z]+:|^\/\//i.test(src)) { const a = document.createElement("a"); a.href = src; a.textContent = img.alt || "Picture on the web"; img.replaceWith(a); continue; } // nothing is fetched
    let to = src; try { to = decodeURI(src); } catch { /* as written */ }
    img.removeAttribute("src");
    ctx.picture(to).then((data) => { if (data) img.src = data; }, () => {});
  }
  for (const s of el.querySelectorAll("[data-embed]")) embed(s, ctx, depth);
}

function callout(q) {
  const p = q.querySelector(":scope > p"), nodes = [...(p?.childNodes || [])], br = nodes.findIndex((n) => n.nodeName === "BR");
  const m = /^\s*\[!([\w-]+)\]([+-]?)[ \t]*(.*)/.exec((br < 0 ? nodes : nodes.slice(0, br)).map((n) => n.textContent).join("").split("\n")[0]);
  if (!m) return;
  const kind = m[1].toLowerCase(), box = document.createElement(m[2] ? "details" : "div"), title = document.createElement(m[2] ? "summary" : "strong");
  box.className = `callout c-${kind}`;
  if (m[2] === "+") box.open = true;
  title.textContent = m[3] || NAMES[kind] || kind[0].toUpperCase() + kind.slice(1);
  let node = p.firstChild; // the first line goes, the rest of the paragraph stays
  while (node && node.nodeName !== "BR") { const next = node.nextSibling; node.remove(); node = next; }
  node?.remove();
  if (!p.textContent.trim() && !p.querySelector("img,[data-embed]")) p.remove();
  box.append(title, ...q.childNodes);
  q.replaceWith(box);
}

async function embed(span, ctx, depth) {
  const [target, ...heads] = span.dataset.embed.split("#"), head = heads.join("#");
  if (PICTURE.test(target)) {
    const src = await ctx.picture(target).catch(() => "");
    if (src) { const img = new Image(); img.src = src; img.alt = target; span.replaceWith(img); }
    return;
  }
  const path = target ? ctx.find(target) : ctx.path;
  if (!path) { span.className = "missing"; return; }
  const text = path === ctx.path ? ctx.text : ctx.note(path);
  if (/\.base$/i.test(path)) return base(span, path, head, ctx);
  if (depth > 2) return;
  const box = document.createElement("div"), title = document.createElement("a"), inner = document.createElement("div");
  box.className = "embed"; title.href = "#"; title.className = "wiki"; title.dataset.note = span.dataset.embed; title.textContent = nameOf(path) + (head ? ` › ${head}` : "");
  render(inner, { ...ctx, path, text: head ? section(text, head) : text }, depth + 1);
  box.append(title, inner);
  (span.parentElement?.nodeName === "P" && span.parentElement.childNodes.length === 1 ? span.parentElement : span).replaceWith(box);
}
export function section(text, head) {
  if (head.startsWith("^")) return text.split(/\n\s*\n/).find((b) => new RegExp(`\\^${head.slice(1).replace(/[^\w-]/g, "")}\\s*$`).test(b)) || "";
  const all = headingsIn(text), want = head.split("#").pop().trim().toLowerCase(), i = all.findIndex((h) => h.text.trim().toLowerCase() === want);
  if (i < 0) return "";
  const next = all.slice(i + 1).find((h) => h.level <= all[i].level);
  return text.slice(all[i].at, next?.at);
}
