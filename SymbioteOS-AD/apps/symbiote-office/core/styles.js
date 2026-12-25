// Cell styles of a workbook. xl/styles.xml stays the one place they live: new looks are added to it.
import { kid, kids, order } from "./package.js";
import { BUILTIN } from "./numfmt.js";

const MAIN = "http://schemas.openxmlformats.org/spreadsheetml/2006/main";
const BASE = "000000FFFFFFFF000000FF000000FFFFFF00FF00FF00FFFF".match(/.{6}/g);
const INDEXED = [...BASE, ...BASE, ..."800000008000000080808000800080008080C0C0C08080809999FF993366FFFFCCCCFFFF660066FF80800066CCCCCCFF000080FF00FFFFFF0000FFFF8000808000000080800000FF00CCFFCCFFFFCCFFCCFFFF9999CCFFFF99CCCC99FFFFCC993366FF33CCCC99CC00FFCC00FF9900FF6600666699969696003366339966003300333300993300993366333399333333".match(/.{6}/g)];

function tinted(hex, tint) {
  if (!tint) return hex;
  const [r, g, b] = hex.match(/../g).map((x) => parseInt(x, 16) / 255);
  const max = Math.max(r, g, b), min = Math.min(r, g, b), d = max - min;
  let l = (max + min) / 2;
  const s = d ? d / (1 - Math.abs(2 * l - 1)) : 0;
  const h = !d ? 0 : max === r ? ((g - b) / d + 6) % 6 : max === g ? (b - r) / d + 2 : (r - g) / d + 4;
  l = tint < 0 ? l * (1 + tint) : l + (1 - l) * tint;
  const a = s * Math.min(l, 1 - l);
  return [0, 8, 4].map((n) => { const k = (n + h * 2) % 12; return Math.round((l - a * Math.max(-1, Math.min(k - 3, 9 - k, 1))) * 255).toString(16).padStart(2, "0"); }).join("").toUpperCase();
}

