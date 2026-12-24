// Opens and saves .docx documents.
//
// The editor works on paragraphs, tables and marks. Everything it has no word for is kept as the
// XML it came in (`raws`) and written back: pictures, fields, footnotes, comments, content controls,
// headers, sections. A top-level block that was not touched is written back exactly as it was.
import { Package, escapeXml, kid, kids, order, xmlText } from "./package.js";

const W = "http://schemas.openxmlformats.org/wordprocessingml/2006/main";
const R = "http://schemas.openxmlformats.org/officeDocument/2006/relationships";
const A = "http://schemas.openxmlformats.org/drawingml/2006/main";
const PIC = "http://schemas.openxmlformats.org/drawingml/2006/picture";
const WP = "http://schemas.openxmlformats.org/drawingml/2006/wordprocessingDrawing";
const PPR = "pStyle keepNext keepLines pageBreakBefore framePr widowControl numPr suppressLineNumbers pBdr shd tabs suppressAutoHyphens kinsoku wordWrap overflowPunct topLinePunct autoSpaceDE autoSpaceDN bidi adjustRightInd snapToGrid spacing ind contextualSpacing mirrorIndents suppressOverlap jc textDirection textAlignment textboxTightWrap outlineLvl divId cnfStyle rPr sectPr pPrChange".split(" ");
const RPR = "rStyle rFonts b bCs i iCs caps smallCaps strike dstrike outline shadow emboss imprint noProof snapToGrid vanish webHidden color spacing w kern position sz szCs highlight u effect bdr shd fitText vertAlign rtl cs em lang eastAsianLayout specVanish oMath".split(" ");
const HIGHLIGHT = { yellow: "#FFFF00", green: "#00FF00", cyan: "#00FFFF", magenta: "#FF00FF", blue: "#0000FF", red: "#FF0000", darkBlue: "#000080", darkCyan: "#008080", darkGreen: "#008000", darkMagenta: "#800080", darkRed: "#800000", darkYellow: "#808000", darkGray: "#808080", lightGray: "#C0C0C0", black: "#000000", white: "#FFFFFF" };
const val = (el) => el?.getAttributeNS(W, "val") ?? null;
const at = (el, name) => el?.getAttributeNS(W, name) || null;
const on = (el) => !!el && !/^(0|false|off|none)$/.test(val(el) ?? "1");
const xml = (el) => new XMLSerializer().serializeToString(el);
const hex = (v) => (v && /^[0-9a-f]{6}$/i.test(v) ? `#${v.toUpperCase()}` : null);
const textOf = (el) => [...el.getElementsByTagNameNS(W, "t")].map((t) => t.textContent).join("");
export const safeLink = (href) => (/^(https?|mailto):/i.test(href ?? "") ? href : null);

const part = (name, body, extra = "") => `<w:${name} xmlns:w="${W}"${extra}>${body}</w:${name}>`;
const STYLE = (id, name, size, extra = "", para = "") => `<w:style w:type="paragraph" w:styleId="${id}"><w:name w:val="${name}"/><w:basedOn w:val="Normal"/><w:next w:val="Normal"/><w:uiPriority w:val="9"/><w:qFormat/><w:pPr>${para}</w:pPr><w:rPr>${extra}<w:sz w:val="${size * 2}"/></w:rPr></w:style>`;
const heading = (n, size) => STYLE(`Heading${n}`, `heading ${n}`, size, "<w:b/>", `<w:keepNext/><w:spacing w:before="${n === 1 ? 360 : 240}" w:after="80"/><w:outlineLvl w:val="${n - 1}"/>`);
const BUILTIN = {
  title: STYLE("Title", "Title", 28, "<w:b/>", '<w:spacing w:before="0" w:after="120" w:line="240" w:lineRule="auto"/>'), subtitle: STYLE("Subtitle", "Subtitle", 14, '<w:color w:val="595959"/>', '<w:spacing w:before="0" w:after="240"/>'),
  "heading 1": heading(1, 20), "heading 2": heading(2, 16), "heading 3": heading(3, 13), quote: STYLE("Quote", "Quote", 11, '<w:i/><w:color w:val="404040"/>', '<w:pBdr><w:left w:val="single" w:sz="18" w:space="12" w:color="A6A6A6"/></w:pBdr><w:ind w:left="480"/>'),
};
export const STYLE_NAMES = { normal: "Text", title: "Title", subtitle: "Subtitle", "heading 1": "Heading 1", "heading 2": "Heading 2", "heading 3": "Heading 3", quote: "Quote" };
const BLANK = {
  "[Content_Types].xml": `<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/><Override PartName="/word/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.styles+xml"/></Types>`,
  "_rels/.rels": `<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="${R}/officeDocument" Target="word/document.xml"/></Relationships>`,
  "word/_rels/document.xml.rels": `<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="${R}/styles" Target="styles.xml"/></Relationships>`,
  "word/styles.xml": part("styles", `<w:docDefaults><w:rPrDefault><w:rPr><w:rFonts w:ascii="Arial" w:hAnsi="Arial" w:eastAsia="Arial" w:cs="Arial"/><w:sz w:val="22"/><w:szCs w:val="22"/></w:rPr></w:rPrDefault><w:pPrDefault><w:pPr><w:spacing w:after="120" w:line="276" w:lineRule="auto"/></w:pPr></w:pPrDefault></w:docDefaults><w:style w:type="paragraph" w:default="1" w:styleId="Normal"><w:name w:val="Normal"/><w:qFormat/></w:style><w:style w:type="table" w:default="1" w:styleId="TableNormal"><w:name w:val="Normal Table"/><w:tblPr><w:tblInd w:w="0" w:type="dxa"/><w:tblCellMar><w:top w:w="0" w:type="dxa"/><w:left w:w="108" w:type="dxa"/><w:bottom w:w="0" w:type="dxa"/><w:right w:w="108" w:type="dxa"/></w:tblCellMar></w:tblPr></w:style>${Object.values(BUILTIN).join("")}`),
};
const blankBody = (letter) => part("document", `<w:body><w:p/><w:sectPr><w:pgSz w:w="${letter ? 12240 : 11906}" w:h="${letter ? 15840 : 16838}"/><w:pgMar w:top="1440" w:right="1440" w:bottom="1440" w:left="1440" w:header="708" w:footer="708" w:gutter="0"/></w:sectPr></w:body>`, ` xmlns:r="${R}"`);

