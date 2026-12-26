// What a .base view needs besides a table: its columns, what a move changes, and what a new card starts with.
// No screen here, so all of it can be tested. Names follow Obsidian's Bases: `kanban`, `cards`, `groupBy`, `groupOrder`, `image`.

const bareId = (id) => String(id ?? "").replace(/^note\./, "");
const list = (v) => (v == null ? [] : Array.isArray(v) ? v : [v]);
/** The name of a group, made like bases.js makes it. */
const keyOf = (v) => (Array.isArray(v) ? v.join(", ") : String(v ?? ""));

export const viewsOf = (base) => list(base?.views).filter((v) => v && typeof v === "object");
export const viewOf = (base, name) => { const all = viewsOf(base); return all.find((v) => v.name === name) || all[0] || { type: "table" }; };
/** `status` and `note.status` are one property; its shown name may stand under either. */
export function labelOf(base, id) {
  const props = base?.properties || {}, bare = bareId(id);
  return props[id]?.displayName || props[`note.${bare}`]?.displayName || props[bare]?.displayName || bare.replace(/^(formula|file)\./, "").replace(/^name$/, "Name");
}
/** The property a move writes, or "" when the groups are worked out (a formula, a file fact or tags) and cards stay put. */
export function groupProp(view) {
  const id = String(view.groupBy?.property ?? view.groupBy ?? "");
  return /^(file|formula)\./.test(id) || bareId(id) === "tags" ? "" : bareId(id);
}
/** The columns of a board. With `groupOrder` only those, in that order, also when empty; `left` counts the notes that are in none. */
export function columnsOf(view, groups) {
  const prop = groupProp(view), order = list(view.groupOrder);
  if (Array.isArray(view.groupOrder) && order.length) {
    const columns = order.map((value) => ({ key: keyOf(value), value, rows: groups.find((g) => g.key === keyOf(value))?.rows || [] }));
    return { columns, left: groups.filter((g) => !columns.some((c) => c.key === g.key)).reduce((n, g) => n + g.rows.length, 0) };
  }
  return { columns: groups.map((g) => ({ key: g.key, value: g.key === "" ? null : (prop && g.rows[0]?.file.props[prop]) ?? g.key, rows: g.rows })), left: 0 };
}
/** A value as it is written after `key:`. null takes the property off. */
export function yamlValue(v) {
  if (v === null || v === undefined || v === "") return null;
  if (typeof v !== "string") return String(v);
  return /^[\p{L}\p{N}](?:[\p{L}\p{N} _/.&'()+-]*[\p{L}\p{N})])?$/u.test(v) && !/^(-?[\d.]+|true|false|null|yes|no|on|off)$/i.test(v) ? v : JSON.stringify(v);
}
/** What a new note needs so that it shows in a view: only filters that must all hold can promise that. */
export function seedOf(...filters) {
  const out = { folder: "", tags: [], props: {} };
  const read = (f) => {
    if (Array.isArray(f)) return f.forEach(read);
    if (f && typeof f === "object") return read(f.and);
    if (typeof f !== "string" || f.includes("||")) return;
    for (const s of f.split("&&").map((x) => x.trim())) {
      const call = /^file\.(inFolder|hasTag)\((["'])((?:(?!\2).)*)\2\)$/.exec(s), same = /^(?:note\.)?([\w$]+)\s*==\s*(["'])((?:(?!\2).)*)\2$/.exec(s);
      if (call?.[1] === "inFolder") out.folder = call[3].replace(/\/+$/, "");
      else if (call) out.tags.push(call[3].replace(/^#/, ""));
      else if (same) out.props[same[1]] = same[3];
    }
  };
  filters.forEach(read);
  return out;
}
/** A new .base file: the notes of one folder as a board, as cards and as a table. */
export const boardFile = (folder) => `filters: 'file.inFolder("${folder.replace(/'/g, "''")}")'
views:
  - type: kanban
    name: Board
    groupBy:
      property: status
      direction: ASC
    groupOrder:
      - To do
      - Doing
      - Done
      - null
    image: note.cover
    order:
      - file.name
  - type: cards
    name: Cards
    image: note.cover
    order:
      - file.name
      - status
  - type: table
    name: Table
    order:
      - file.name
      - status
      - file.mtime
`;