export class Styles {
  constructor(pkg, part) {
    this.doc = pkg.xml(part);
    this.root = this.doc.documentElement;
    const themePart = [...pkg.parts.keys()].find((n) => /^xl\/theme\/theme\d*\.xml$/.test(n));
    const scheme = themePart && pkg.peek(themePart).getElementsByTagNameNS("*", "clrScheme")[0];
    const theme = kids(scheme).map((c) => c.firstElementChild?.getAttribute("lastClr") || c.firstElementChild?.getAttribute("val") || "000000");
    // The file lists dark 1, light 1, dark 2, light 2; the numbers in cells count light first.
    this.theme = theme.length > 3 ? [theme[1], theme[0], theme[3], theme[2], ...theme.slice(4)] : [];
    this.codes = new Map(kids(kid(this.root, "numFmts")).map((n) => [+n.getAttribute("numFmtId"), n.getAttribute("formatCode")]));
    this.palette = kids(kid(kid(this.root, "colors"), "indexedColors")).map((c) => c.getAttribute("rgb")?.slice(-6));
    this.fonts = kids(this.group("fonts"));
    this.fills = kids(this.group("fills"));
    this.borders = kids(this.group("borders"));
    this.xfs = kids(this.group("cellXfs"));
    if (!this.xfs.length) this.append("cellXfs", this.make("xf"));
    this.looks = [];
    this.made = new Map();
  }
  group(name) {
    let g = kid(this.root, name);
    if (!g) { this.root.append(g = this.make(name)); order(this.root, ["numFmts", "fonts", "fills", "borders", "cellStyleXfs", "cellXfs", "cellStyles", "dxfs", "tableStyles", "colors", "extLst"]); }
    return g;
  }
  make(name, attributes = {}) { const el = this.doc.createElementNS(MAIN, name); for (const [k, v] of Object.entries(attributes)) el.setAttribute(k, v); return el; }
  append(group, el) {
    const list = this[{ fonts: "fonts", fills: "fills", borders: "borders", cellXfs: "xfs" }[group]];
    const g = this.group(group);
    g.append(el); list.push(el); g.setAttribute("count", list.length);
    return list.length - 1;
  }
  color(el) {
    if (!el || el.getAttribute("auto") === "1") return undefined;
    const rgb = el.getAttribute("rgb"), theme = el.getAttribute("theme"), indexed = el.getAttribute("indexed");
    const hex = rgb ? rgb.slice(-6) : theme !== null ? this.theme[+theme] : indexed !== null ? this.palette[+indexed] ?? INDEXED[+indexed] : undefined;
    return hex && /^[0-9a-f]{6}$/i.test(hex) ? `#${tinted(hex, Number(el.getAttribute("tint") || 0))}` : undefined;
  }
  /** Everything needed to draw a cell. */
  look(i = 0) {
    if (this.looks[i]) return this.looks[i];
    const xf = this.xfs[i] ?? this.xfs[0];
    const n = (name) => +(xf.getAttribute(name) || 0);
    const font = this.fonts[n("fontId")], fill = kid(this.fills[n("fillId")], "patternFill"), border = this.borders[n("borderId")], align = kid(xf, "alignment");
    const on = (name) => { const e = kid(font, name); return !!e && !/^(0|false|none)$/.test(e.getAttribute("val") ?? "1"); };
    const pattern = fill?.getAttribute("patternType");
    const id = n("numFmtId");
    const edges = {};
    for (const side of ["left", "right", "top", "bottom"]) { const e = kid(border, side), style = e?.getAttribute("style"); if (style && style !== "none") edges[side] = { style, color: this.color(kid(e, "color")) }; }
    return (this.looks[i] = {
      bold: on("b"), italic: on("i"), underline: on("u"), strike: on("strike"), color: this.color(kid(font, "color")),
      size: Number(kid(font, "sz")?.getAttribute("val") || 11), font: kid(font, "name")?.getAttribute("val") || "",
      fill: pattern && pattern !== "none" ? this.color(kid(fill, "fgColor")) ?? this.color(kid(fill, "bgColor")) : undefined,
      code: this.codes.get(id) ?? BUILTIN[id] ?? "General", h: align?.getAttribute("horizontal") || "", v: align?.getAttribute("vertical") || "", wrap: /^(1|true)$/.test(align?.getAttribute("wrapText") ?? ""), indent: +(align?.getAttribute("indent") || 0), edges,
    });
  }
  /** The number of the style that looks like `base` with these changes. */
  change(base = 0, patch) {
    const key = `${base}|${JSON.stringify(patch)}`;
    if (this.made.has(key)) return this.made.get(key);
    const now = this.look(base);
    let found = Object.entries(patch).every(([k, v]) => JSON.stringify(now[k]) === JSON.stringify(v)) ? base : undefined;
    if (found === undefined) {
      const xf = (this.xfs[base] ?? this.xfs[0]).cloneNode(true);
      const set = (el, name, value, names) => {
        kid(el, name)?.remove();
        if (value === undefined || value === false || value === "") return;
        el.append(this.make(name, value === true ? {} : typeof value === "object" ? value : { val: value }));
        order(el, names);
      };
      const FONT = ["b", "i", "strike", "condense", "extend", "outline", "shadow", "u", "vertAlign", "sz", "color", "name", "family", "charset", "scheme"];
      const fontKeys = { bold: "b", italic: "i", underline: "u", strike: "strike", size: "sz", font: "name", color: "color" };
      if (Object.keys(patch).some((k) => fontKeys[k])) {
        const font = this.fonts[+(xf.getAttribute("fontId") || 0)]?.cloneNode(true) ?? this.make("font");
        for (const [k, name] of Object.entries(fontKeys)) if (k in patch) { set(font, name, k === "color" && patch.color ? { rgb: `FF${patch.color.slice(1)}` } : patch[k], FONT); if (k === "font") kid(font, "scheme")?.remove(); }
        xf.setAttribute("fontId", this.append("fonts", font)); xf.setAttribute("applyFont", 1);
      }
      if ("fill" in patch) {
        const fill = this.make("fill"), p = this.make("patternFill", { patternType: patch.fill ? "solid" : "none" });
        if (patch.fill) p.append(this.make("fgColor", { rgb: `FF${patch.fill.slice(1)}` }), this.make("bgColor", { indexed: 64 }));
        fill.append(p);
        xf.setAttribute("fillId", this.append("fills", fill)); xf.setAttribute("applyFill", 1);
      }
      if ("edges" in patch) {
        const border = this.make("border");
        for (const side of ["left", "right", "top", "bottom", "diagonal"]) { const e = patch.edges[side], el = this.make(side, e ? { style: e.style } : {}); if (e) el.append(this.make("color", e.color ? { rgb: `FF${e.color.slice(1)}` } : { auto: 1 })); border.append(el); }
        xf.setAttribute("borderId", this.append("borders", border)); xf.setAttribute("applyBorder", 1);
      }
      if ("code" in patch) {
        let id = Object.keys(BUILTIN).find((k) => BUILTIN[k] === patch.code && +k !== 14 && +k !== 22) ?? [...this.codes].find(([, c]) => c === patch.code)?.[0];
        if (id === undefined) {
          id = Math.max(163, ...this.codes.keys()) + 1;
          this.codes.set(id, patch.code);
          const g = this.group("numFmts");
          g.append(this.make("numFmt", { numFmtId: id, formatCode: patch.code })); g.setAttribute("count", g.childElementCount);
        }
        xf.setAttribute("numFmtId", id); xf.setAttribute("applyNumberFormat", 1);
      }
      if (["h", "v", "wrap", "indent"].some((k) => k in patch)) {
        let a = kid(xf, "alignment");
        if (!a) xf.prepend(a = this.make("alignment"));
        for (const [k, name] of [["h", "horizontal"], ["v", "vertical"], ["wrap", "wrapText"], ["indent", "indent"]]) if (k in patch) { if (patch[k]) a.setAttribute(name, patch[k] === true ? 1 : patch[k]); else a.removeAttribute(name); }
        xf.setAttribute("applyAlignment", 1);
      }
      const text = new XMLSerializer().serializeToString(xf);
      found = this.xfs.findIndex((x) => new XMLSerializer().serializeToString(x) === text);
      if (found < 0) found = this.append("cellXfs", xf);
    }
    this.made.set(key, found);
    return found;
  }
}

export const BLANK_STYLES = `<styleSheet xmlns="${MAIN}"><fonts count="1"><font><sz val="11"/><name val="Arial"/><family val="2"/></font></fonts><fills count="2"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill></fills><borders count="1"><border><left/><right/><top/><bottom/><diagonal/></border></borders><cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs><cellXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/></cellXfs><cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>`;