export class Docx {
  static async open(bytes) {
    const pkg = await Package.open(bytes);
    const main = pkg.rels("").find((r) => r.type === "officeDocument")?.target;
    const root = main && pkg.has(main) && pkg.peek(main).documentElement;
    if (!root || root.localName !== "document") throw new Error("This file is not a document.");
    if (root.namespaceURI !== W) throw new Error("This document uses the “Strict” file type. Save it as a normal .docx first.");
    return new Docx(pkg, main);
  }
  static blank() {
    const letter = /-(US|CA|MX|PH|CO|CL|VE)$/.test(globalThis.navigator?.language ?? "");
    const parts = new Map(Object.entries({ ...BLANK, "word/document.xml": blankBody(letter) }).map(([k, v]) => [k, new TextEncoder().encode(v)]));
    return new Docx(new Package(parts), "word/document.xml");
  }
  constructor(pkg, main) {
    this.pkg = pkg;
    this.main = main;
    this.uid = Math.random().toString(36).slice(2, 10);
    this.raws = [""]; // number 0: nothing kept
    this.rawIndex = new Map([["", 0]]);
    this.kept = [];
    this.looks = new Map();
    this.added = new Set();
    this.urls = new Map();
    this.rels = new Map(pkg.rels(main).map((r) => [r.id, r]));
    this.notices = [];
    this.readStyles();
    this.readLists();
    const body = kid(pkg.peek(main).documentElement, "body");
    this.sources = []; // the XML of every top-level block, by number
    const content = [];
    this.depth = 0; // open fields that run over more than one paragraph
    for (const el of body.children) {
      if (el.localName === "sectPr") { this.section = el; continue; }
      const node = this.block(el, true);
      if (!node) continue;
      node.attrs = { ...node.attrs, src: this.sources.length };
      this.sources.push({ xml: xml(el), node });
      content.push(node);
    }
    if (!content.length || content.at(-1).type !== "paragraph") content.push({ type: "paragraph" });
    this.json = { type: "doc", content };
    this.page = this.readPage();
    const all = pkg.text(main);
    if (/<w:(ins|del|moveFrom|moveTo) /.test(all)) this.notices.push("It has tracked changes. Changing a paragraph here accepts the text that was added to it.");
    if ([...this.rels.values()].some((r) => /^(header|footer)$/.test(r.type))) this.notices.push("Its header and footer are kept but not shown.");
    if ([...this.rels.values()].some((r) => r.type === "comments") && /commentReference/.test(all)) this.notices.push("Its comments are kept but not shown.");
  }
  raw(text) { let i = this.rawIndex.get(text); if (i === undefined) { i = this.raws.push(text) - 1; this.rawIndex.set(text, i); } return i; }
  keep(entry) { return this.kept.push(entry) - 1; }

  // ---------- styles ----------
  readStyles() {
    let part = [...this.rels.values()].find((r) => r.type === "styles")?.target;
    if (!part || !this.pkg.has(part)) {
      part = "word/styles.xml";
      this.pkg.add(part, new TextEncoder().encode(BLANK["word/styles.xml"]), "application/vnd.openxmlformats-officedocument.wordprocessingml.styles+xml");
      this.pkg.relate(this.main, "styles", part);
    }
    this.stylePart = part;
    this.styles = new Map();
    const root = this.pkg.xml(part).documentElement;
    const theme = [...this.rels.values()].find((r) => r.type === "theme")?.target;
    const fonts = theme && this.pkg.has(theme) ? this.pkg.peek(theme).getElementsByTagNameNS(A, "fontScheme")[0] : null;
    this.themeFonts = { major: kid(kid(fonts, "majorFont"), "latin")?.getAttribute("typeface"), minor: kid(kid(fonts, "minorFont"), "latin")?.getAttribute("typeface") };
    const defaults = kid(root, "docDefaults");
    this.base = { ...this.runLook(kid(kid(defaults, "rPrDefault"), "rPr")), ...this.paraLook(kid(kid(defaults, "pPrDefault"), "pPr")) };
    for (const el of kids(root, "style")) this.addStyle(el);
    this.normal = [...this.styles.values()].find((s) => s.type === "paragraph" && s.default)?.id ?? null;
  }
  addStyle(el) {
    const id = at(el, "styleId"), num = kid(kid(el, "pPr"), "numPr");
    this.styles.set(id, { id, type: at(el, "type"), default: /^(1|true)$/.test(at(el, "default") ?? ""), name: val(kid(el, "name")) ?? id, base: val(kid(el, "basedOn")), next: val(kid(el, "next")), own: { ...this.runLook(kid(el, "rPr")), ...this.paraLook(kid(el, "pPr")) }, list: num ? { num: val(kid(num, "numId")), lvl: +(val(kid(num, "ilvl")) ?? 0) } : null, level: val(kid(kid(el, "pPr"), "outlineLvl")), tbl: kid(el, "tblPr") });
  }
  chain(id) { const out = []; for (let s = this.styles.get(id); s && out.length < 20 && !out.includes(s); s = this.styles.get(s.base)) out.unshift(s); return out; }
  styleLook(id) { return Object.assign({}, this.base, ...this.chain(id ?? this.normal).map((s) => s.own)); }
  styleList(id) { return this.chain(id ?? this.normal).findLast((s) => s.list)?.list ?? null; }
  styleLevel(id) { const l = this.chain(id).findLast((s) => s.level !== null)?.level; return l !== undefined && +l < 9 ? +l + 1 : 0; }
  /** The style number for a built-in name such as "heading 1". Adds the style when the document lacks it. */
  styleFor(name) {
    if (name === "normal") return null;
    const known = [...this.styles.values()].find((s) => s.type === "paragraph" && s.name.toLowerCase() === name);
    if (known) return known.id;
    const doc = this.pkg.xml(this.stylePart);
    const holder = new DOMParser().parseFromString(part("styles", BUILTIN[name]), "application/xml");
    const el = doc.importNode(holder.documentElement.firstElementChild, true);
    let id = at(el, "styleId");
    while (this.styles.has(id)) id += "1";
    el.setAttributeNS(W, "w:styleId", id);
    if (this.normal) for (const n of ["basedOn", "next"]) kid(el, n).setAttributeNS(W, "w:val", this.normal); else for (const n of ["basedOn", "next"]) kid(el, n).remove();
    doc.documentElement.append(el);
    this.addStyle(el);
    return id;
  }
  font(el) { const t = at(el, "asciiTheme") ?? at(el, "hAnsiTheme"); return (t && this.themeFonts[t.startsWith("major") ? "major" : "minor"]) || at(el, "ascii") || at(el, "hAnsi"); }
  runLook(el) {
    const o = {};
    for (const c of kids(el)) switch (c.localName) {
      case "b": o["font-weight"] = on(c) ? "700" : "400"; break;
      case "i": o["font-style"] = on(c) ? "italic" : "normal"; break;
      case "u": o["--under"] = on(c) ? "underline" : " "; break;
      case "strike": case "dstrike": o["--strike"] = on(c) ? "line-through" : " "; break;
      case "caps": o["text-transform"] = on(c) ? "uppercase" : "none"; break;
      case "smallCaps": o["font-variant-caps"] = on(c) ? "small-caps" : "normal"; break;
      case "color": o["--c"] = hex(val(c)) ?? "currentcolor"; break;
      case "sz": o["font-size"] = `${val(c) / 2}pt`; break;
      case "rFonts": { const f = this.font(c); if (f) o["font-family"] = family(f); break; }
      case "spacing": if (at(c, "val")) o["letter-spacing"] = `${at(c, "val") / 20}pt`; break;
      case "shd": { const f = hex(at(c, "fill")); if (f) o["--bg"] = f; break; }
      case "highlight": o["--bg"] = HIGHLIGHT[val(c)] ?? "transparent"; break;
      case "vanish": if (on(c)) o.opacity = ".45"; break;
      case "vertAlign": o["vertical-align"] = { superscript: "super", subscript: "sub" }[val(c)] ?? "baseline"; break;
    }
    return o;
  }
  paraLook(el) {
    const o = {};
    for (const c of kids(el)) switch (c.localName) {
      case "jc": o["text-align"] = { center: "center", right: "right", end: "right", both: "justify", distribute: "justify" }[val(c)] ?? "left"; break;
      case "spacing": {
        const n = (k) => (at(c, k) === null ? null : at(c, k) / 20);
        if (n("before") !== null && !on2(at(c, "beforeAutospacing"))) o["margin-top"] = `${n("before")}pt`;
        if (n("after") !== null && !on2(at(c, "afterAutospacing"))) o["margin-bottom"] = `${n("after")}pt`;
        if (at(c, "line")) o["line-height"] = /^(exact|atLeast)$/.test(at(c, "lineRule") ?? "") ? `max(${n("line")}pt, 1em)` : String(+((at(c, "line") / 240) * 1.17).toFixed(3));
        break;
      }
      case "ind": {
        const n = (...k) => { for (const x of k) if (at(c, x) !== null) return at(c, x) / 20; return null; };
        const left = n("left", "start"), right = n("right", "end"), hang = n("hanging"), lead = n("firstLine");
        if (left !== null) o["padding-left"] = `${Math.max(0, left)}pt`;
        if (right !== null) o["padding-right"] = `${Math.max(0, right)}pt`;
        if (hang !== null) o["text-indent"] = `${-hang}pt`; else if (lead !== null) o["text-indent"] = `${lead}pt`;
        break;
      }
      case "shd": { const f = hex(at(c, "fill")); if (f) o["--bg"] = f; break; }
      case "pBdr": for (const e of kids(c)) if (/^(top|left|bottom|right)$/.test(e.localName) && !/^(none|nil)$/.test(val(e) ?? "")) o[`border-${e.localName}`] = `${Math.max(1, at(e, "sz") / 8)}pt solid ${hex(at(e, "color")) ?? "currentcolor"}`; break;
    }
    return o;
  }
  /** What kept formatting looks like, as CSS. kind is "p" or "r". */
  css(kind, i) {
    if (!i) return {};
    const key = kind + i;
    if (!this.looks.has(key)) {
      const el = new DOMParser().parseFromString(this.raws[i], "application/xml").documentElement;
      const named = kind === "r" && val(kid(el, "rStyle"));
      this.looks.set(key, { ...(named ? Object.assign({}, ...this.chain(named).map((s) => s.own)) : {}), ...(kind === "p" ? this.paraLook(el) : this.runLook(el)) });
    }
    return this.looks.get(key);
  }

