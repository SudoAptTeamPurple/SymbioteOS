// An Office package: parts, the links between them (relationships) and their content types.
import { toText, unzip, zip } from "./zip.js";

const REL = "http://schemas.openxmlformats.org/package/2006/relationships";
const TYPES = "http://schemas.openxmlformats.org/package/2006/content-types";
export const OFFICE = "http://schemas.openxmlformats.org/officeDocument/2006/relationships";

export const escapeXml = (text) => String(text).replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\ufffe\uffff]/g, "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);
export function parseXml(text) {
  if (/<!DOCTYPE/i.test(text.slice(0, 2000))) throw new Error("This file is damaged.");
  const doc = new DOMParser().parseFromString(text, "application/xml");
  if (doc.getElementsByTagName("parsererror").length) throw new Error("This file is damaged.");
  return doc;
}
export const xmlText = (doc) => {
  const text = new XMLSerializer().serializeToString(doc);
  return text.startsWith("<?xml") ? text : `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n${text}`;
};
export const kids = (el, name) => el ? [...el.children].filter((c) => !name || c.localName === name) : [];
export const kid = (el, name) => { for (let c = el?.firstElementChild; c; c = c.nextElementSibling) if (c.localName === name) return c; return null; };
/** Put the children in the order the format demands. Unknown ones stay behind their neighbour. */
export function order(el, names) {
  let last = -1;
  const ranked = [...el.children].map((c, i) => { const n = names.indexOf(c.localName); return { c, i, n: n < 0 ? last : (last = n) }; });
  ranked.sort((a, b) => a.n - b.n || a.i - b.i).forEach(({ c }) => el.append(c));
}

function resolve(from, target) {
  if (target.startsWith("/")) return target.slice(1);
  const path = from.split("/").slice(0, -1);
  for (const step of target.split("/")) if (step === "..") path.pop(); else if (step !== ".") path.push(step);
  return path.join("/");
}
const relsName = (part) => part.replace(/([^/]*)$/, "_rels/$1.rels");

export class Package {
  static async open(bytes) { return new Package(await unzip(bytes)); }
  constructor(parts) {
    this.parts = parts;
    this.docs = new Map(); // parsed parts; written back on save
    if (!parts.has("[Content_Types].xml")) throw new Error("This file is damaged or is not the type its name says.");
  }
  has(name) { return this.parts.has(name); }
  text(name) { return toText(this.parts.get(name)); }
  xml(name) {
    if (!this.docs.has(name)) { if (!this.has(name)) return null; this.docs.set(name, parseXml(this.text(name))); }
    return this.docs.get(name);
  }
  /** Read a part without keeping it, so that it is written back byte for byte. */
  peek(name) { return this.docs.get(name) ?? (this.has(name) ? parseXml(this.text(name)) : null); }
  set(name, text) { this.docs.delete(name); this.parts.set(name, text); }
  rels(part) {
    return kids(this.docs.get(relsName(part))?.documentElement ?? this.peek(relsName(part))?.documentElement).map((r) => {
      const outside = r.getAttribute("TargetMode") === "External";
      const target = r.getAttribute("Target") || "";
      return { id: r.getAttribute("Id"), type: (r.getAttribute("Type") || "").split("/").pop(), outside, target: outside ? target : resolve(part, target) };
    });
  }
  relate(part, type, target, outside = false) {
    const known = this.rels(part).find((r) => r.type === type && r.outside === outside && r.target === target);
    if (known) return known.id;
    const name = relsName(part);
    if (!this.has(name)) this.set(name, `<Relationships xmlns="${REL}"/>`);
    const doc = this.xml(name);
    const ids = new Set(kids(doc.documentElement).map((r) => r.getAttribute("Id")));
    let n = ids.size + 1;
    while (ids.has(`rId${n}`)) n++;
    const el = doc.createElementNS(REL, "Relationship");
    el.setAttribute("Id", `rId${n}`);
    el.setAttribute("Type", `${OFFICE}/${type}`);
    el.setAttribute("Target", outside ? target : `/${target}`);
    if (outside) el.setAttribute("TargetMode", "External");
    doc.documentElement.append(el);
    return `rId${n}`;
  }
  unrelate(part, id) { kids(this.xml(relsName(part))?.documentElement).find((r) => r.getAttribute("Id") === id)?.remove(); }
  type(name, contentType) {
    const root = this.xml("[Content_Types].xml").documentElement;
    kids(root, "Override").find((o) => o.getAttribute("PartName") === `/${name}`)?.remove();
    const el = root.ownerDocument.createElementNS(TYPES, "Override");
    el.setAttribute("PartName", `/${name}`);
    el.setAttribute("ContentType", contentType);
    root.append(el);
  }
  typeOf(name) {
    const root = this.peek("[Content_Types].xml").documentElement;
    const over = kids(root, "Override").find((o) => o.getAttribute("PartName")?.toLowerCase() === `/${name}`.toLowerCase());
    return (over ?? kids(root, "Default").find((d) => d.getAttribute("Extension")?.toLowerCase() === name.split(".").pop().toLowerCase()))?.getAttribute("ContentType") || "";
  }
  add(name, body, contentType) { this.set(name, body); this.type(name, contentType); }
  remove(name) {
    this.docs.delete(name); this.docs.delete(relsName(name));
    this.parts.delete(name); this.parts.delete(relsName(name));
    kids(this.xml("[Content_Types].xml").documentElement, "Override").find((o) => o.getAttribute("PartName") === `/${name}`)?.remove();
  }
  free(prefix, suffix) { let n = 1; while (this.has(`${prefix}${n}${suffix}`)) n++; return `${prefix}${n}${suffix}`; }
  async save() {
    const out = new Map(this.parts);
    for (const [name, doc] of this.docs) if (out.has(name)) out.set(name, xmlText(doc));
    return zip(out);
  }
  copy() {
    const next = new Package(new Map(this.parts));
    for (const [name, doc] of this.docs) next.docs.set(name, doc.cloneNode(true));
    return next;
  }
}
