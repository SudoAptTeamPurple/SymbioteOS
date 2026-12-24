// The document model of the editor, tied to one open .docx (it draws that file's own styles).
import { Schema } from "prosemirror-model";
import { family, highlights, safeLink } from "../core/docx.js";

/** CSS and classes for a look. Colors go through classes, so the dark page can brighten them. */
export function draw(look) {
  const cls = [], line = [];
  const rest = Object.entries(look).filter(([k, v]) => { if (k === "--c" && v !== "currentcolor") cls.push("ink-c"); if (k === "--bg" && v !== "transparent") cls.push("bg-c"); if (k === "--under" || k === "--strike") { if (v.trim()) line.push(v); return false; } return true; });
  const css = rest.map(([k, v]) => `${k}:${v}`).join(";") + (line.length ? `;text-decoration-line:${line.join(" ")}` : "");
  return { css, cls: cls.join(" ") };
}
const attrs = (look, more = {}) => { const { css, cls } = draw(look); return { ...(css ? { style: css } : {}), ...(cls || more.class ? { class: [more.class, cls].filter(Boolean).join(" ") } : {}), ...Object.fromEntries(Object.entries(more).filter(([k]) => k !== "class")) }; };

export function makeSchema(file) {
  const mine = (dom) => dom.getAttribute("data-d") === file.uid;
  const json = (dom, name) => { try { return JSON.parse(dom.getAttribute(name)) ?? {}; } catch { return {}; } };
  const paragraph = (name) => (dom) => {
    if (mine(dom)) { const a = json(dom, "data-p"); return { ...a, src: null, raw: /<w:sectPr/.test(file.raws[a.raw] ?? "") ? 0 : a.raw }; }
    const out = { align: /^(center|right|justify)$/.test(dom.style.textAlign) ? dom.style.textAlign : null };
    if (dom.hasAttribute("data-list")) { const kind = dom.getAttribute("data-list"); file.pasted ??= {}; out.list = file.pasted[kind] ??= file.newList(kind.startsWith("b")); out.lvl = Math.min(8, +dom.getAttribute("data-lvl") || 0); }
    else if (name) out.style = file.styleFor(name);
    return out;
  };
  const nodes = {
    doc: { content: "block+" },
    paragraph: {
      group: "block", content: "inline*", attrs: { style: { default: null }, list: { default: null }, lvl: { default: 0 }, align: { default: null }, raw: { default: 0 }, anchors: { default: 0 }, src: { default: null } },
      parseDOM: [{ tag: "p", getAttrs: paragraph("") }, ...[1, 2, 3, 4, 5, 6].map((n) => ({ tag: `h${n}`, getAttrs: paragraph(`heading ${Math.min(n, 3)}`) })), { tag: "blockquote > p", priority: 60, getAttrs: paragraph("quote") }, { tag: "pre", preserveWhitespace: "full", getAttrs: paragraph("") }],
      toDOM(node) {
        const { src: _, ...a } = node.attrs, level = a.style ? file.styleLevel(a.style) : 0;
        const list = a.list ? { num: a.list, lvl: a.lvl } : a.list === null ? file.styleList(a.style) : null, lvl = list && file.level(list.num, list.lvl);
        return [level ? `h${Math.min(level, 6)}` : "p", attrs({ ...(lvl?.look ?? {}), ...file.css("p", a.raw), ...(a.align ? { "text-align": a.align } : {}) }, { "data-s": a.style ?? file.normal ?? "", "data-d": file.uid, "data-p": JSON.stringify(a) }), 0];
      },
    },
    kept_block: {
      group: "block", atom: true, selectable: true, attrs: { k: {}, src: { default: null } },
      parseDOM: [{ tag: "div[data-kb]", getAttrs: (dom) => mine(dom) && { k: +dom.getAttribute("data-kb") } }],
      toDOM(node) { const e = file.kept[node.attrs.k]; return ["div", { class: "kept-block", "data-d": file.uid, "data-kb": node.attrs.k, title: "Kept as it is in the file" }, ...(e?.hidden ? [] : [e?.text || "Kept content"])]; },
    },
    table: {
      group: "block", content: "table_row+", tableRole: "table", isolating: true, attrs: { raw: { default: 0 }, src: { default: null } },
      parseDOM: [{ tag: "table", getAttrs: (dom) => (mine(dom) ? { raw: +dom.getAttribute("data-raw") } : {}) }],
      toDOM(node) { return ["table", attrs(file.boxLook(node.attrs.raw, false), { "data-d": file.uid, "data-raw": node.attrs.raw }), ["tbody", 0]]; },
    },
    table_row: { content: "(table_cell | table_header)*", tableRole: "row", attrs: { raw: { default: 0 } }, parseDOM: [{ tag: "tr", getAttrs: (dom) => (mine(dom) ? { raw: +dom.getAttribute("data-raw") } : {}) }], toDOM: (node) => ["tr", { "data-d": file.uid, "data-raw": node.attrs.raw }, 0] },
    text: { group: "inline" },
    line_break: { group: "inline", inline: true, selectable: false, parseDOM: [{ tag: "br" }], toDOM: () => ["br"] },
    kept: {
      group: "inline", inline: true, atom: true, attrs: { k: {}, w: { default: null } },
      parseDOM: [{ tag: "span[data-k]", getAttrs: (dom) => mine(dom) && { k: +dom.getAttribute("data-k"), w: +dom.getAttribute("data-w") || null } }],
      toDOM(node) {
        const e = file.kept[node.attrs.k] ?? { text: "" }, url = e.image && file.imageUrl(e.image);
        const w = node.attrs.w ?? e.w;
        return ["span", { class: `kept${e.gone ? " gone" : ""}${e.sup ? " sup" : ""}${e.page ? " page" : ""}`, "data-d": file.uid, "data-k": node.attrs.k, ...(node.attrs.w ? { "data-w": node.attrs.w } : {}), ...(e.hidden ? { hidden: "" } : {}) }, ...(url ? [["img", { src: url, alt: e.text, draggable: "false", ...(w ? { width: Math.round(w), height: Math.round((w * e.h) / e.w) } : {}) }]] : e.text ? [e.text] : [])];
      },
    },
  };
  const cell = { content: "block+", isolating: true, attrs: { colspan: { default: 1 }, rowspan: { default: 1 }, colwidth: { default: null }, raw: { default: 0 } } };
  const cellAttrs = (dom) => { const n = (k) => Math.max(1, Math.min(60, +dom.getAttribute(k) || 1)), w = dom.getAttribute("data-colwidth"), span = n("colspan"), widths = /^\d+(,\d+)*$/.test(w ?? "") ? w.split(",").map(Number) : null; return { colspan: span, rowspan: n("rowspan"), colwidth: widths?.length === span ? widths : null, raw: mine(dom) ? +dom.getAttribute("data-raw") : 0 }; };
  const cellDom = (node) => { const a = node.attrs; return ["td", attrs(file.boxLook(a.raw, true), { "data-d": file.uid, "data-raw": a.raw, ...(a.colspan > 1 ? { colspan: a.colspan } : {}), ...(a.rowspan > 1 ? { rowspan: a.rowspan } : {}), ...(a.colwidth ? { "data-colwidth": a.colwidth.join(",") } : {}) }), 0]; };
  nodes.table_cell = { ...cell, tableRole: "cell", parseDOM: [{ tag: "td", getAttrs: cellAttrs }, { tag: "th", getAttrs: cellAttrs }], toDOM: cellDom };
  nodes.table_header = { ...cell, tableRole: "header_cell", toDOM: cellDom };

  const marks = {
    link: { attrs: { href: {} }, inclusive: false, parseDOM: [{ tag: "a[href]", getAttrs: (dom) => { const href = safeLink(dom.getAttribute("href")) ?? (mine(dom) ? dom.getAttribute("href") : null); return href ? { href } : false; } }], toDOM: (m) => ["a", { href: m.attrs.href, title: m.attrs.href, "data-d": file.uid }, 0] },
    other: { attrs: { raw: {} }, parseDOM: [{ tag: "span[data-o]", getAttrs: (dom) => mine(dom) && { raw: +dom.getAttribute("data-o") } }], toDOM: (m) => ["span", attrs(file.css("r", m.attrs.raw), { "data-d": file.uid, "data-o": m.attrs.raw }), 0] },
    font: { attrs: { name: {} }, parseDOM: [{ tag: "span[data-font]", getAttrs: (dom) => ({ name: dom.getAttribute("data-font").slice(0, 60) }) }], toDOM: (m) => ["span", { style: `font-family:${family(m.attrs.name)}`, "data-font": m.attrs.name }, 0] },
    size: { attrs: { pt: {} }, parseDOM: [{ tag: "span[data-size]", getAttrs: (dom) => { const pt = +dom.getAttribute("data-size"); return pt >= 1 && pt <= 400 && { pt }; } }], toDOM: (m) => ["span", { style: `font-size:${m.attrs.pt}pt`, "data-size": m.attrs.pt }, 0] },
    color: { attrs: { color: {} }, parseDOM: [{ tag: "span[data-c]", getAttrs: (dom) => /^#[0-9A-F]{6}$/.test(dom.getAttribute("data-c")) && { color: dom.getAttribute("data-c") } }], toDOM: (m) => ["span", { class: "ink-c", style: `--c:${m.attrs.color}`, "data-c": m.attrs.color }, 0] },
    highlight: { attrs: { name: {} }, parseDOM: [{ tag: "span[data-hl]", getAttrs: (dom) => Object.hasOwn(highlights, dom.getAttribute("data-hl")) && { name: dom.getAttribute("data-hl") } }, { tag: "mark", getAttrs: () => ({ name: "yellow" }) }], toDOM: (m) => ["span", { class: "bg-c", style: `--bg:${highlights[m.attrs.name]}`, "data-hl": m.attrs.name }, 0] },
    vert: { attrs: { to: {} }, parseDOM: [{ tag: "sup", attrs: { to: "superscript" } }, { tag: "sub", attrs: { to: "subscript" } }], toDOM: (m) => [m.attrs.to === "subscript" ? "sub" : "sup", 0] },
    underline: { parseDOM: [{ tag: "u" }, { style: "text-decoration=underline" }], toDOM: () => ["u", 0] },
    strike: { parseDOM: [{ tag: "s" }, { tag: "del" }, { tag: "strike" }, { style: "text-decoration=line-through" }], toDOM: () => ["s", 0] },
    em: { parseDOM: [{ tag: "i" }, { tag: "em" }, { style: "font-style=italic" }], toDOM: () => ["em", 0] },
    strong: { parseDOM: [{ tag: "strong" }, { tag: "b", getAttrs: (dom) => dom.style.fontWeight !== "normal" && null }, { style: "font-weight", getAttrs: (v) => /^(bold(er)?|[6-9]\d\d)$/.test(v) && null }], toDOM: () => ["strong", 0] },
  };
  return new Schema({ nodes, marks });
}

/** The document's styles as a style sheet for the page. */
export function styleSheet(file) {
  const rule = (where, look) => {
    const { css, cls } = draw(look);
    return `${where}{${css}${cls.includes("ink-c") ? ";color:var(--c)" : ""}${cls.includes("bg-c") ? ";background-color:var(--bg)" : ""}}` + (cls.includes("ink-c") ? `.dark ${where}{color:oklch(from var(--c) max(l,.74) c h)}` : "") + (cls.includes("bg-c") ? `.dark ${where}{background-color:oklch(from var(--bg) min(l,.4) c h)}` : "");
  };
  const out = [];
  for (const s of file.styles.values()) if (s.type === "paragraph") out.push(rule(`.ProseMirror [data-s="${CSS.escape(s.id)}"]`, file.styleLook(s.id)));
  if (!file.normal) out.push(rule('.ProseMirror [data-s=""]', file.base));
  return out.join("\n");
}
/** Lists in pasted pages become paragraphs with a list mark, as in the file format. */
export function pastedHtml(html) {
  const doc = new DOMParser().parseFromString(html, "text/html");
  doc.querySelectorAll("style,script,meta,link,title,head").forEach((e) => e.remove());
  let run = 0;
  for (const top of [...doc.querySelectorAll("ul,ol")].filter((l) => !l.parentElement.closest("ul,ol"))) {
    run++;
    const out = [];
    const walk = (list, lvl) => {
      for (const li of [...list.children]) {
        if (/^(UL|OL)$/.test(li.tagName)) { walk(li, lvl + 1); continue; }
        const p = doc.createElement("p");
        p.setAttribute("data-list", (list.tagName === "UL" ? "b" : "n") + run);
        p.setAttribute("data-lvl", lvl);
        const inner = [];
        for (const n of [...li.childNodes]) if (/^(UL|OL)$/.test(n.nodeName)) inner.push(n); else if (/^(P|DIV)$/.test(n.nodeName)) p.append(...n.childNodes); else p.append(n);
        out.push(p);
        inner.forEach((l) => walk(l, lvl + 1));
      }
    };
    walk(top, 0);
    top.replaceWith(...out);
  }
  return doc.body.innerHTML;
}