  // ---------- lists ----------
  readLists() {
    this.listPart = [...this.rels.values()].find((r) => r.type === "numbering")?.target ?? null;
    this.nums = new Map();
    this.abstracts = new Map();
    if (!this.listPart || !this.pkg.has(this.listPart)) { this.listPart = null; return; }
    const root = this.pkg.xml(this.listPart).documentElement;
    const levels = (el) => new Map(kids(el, "lvl").map((l) => [+at(l, "ilvl"), { format: val(kid(l, "numFmt")) ?? "decimal", text: val(kid(l, "lvlText")) ?? "", start: +(val(kid(l, "start")) ?? 1), look: { ...this.paraLook(kid(l, "pPr")) }, mark: kid(kid(l, "rPr"), "rFonts") ? this.font(kid(kid(l, "rPr"), "rFonts")) : null }]));
    for (const el of kids(root, "abstractNum")) this.abstracts.set(at(el, "abstractNumId"), { levels: levels(el), link: val(kid(el, "numStyleLink")), named: val(kid(el, "styleLink")) });
    for (const el of kids(root, "num")) {
      const over = new Map(kids(el, "lvlOverride").map((o) => [+at(o, "ilvl"), { start: val(kid(o, "startOverride")), level: kid(o, "lvl") ? levels(o).values().next().value : null }]));
      let abstract = val(kid(el, "abstractNumId"));
      const link = this.abstracts.get(abstract)?.link;
      if (link) abstract = [...this.abstracts].find(([, a]) => a.named === link)?.[0] ?? abstract;
      this.nums.set(at(el, "numId"), { abstract, over });
    }
  }
  level(num, lvl) { const n = this.nums.get(num); if (!n) return null; const own = n.over.get(lvl)?.level; return own ?? this.abstracts.get(n.abstract)?.levels.get(lvl) ?? null; }
  isBullet(num) { return this.level(num, 0)?.format === "bullet"; }
  /** Add a new list to the document. @returns its number */
  newList(bullet) {
    if (!this.listPart) {
      this.listPart = "word/numbering.xml";
      this.pkg.add(this.listPart, new TextEncoder().encode(part("numbering", "")), "application/vnd.openxmlformats-officedocument.wordprocessingml.numbering+xml");
      this.pkg.relate(this.main, "numbering", this.listPart);
      this.rels = new Map(this.pkg.rels(this.main).map((r) => [r.id, r]));
    }
    const doc = this.pkg.xml(this.listPart), root = doc.documentElement;
    const free = (map) => String(Math.max(0, ...[...map.keys()].map(Number)) + 1);
    const kind = bullet ? "bullets" : "numbers";
    const make = (text) => doc.importNode(new DOMParser().parseFromString(text, "application/xml").documentElement, true);
    this.ours ??= {};
    let abstract = this.ours[kind];
    if (!abstract) {
      abstract = this.ours[kind] = free(this.abstracts);
      const marks = ["•", "◦", "▪"], formats = ["decimal", "lowerLetter", "lowerRoman"];
      const el = make(part("abstractNum", `<w:multiLevelType w:val="hybridMultilevel"/>${Array.from({ length: 9 }, (_, i) => `<w:lvl w:ilvl="${i}"><w:start w:val="1"/><w:numFmt w:val="${bullet ? "bullet" : formats[i % 3]}"/><w:lvlText w:val="${bullet ? marks[i % 3] : `%${i + 1}.`}"/><w:lvlJc w:val="left"/><w:pPr><w:ind w:left="${720 * (i + 1)}" w:hanging="360"/></w:pPr></w:lvl>`).join("")}`, ` w:abstractNumId="${abstract}"`));
      const last = kids(root, "abstractNum").at(-1);
      if (last) last.after(el); else root.prepend(el);
    }
    const id = free(this.nums);
    root.append(make(part("num", `<w:abstractNumId w:val="${abstract}"/>${Array.from({ length: 9 }, (_, i) => `<w:lvlOverride w:ilvl="${i}"><w:startOverride w:val="1"/></w:lvlOverride>`).join("")}`, ` w:numId="${id}"`)));
    const cleanup = kid(root, "numIdMacAtCleanup");
    if (cleanup) root.append(cleanup);
    this.readLists();
    return id;
  }
  /** Walks through a document in order and hands out list marks. */
  counter() {
    const counts = new Map(), started = new Set();
    return (num, lvl) => {
      const level = this.level(num, lvl), n = this.nums.get(num);
      if (!level || level.format === "none") return level ? { text: "", level } : null;
      let c = counts.get(n.abstract);
      if (!c) counts.set(n.abstract, c = []);
      if (!started.has(num)) { started.add(num); for (const [l, o] of n.over) if (o.start !== null) c[l] = o.start - 1; }
      c[lvl] = (c[lvl] ?? level.start - 1) + 1;
      for (const l of c.keys()) if (l > lvl) c[l] = undefined;
      if (level.format === "bullet") return { text: bullet(level.text, level.mark), level };
      return { text: level.text.replace(/%(\d)/g, (_, d) => { const l = this.level(num, d - 1); return l ? numeral(c[d - 1] ?? l.start, l.format) : ""; }), level };
    };
  }

  // ---------- reading ----------
  block(el, top = false) {
    if (el.localName === "p") {
      const open = this.depth;
      for (const f of el.getElementsByTagNameNS(W, "fldChar")) this.depth += { begin: 1, end: -1 }[at(f, "fldCharType")] ?? 0;
      this.depth = Math.max(0, this.depth);
      if (open || this.depth) return this.keptBlock(el, textOf(el));
      return this.paragraph(el);
    }
    if (el.localName === "tbl") return this.table(el) ?? this.keptBlock(el, textOf(el));
    if (/^(bookmarkStart|bookmarkEnd|proofErr|permStart|permEnd|commentRange\w+|moveFrom\w+|moveTo\w+)$/.test(el.localName)) return top ? { type: "kept_block", attrs: { k: this.keep({ xml: xml(el), hidden: true }) } } : null;
    return this.keptBlock(el, [...el.getElementsByTagNameNS(W, "p")].map(textOf).filter(Boolean).join("\n") || textOf(el));
  }
  keptBlock(el, text) { return { type: "kept_block", attrs: { k: this.keep({ xml: xml(el), text }) } }; }
  paragraph(el) {
    const ppr = kid(el, "pPr"), attrs = {}, anchors = [], content = [];
    if (ppr) {
      const num = kid(ppr, "numPr"), rest = ppr.cloneNode(true);
      attrs.style = val(kid(ppr, "pStyle"));
      if (num && kid(num, "numId")) attrs.list = val(kid(num, "numId"));
      if (num) attrs.lvl = +(val(kid(num, "ilvl")) ?? 0);
      const align = val(kid(ppr, "jc"));
      if (align) attrs.align = { center: "center", right: "right", end: "right", both: "justify" }[align] ?? (/^(left|start)$/.test(align) ? "left" : null);
      for (const n of ["pStyle", "numPr", "pPrChange", ...(attrs.align ? ["jc"] : [])]) kid(rest, n)?.remove();
      if (rest.childElementCount) attrs.raw = this.raw(xml(rest));
    }
    this.inline(el, content, anchors, null);
    if (anchors.length) attrs.anchors = this.raw(anchors.join(""));
    return { type: "paragraph", attrs, ...(content.length ? { content } : {}) };
  }
  inline(parent, out, anchors, link) {
    let field = null;
    const push = (node) => { if (node.type === "text" && !node.text) return; out.push(node); };
    const keep = (els, text, more = {}) => push({ type: "kept", attrs: { k: this.keep({ xml: els.map((e) => (typeof e === "string" ? e : xml(e))).join(""), text, ...more }) }, ...(link ? { marks: [link] } : {}) });
    for (const el of parent.children) {
      if (field) { // a field such as a page number: keep it whole, show its last result
        field.els.push(el);
        for (const x of [el, ...el.getElementsByTagName("*")]) {
          if (x.localName === "fldChar") { const t = at(x, "fldCharType"); field.depth += t === "begin" ? 1 : t === "end" ? -1 : 0; if (t === "separate" && field.depth === 1) field.result = true; }
          else if (x.localName === "t" && field.result) field.text += x.textContent;
        }
        if (field.depth <= 0) { keep(field.els, field.text || "Field"); field = null; }
        continue;
      }
      switch (el.localName) {
        case "pPr": case "proofErr": case "lastRenderedPageBreak": break;
        case "r": {
          const begin = [...el.children].find((c) => c.localName === "fldChar" && at(c, "fldCharType") === "begin");
          if (begin) { field = { els: [el], depth: [...el.children].reduce((n, c) => n + (c.localName === "fldChar" ? { begin: 1, end: -1 }[at(c, "fldCharType")] ?? 0 : 0), 0), text: "", result: false }; if (field.depth <= 0) { keep(field.els, "Field"); field = null; } break; }
          this.run(el, push, link);
          break;
        }
        case "hyperlink": {
          const rel = this.rels.get(el.getAttributeNS(R, "id"));
          const href = rel ? rel.target : at(el, "anchor") ? `#${at(el, "anchor")}` : null;
          if (!href || el.getElementsByTagNameNS(W, "fldChar").length) keep([el], textOf(el)); else this.inline(el, out, anchors, { type: "link", attrs: { href } });
          break;
        }
        case "ins": case "moveTo": case "smartTag": this.inline(el, out, anchors, link); break;
        case "del": case "moveFrom": keep([el], [...el.getElementsByTagNameNS(W, "delText")].map((t) => t.textContent).join(""), { gone: true }); break;
        case "bookmarkStart": case "bookmarkEnd": case "commentRangeStart": case "commentRangeEnd": case "permStart": case "permEnd":
        case "moveFromRangeStart": case "moveFromRangeEnd": case "moveToRangeStart": case "moveToRangeEnd": anchors.push(xml(el)); break;
        default: keep([el], textOf(el) || [...el.getElementsByTagName("*")].filter((x) => x.localName === "t").map((t) => t.textContent).join("") || "Object");
      }
    }
    if (field) keep(field.els, field.text || "Field");
  }
  run(el, push, link) {
    const rpr = kid(el, "rPr"), marks = this.marks(rpr);
    if (link) marks.push(link);
    const text = (t) => push({ type: "text", text: t, ...(marks.length ? { marks } : {}) });
    const shell = (inner) => { const r = el.cloneNode(false); if (rpr) r.append(rpr.cloneNode(true)); r.append(inner.cloneNode(true)); return r; };
    const keep = (c, entry) => push({ type: "kept", attrs: { k: this.keep({ xml: xml(shell(c)), ...entry }) }, ...(link ? { marks: [link] } : {}) });
    for (const c of el.children) switch (c.localName) {
      case "rPr": case "lastRenderedPageBreak": break;
      case "t": text(c.textContent.replace(/[\r\n]+/g, " ")); break;
      case "tab": text("\t"); break;
      case "noBreakHyphen": text("\u2011"); break;
      case "softHyphen": text("\u00ad"); break;
      case "cr": push({ type: "line_break", ...(marks.length ? { marks } : {}) }); break;
      case "br": if (!at(c, "type") || at(c, "type") === "textWrapping") push({ type: "line_break", ...(marks.length ? { marks } : {}) }); else keep(c, { text: at(c, "type") === "page" ? "Page break" : "Column break", page: true }); break;
      case "drawing": case "pict": case "object": case "AlternateContent": keep(c, this.picture(c)); break;
      case "footnoteReference": case "endnoteReference": keep(c, { text: "*", sup: true }); break;
      case "commentReference": case "annotationRef": keep(c, { text: "", hidden: true }); break;
      case "footnoteRef": case "endnoteRef": case "separator": case "continuationSeparator": keep(c, { text: "" }); break;
      case "sym": keep(c, { text: bullet(String.fromCharCode(parseInt(at(c, "char") ?? "20", 16)), at(c, "font")) }); break;
      default: keep(c, { text: textOf(c) || "Field" });
    }
  }
  picture(el) {
    const blip = el.getElementsByTagNameNS(A, "blip")[0], rel = this.rels.get(blip?.getAttributeNS(R, "embed"));
    const size = el.getElementsByTagNameNS(WP, "extent")[0];
    const box = [...el.getElementsByTagNameNS(W, "txbxContent")][0];
    if (rel && !box && this.pkg.has(rel.target)) return { text: el.getElementsByTagNameNS(WP, "docPr")[0]?.getAttribute("descr") || "Picture", image: rel.target, w: size ? size.getAttribute("cx") / 9525 : 0, h: size ? size.getAttribute("cy") / 9525 : 0 };
    return { text: box ? `Text box: ${textOf(box)}` : el.getElementsByTagName("*").length && /chart/.test(xml(el)) ? "Chart" : "Drawing" };
  }
  marks(rpr) {
    if (!rpr) return [];
    const marks = [], rest = rpr.cloneNode(true);
    const take = (name, mark, also) => { marks.push(mark); kid(rest, name)?.remove(); if (also) kid(rest, also)?.remove(); };
    for (const c of kids(rpr)) switch (c.localName) {
      case "b": if (on(c)) take("b", { type: "strong" }, "bCs"); break;
      case "i": if (on(c)) take("i", { type: "em" }, "iCs"); break;
      case "u": if (val(c) === "single") take("u", { type: "underline" }); break;
      case "strike": if (on(c)) take("strike", { type: "strike" }); break;
      case "color": { const h = hex(val(c)); if (h && !at(c, "themeColor")) take("color", { type: "color", attrs: { color: h } }); break; }
      case "highlight": if (HIGHLIGHT[val(c)]) take("highlight", { type: "highlight", attrs: { name: val(c) } }); break;
      case "sz": if (+val(c) > 0) take("sz", { type: "size", attrs: { pt: val(c) / 2 } }, "szCs"); break;
      case "vertAlign": if (/^(super|sub)script$/.test(val(c) ?? "")) take("vertAlign", { type: "vert", attrs: { to: val(c) } }); break;
      case "rFonts": if (at(c, "ascii") && !at(c, "asciiTheme") && (at(c, "hAnsi") ?? at(c, "ascii")) === at(c, "ascii")) take("rFonts", { type: "font", attrs: { name: at(c, "ascii") } }); break;
      case "rPrChange": kid(rest, "rPrChange")?.remove(); break;
    }
    if (rest.childElementCount) marks.push({ type: "other", attrs: { raw: this.raw(xml(rest)) } });
    return marks;
  }
  table(el) {
    const grid = kids(kid(el, "tblGrid"), "gridCol").map((c) => +(at(c, "w") || 0));
    const rows = [], open = [];
    for (const tr of el.children) {
      if (tr.localName === "tblPr" || tr.localName === "tblGrid") continue;
      if (tr.localName !== "tr") { if (/^(bookmark|proofErr|perm)/.test(tr.localName)) continue; return null; }
      const pr = kid(tr, "trPr"), cells = [];
      let c = +(val(kid(pr, "gridBefore")) ?? 0);
      if (c || kid(pr, "gridAfter")) return null; // uneven rows are kept whole
      for (const tc of tr.children) {
        if (/^(trPr|tblPrEx|bookmark\w+|proofErr)$/.test(tc.localName)) continue;
        if (tc.localName !== "tc") return null;
        const tcPr = kid(tc, "tcPr"), span = +(val(kid(tcPr, "gridSpan")) ?? 1), merge = kid(tcPr, "vMerge");
        if (merge && val(merge) !== "restart" && open[c]) { if (open[c].attrs.colspan !== span) return null; open[c].attrs.rowspan++; c += span; continue; }
        const rest = tcPr?.cloneNode(true);
        for (const n of ["tcW", "gridSpan", "vMerge", "hMerge", "tcPrChange"]) kid(rest, n)?.remove();
        const content = [...tc.children].filter((x) => x.localName !== "tcPr").map((x) => this.block(x)).filter(Boolean);
        if (content.at(-1)?.type !== "paragraph") content.push({ type: "paragraph" });
        const widths = grid.slice(c, c + span);
        const cell = { type: "table_cell", attrs: { colspan: span, rowspan: 1, colwidth: widths.length === span && widths.every((w) => w > 0) ? widths.map((w) => Math.max(20, Math.round(w / 15))) : null, raw: rest?.childElementCount ? this.raw(xml(rest)) : 0 }, content };
        for (let k = c; k < c + span; k++) open[k] = merge ? cell : null;
        cells.push(cell);
        c += span;
      }
      const rest = pr?.cloneNode(true);
      kid(rest, "trPrChange")?.remove();
      if (!cells.length) return null;
      rows.push({ type: "table_row", attrs: { raw: rest?.childElementCount ? this.raw(xml(rest)) : 0 }, content: cells, width: c });
    }
    if (!rows.length || rows.some((r) => r.width !== rows[0].width)) return null;
    rows.forEach((r) => delete r.width);
    const pr = kid(el, "tblPr");
    return { type: "table", attrs: { raw: pr ? this.raw(xml(pr)) : 0 }, content: rows };
  }
  /** Lines and color of a kept table or cell. */
  boxLook(i, cell) {
    const key = `b${i}${cell}`;
    if (this.looks.has(key)) return this.looks.get(key);
    const o = {};
    const el = i ? new DOMParser().parseFromString(this.raws[i], "application/xml").documentElement : null;
    const edges = (b) => { for (const e of kids(b)) { const name = { start: "left", end: "right" }[e.localName] ?? e.localName; const line = /^(nil|none)$/.test(val(e) ?? "") ? "0 none" : `${Math.max(1, (at(e, "sz") || 4) / 8)}px solid ${hex(at(e, "color")) ?? "currentcolor"}`; if (cell && /^(top|left|bottom|right)$/.test(name)) o[`border-${name}`] = line; else if (!cell && /^inside|^(top|left)$/.test(name)) o[name === "insideH" ? "--h" : name === "insideV" ? "--v" : `--${name}`] = line; } };
    if (!cell) {
      const style = val(kid(el, "tblStyle"));
      for (const s of this.chain(style)) edges(kid(s.tbl, "tblBorders"));
      if (val(kid(el, "jc")) === "center") o.margin = "0 auto";
    } else {
      const f = hex(at(kid(el, "shd"), "fill"));
      if (f) o["--bg"] = f;
      if (val(kid(el, "vAlign"))) o["vertical-align"] = { center: "middle", bottom: "bottom" }[val(kid(el, "vAlign"))] ?? "top";
    }
    edges(kid(el, cell ? "tcBorders" : "tblBorders"));
    this.looks.set(key, o);
    return o;
  }
  readPage() {
    const size = kid(this.section, "pgSz"), m = kid(this.section, "pgMar");
    const mm = (el, name, other) => Math.abs(Number(at(el, name) ?? other)) / 56.6929;
    return { w: mm(size, "w", 11906), h: mm(size, "h", 16838), top: mm(m, "top", 1440), right: mm(m, "right", 1440), bottom: mm(m, "bottom", 1440), left: mm(m, "left", 1440) };
  }
  /** Bytes of a picture that a browser can show, with its type, or null. */
  image(name) {
    const type = { png: "image/png", jpg: "image/jpeg", jpeg: "image/jpeg", gif: "image/gif", webp: "image/webp", bmp: "image/bmp", svg: "image/svg+xml" }[name.split(".").pop().toLowerCase()];
    return type && this.pkg.has(name) ? { type, bytes: this.pkg.parts.get(name) } : null;
  }
  imageUrl(name) {
    if (!this.urls.has(name)) { const i = this.image(name); this.urls.set(name, i ? URL.createObjectURL(new Blob([i.bytes], { type: i.type })) : null); }
    return this.urls.get(name);
  }
  /** Put a picture in the document. @returns the kept entry's number */
  addPicture(bytes, ext, w, h, name) {
    const file = this.pkg.free("word/media/image", `.${ext}`);
    this.pkg.add(file, bytes, { png: "image/png", jpeg: "image/jpeg", gif: "image/gif" }[ext]);
    this.added.add(file);
    const id = this.pkg.relate(this.main, "image", file), n = 1000 + this.kept.length;
    this.rels.set(id, { id, type: "image", target: file });
    const cx = Math.round(w * 9525), cy = Math.round(h * 9525), label = escapeXml(name);
    return this.keep({ image: file, text: name, w, h, xml: `<w:r xmlns:w="${W}"><w:drawing><wp:inline xmlns:wp="${WP}" distT="0" distB="0" distL="0" distR="0"><wp:extent cx="${cx}" cy="${cy}"/><wp:docPr id="${n}" name="Picture ${n}" descr="${label}"/><wp:cNvGraphicFramePr><a:graphicFrameLocks xmlns:a="${A}" noChangeAspect="1"/></wp:cNvGraphicFramePr><a:graphic xmlns:a="${A}"><a:graphicData uri="${PIC}"><pic:pic xmlns:pic="${PIC}"><pic:nvPicPr><pic:cNvPr id="${n}" name="${label}"/><pic:cNvPicPr/></pic:nvPicPr><pic:blipFill><a:blip xmlns:r="${R}" r:embed="${id}"/><a:stretch><a:fillRect/></a:stretch></pic:blipFill><pic:spPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="${cx}" cy="${cy}"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom></pic:spPr></pic:pic></a:graphicData></a:graphic></wp:inline></w:drawing></w:r>` });
  }
  addPageBreak() { return this.keep({ text: "Page break", page: true, xml: `<w:r xmlns:w="${W}"><w:br w:type="page"/></w:r>` }); }

  // ---------- writing ----------
  /** @param doc the document as an editor node @param same (node, number) => whether a top-level block is as it was */
  async save(doc, same) {
    const pkg = this.pkg.copy(), used = new Set();
    const links = new Map();
    const ctx = { pkg, link: (href) => { if (!links.has(href)) links.set(href, pkg.relate(this.main, "hyperlink", href, true)); return links.get(href); }, sections: new Map(), anchors: new Set() };
    // A split paragraph leaves two with the same kept formatting; a section may end only once, at the last.
    doc.forEach((node, _, i) => { if (node.type.name === "paragraph" && node.attrs.src !== null && /sectPr/.test(this.raws[node.attrs.raw] ?? "")) ctx.sections.set(node.attrs.src, i); });
    let out = "";
    doc.forEach((node, _, i) => {
      const { src } = node.attrs;
      if (src !== null && !used.has(src) && same(node, src)) { used.add(src); if (node.type.name === "paragraph") ctx.anchors.add(node.attrs.anchors); out += this.sources[src].xml; return; }
      out += this.writeBlock(node, ctx, src === null || ctx.sections.get(src) === i);
    });
    const root = pkg.xml(this.main).documentElement;
    if (root.getAttribute("xmlns:w") === W) out = out.replace(/<[^>]+>/g, (tag) => tag.replace(` xmlns:w="${W}"`, "")); // said once, at the top
    const body = kid(root, "body"), section = kid(body, "sectPr");
    body.textContent = "";
    if (section) body.append(section);
    // The page is put together as text, so that large documents do not go through the parser twice.
    const text = xmlText(root.ownerDocument), mark = /<w:body(\s[^>]*)?\/>|<w:body(\s[^>]*)?>/.exec(text);
    if (!mark) throw new Error("This document uses unusual names inside and can't be saved here.");
    const start = mark.index + mark[0].length;
    const final = mark[0].endsWith("/>") ? `${text.slice(0, mark.index)}<w:body>${out}</w:body>${text.slice(start)}` : text.slice(0, start) + out + text.slice(start);
    if (new DOMParser().parseFromString(final, "application/xml").getElementsByTagName("parsererror").length) throw new Error("The document could not be put together. Nothing was saved.");
    pkg.set(this.main, final);
    for (const file of this.added) { const id = [...this.rels.values()].find((r) => r.target === file)?.id; if (!final.includes(`"${id}"`)) { pkg.unrelate(this.main, id); pkg.remove(file); } }
    return pkg.save();
  }
  writeBlock(node, ctx, last = true) {
    if (node.type.name === "kept_block") return this.kept[node.attrs.k]?.xml ?? "";
    if (node.type.name === "table") return this.writeTable(node, ctx);
    const { style, list, lvl, align, raw, anchors } = node.attrs;
    let first = "", end = "";
    if (raw) {
      const kept = [...new DOMParser().parseFromString(this.raws[raw], "application/xml").documentElement.children];
      for (const c of kept) if (!(c.localName === "sectPr" && !last)) end += PPR.indexOf(c.localName) >= 0 && PPR.indexOf(c.localName) < PPR.indexOf("numPr") ? ((first += xml(c)), "") : c.localName === "jc" && align ? "" : xml(c);
    }
    let ppr = (style ? `<w:pStyle w:val="${escapeXml(style)}"/>` : "") + first + (list !== null ? `<w:numPr><w:ilvl w:val="${lvl}"/><w:numId w:val="${escapeXml(list)}"/></w:numPr>` : "") + end;
    if (align) { // goes before what the format wants behind it
      const el = new DOMParser().parseFromString(part("pPr", `${ppr}<w:jc w:val="${align === "justify" ? "both" : align}"/>`), "application/xml").documentElement;
      order(el, PPR);
      ppr = [...el.children].map(xml).join("");
    }
    let out = "";
    if (anchors && !ctx.anchors.has(anchors)) { ctx.anchors.add(anchors); out += this.raws[anchors]; }
    let link = null, inner = "";
    const flush = () => { if (inner) out += link ? (link.startsWith("#") ? `<w:hyperlink w:anchor="${escapeXml(link.slice(1))}">${inner}</w:hyperlink>` : `<w:hyperlink xmlns:r="${R}" r:id="${ctx.link(link)}">${inner}</w:hyperlink>`) : inner; inner = ""; };
    node.forEach((child) => {
      const href = child.marks.find((m) => m.type.name === "link")?.attrs.href ?? null;
      if (href !== link) { flush(); link = href; }
      if (child.type.name === "kept") inner += this.writeKept(child);
      else inner += `<w:r>${this.writeMarks(child.marks)}${child.type.name === "line_break" ? "<w:br/>" : child.text.split(/(\t|\u2011|\u00ad)/).filter(Boolean).map((t) => (t === "\t" ? "<w:tab/>" : t === "\u2011" ? "<w:noBreakHyphen/>" : t === "\u00ad" ? "<w:softHyphen/>" : `<w:t xml:space="preserve">${escapeXml(t)}</w:t>`)).join("")}</w:r>`;
    });
    flush();
    return `<w:p>${ppr ? `<w:pPr>${ppr}</w:pPr>` : ""}${out}</w:p>`;
  }
  writeKept(node) {
    const e = this.kept[node.attrs.k];
    if (!e) return "";
    if (!e.image || !node.attrs.w || Math.abs(node.attrs.w - e.w) < 1) return e.xml;
    const k = node.attrs.w / e.w;
    return e.xml.replace(/(<(?:wp:extent|a:ext)\b[^>]*?\bcx=")(\d+)("[^>]*?\bcy=")(\d+)/g, (_, a, x, b, y) => a + Math.round(x * k) + b + Math.round(y * k));
  }
  writeMarks(marks) {
    let own = "", raw = 0;
    const set = new Set();
    for (const m of marks) switch (m.type.name) {
      case "strong": own += "<w:b/><w:bCs/>"; set.add("b").add("bCs"); break;
      case "em": own += "<w:i/><w:iCs/>"; set.add("i").add("iCs"); break;
      case "underline": own += '<w:u w:val="single"/>'; set.add("u"); break;
      case "strike": own += "<w:strike/>"; set.add("strike").add("dstrike"); break;
      case "color": own += `<w:color w:val="${m.attrs.color.slice(1)}"/>`; set.add("color"); break;
      case "highlight": own += `<w:highlight w:val="${m.attrs.name}"/>`; set.add("highlight"); break;
      case "size": own += `<w:sz w:val="${Math.round(m.attrs.pt * 2)}"/><w:szCs w:val="${Math.round(m.attrs.pt * 2)}"/>`; set.add("sz").add("szCs"); break;
      case "font": { const f = escapeXml(m.attrs.name); own += `<w:rFonts w:ascii="${f}" w:hAnsi="${f}" w:cs="${f}"/>`; set.add("rFonts"); break; }
      case "vert": own += `<w:vertAlign w:val="${m.attrs.to}"/>`; set.add("vertAlign"); break;
      case "other": raw = m.attrs.raw; break;
    }
    if (!own && !raw) return "";
    this.runs ??= new Map();
    const key = `${raw}|${own}`;
    if (!this.runs.has(key)) {
      const el = new DOMParser().parseFromString(part("rPr", own), "application/xml").documentElement;
      if (raw) for (const c of [...new DOMParser().parseFromString(this.raws[raw], "application/xml").documentElement.children]) if (!set.has(c.localName)) el.append(el.ownerDocument.importNode(c, true));
      order(el, RPR);
      this.runs.set(key, xml(el));
    }
    return this.runs.get(key);
  }
  writeTable(node, ctx) {
    const grid = [], open = []; // open[c]: rows still covered by a cell above
    node.firstChild.forEach((cell) => { for (let k = 0; k < cell.attrs.colspan; k++) grid.push(0); });
    node.forEach((row) => { let c = 0; const cover = []; row.forEach((cell) => { while (open[c]?.left > 0) cover.push(c++); for (let k = 0; k < cell.attrs.colspan; k++) { grid[c + k] ||= (cell.attrs.colwidth?.[k] || 0) * 15; } if (cell.attrs.rowspan > 1) for (let k = 0; k < cell.attrs.colspan; k++) open[c + k] = { left: cell.attrs.rowspan }; c += cell.attrs.colspan; }); open.forEach((o) => { if (o?.left > 0) o.left--; }); });
    const page = (this.page.w - this.page.left - this.page.right) * 56.6929;
    const known = grid.reduce((a, b) => a + b, 0), empty = grid.filter((w) => !w).length;
    const width = (w) => w || Math.max(300, Math.round(empty ? Math.max(page - known, page / grid.length) / empty : 0));
    const cols = grid.map(width), total = (c, n) => cols.slice(c, c + n).reduce((a, b) => a + b, 0);
    let out = "";
    const spans = [];
    node.forEach((row) => {
      let line = "", c = 0;
      const covered = () => { while (spans[c]?.left > 0) { const s = spans[c]; s.left--; line += `<w:tc><w:tcPr>${this.cellProps(s.raw, total(c, s.span), s.span, "<w:vMerge/>")}</w:tcPr><w:p/></w:tc>`; c += s.span; } };
      row.forEach((cell) => {
        covered();
        const { colspan, rowspan, raw } = cell.attrs;
        let inner = "";
        cell.forEach((b) => { inner += this.writeBlock(b, ctx); });
        line += `<w:tc><w:tcPr>${this.cellProps(raw, total(c, colspan), colspan, rowspan > 1 ? '<w:vMerge w:val="restart"/>' : "")}</w:tcPr>${inner}${cell.lastChild?.type.name === "paragraph" ? "" : "<w:p/>"}</w:tc>`;
        if (rowspan > 1) spans[c] = { left: rowspan - 1, span: colspan, raw };
        c += colspan;
      });
      covered();
      out += `<w:tr>${row.attrs.raw ? this.raws[row.attrs.raw] : ""}${line}</w:tr>`;
    });
    const edge = (n) => `<w:${n} w:val="single" w:sz="4" w:space="0" w:color="7F7F7F"/>`;
    const pr = node.attrs.raw ? this.raws[node.attrs.raw] : `<w:tblPr><w:tblW w:w="${total(0, cols.length)}" w:type="dxa"/><w:tblBorders>${["top", "left", "bottom", "right", "insideH", "insideV"].map(edge).join("")}</w:tblBorders><w:tblCellMar><w:left w:w="108" w:type="dxa"/><w:right w:w="108" w:type="dxa"/></w:tblCellMar></w:tblPr>`;
    return `<w:tbl>${pr}<w:tblGrid>${cols.map((w) => `<w:gridCol w:w="${w}"/>`).join("")}</w:tblGrid>${out}</w:tbl>`;
  }
  cellProps(raw, width, span, merge) {
    const kept = raw ? [...new DOMParser().parseFromString(this.raws[raw], "application/xml").documentElement.children] : [];
    return `${kept.filter((c) => c.localName === "cnfStyle").map(xml).join("")}<w:tcW w:w="${width}" w:type="dxa"/>${span > 1 ? `<w:gridSpan w:val="${span}"/>` : ""}${merge}${kept.filter((c) => c.localName !== "cnfStyle").map(xml).join("")}`;
  }
}

const on2 = (v) => /^(1|true|on)$/.test(v ?? "");
export const highlights = HIGHLIGHT;
export function family(name) {
  const safe = name.replace(/["\\;{}<>]/g, "");
  const kind = /courier|mono|consol|code/i.test(safe) ? "monospace" : /times|georgia|garamond|cambria|serif|roman|palatino|book/i.test(safe) && !/sans/i.test(safe) ? "serif" : "sans-serif";
  const twin = { Calibri: "Carlito", Cambria: "Caladea", Arial: "Liberation Sans", Helvetica: "Liberation Sans", "Times New Roman": "Liberation Serif", "Courier New": "Liberation Mono" }[safe];
  return `"${safe}"${twin ? `, "${twin}"` : ""}, ${kind === "sans-serif" ? "Inter, " : ""}${kind}`;
}
function bullet(text, font) {
  if (!/symbol|wingdings|webdings/i.test(font ?? "") && !/[\uf000-\uf0ff]/.test(text)) return text;
  return [...text].map((c) => { const n = c.charCodeAt(0) & 0xff; return { 0xb7: "•", 0xa7: "▪", 0xd8: "➢", 0xfc: "✓", 0x76: "❖", 0x6f: "◦", 0xa8: "□", 0xfe: "☑", 0x6e: "■", 0x2d: "–", 0xe0: "→", 0xf0: "→" }[n] ?? (c.charCodeAt(0) >= 0xf000 ? "•" : c); }).join("");
}
function numeral(n, format) {
  const letters = (k) => { let s = ""; if (k > 0) { s = String.fromCharCode(97 + ((k - 1) % 26)).repeat(Math.ceil(k / 26)); } return s; };
  const roman = (k) => { let s = ""; for (const [v, t] of [[1000, "m"], [900, "cm"], [500, "d"], [400, "cd"], [100, "c"], [90, "xc"], [50, "l"], [40, "xl"], [10, "x"], [9, "ix"], [5, "v"], [4, "iv"], [1, "i"]]) while (k >= v) { s += t; k -= v; } return s; };
  switch (format) { case "lowerLetter": return letters(n); case "upperLetter": return letters(n).toUpperCase(); case "lowerRoman": return roman(n); case "upperRoman": return roman(n).toUpperCase(); case "decimalZero": return String(n).padStart(2, "0"); case "ordinal": return n + (["th", "st", "nd", "rd"][(n % 100 > 10 && n % 100 < 14) || n % 10 > 3 ? 0 : n % 10]); default: return String(n); }
}
