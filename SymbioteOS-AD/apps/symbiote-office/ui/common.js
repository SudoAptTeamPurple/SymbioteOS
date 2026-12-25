// What every kind of file shares: the home screen, the title bar, opening, saving and recovering files.
import { ask, askText, closeMenu, h, icon, menu, toast } from "./dom.js";

const shell = window.officeShell;
export const call = (name, ...args) => shell.call(name, ...args);
const VAULTS = { os: "Symbiote OS", colony: "Symbiote Colony", work: "Work/Personal" };
const store = {
  get(k, other) { try { return JSON.parse(localStorage.getItem(`office.${k}`)) ?? other; } catch { return other; } },
  set(k, v) { try { localStorage.setItem(`office.${k}`, JSON.stringify(v)); } catch { /* private mode: only this session */ } },
};
export { store };
const badge = () => { const holder = h("span", { cls: "badge" }); holder.innerHTML = '<svg viewBox="36 50 440 350" width="36" height="29" aria-hidden="true"><g stroke-width="14" stroke-linejoin="round"><path class="lobe-os" d="M256 66 C194 66 158 120 172 180 C183 229 222 252 256 265 C290 252 329 229 340 180 C354 120 318 66 256 66Z"/><path class="lobe-work" d="M88 246 C39 280 55 357 108 384 C153 407 199 383 222 348 C236 326 244 290 256 265 C211 232 137 212 88 246Z"/><path class="lobe-colony" d="M424 246 C473 280 457 357 404 384 C359 407 313 383 290 348 C276 326 268 290 256 265 C301 232 375 212 424 246Z"/></g><circle class="core" cx="256" cy="272" r="36" stroke-width="14"/></svg>'; return holder; };
const when = (ms) => { const d = new Date(ms), day = new Date().toDateString() === d.toDateString(); return day ? d.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }) : d.toLocaleDateString([], { day: "numeric", month: "short", year: "numeric" }); };
const split = (name) => { const m = /^(.*?)(\.[^.]+)?$/.exec(name); return { stem: m[1], ext: (m[2] ?? "").toLowerCase() }; };

/**
 * kinds: the editors, each { id, label, exts, attach(ui), create(ext), open(bytes, name) -> {el, notices}, bytes(ext) -> Uint8Array, saveAs: [[label, ext]],
 *   menu() -> items, print() -> page options, undo(), redo(), can() -> {undo, redo}, back() -> true when it closed something, leave() }
 */
export function start(kinds) {
  let app = null; // the editor of the open file
  const TITLE = "Symbiote Folium";
  const kindOf = (name) => kinds.find((k) => k.exts.includes(split(name).ext));
  const root = document.getElementById("app");
  let info = null;
  let tab = store.get("tab", "");
  let file = null; // {id, name, vault, stamp, readonly}
  let dirty = false, version = 0, saving = false;
  let draftKey = "", draftTimer, draftCost = 0, draftOf = -1;
  let bar = null;

  const say = (e) => toast(e.message || String(e));
  const vaultName = (v) => VAULTS[v] ?? "";
  function paint(vault) { document.body.dataset.vault = vault || "none"; }

  const NEW = [["Document", "Untitled.docx"], ["Spreadsheet", "Untitled.xlsx"], ["Markdown text", "Untitled.md"]];

  // ---------- home ----------
  async function about() {
    info = await call("info");
    if (!["recent", ...info.vaults.map((v) => v.id)].includes(tab)) tab = info.vaults.find((v) => v.folder)?.id ?? info.vaults[0].id;
  }
  async function home() {
    clearTimeout(draftTimer);
    file = null; dirty = false; bar = null;
    app?.leave?.(); app = null;
    document.body.dataset.app = "home";
    document.title = TITLE;
    call("dirty", false);
    await about();
    const tabs = h("div", { id: "vaults", role: "tablist", "aria-label": "Where to look" }, [...info.vaults, { id: "recent", name: "Recent" }].map((v) => h("button", { role: "tab", "data-vault": v.id === "recent" ? "none" : v.id, "aria-selected": String(v.id === tab), onclick: () => { tab = v.id; store.set("tab", tab); home(); } }, h("span", { cls: "dot" }), v.name)));
    const main = h("main", {});
    root.replaceChildren(h("header", { cls: "top" }, badge(), h("h1", {}, TITLE)), tabs, main);
    paint(tab === "recent" ? "" : tab);
    const drafts = await call("drafts");
    if (drafts.length) main.append(h("section", { cls: "box wall" }, h("p", { cls: "label" }, "Not saved"), h("p", {}, "These were open when the app closed."), h("ul", { cls: "files" }, drafts.map((d) => h("li", {}, h("span", { cls: "grow" }, h("b", {}, d.name), h("small", {}, `Last change ${when(d.time)}`)), h("button", { onclick: () => recover(d) }, "Open"), h("button", { cls: "plain", "aria-label": `Delete ${d.name}`, onclick: async () => { if (await ask({ title: `Delete the unsaved changes in ${d.name}?`, body: ["The saved file, if there is one, stays as it is."], buttons: [{ label: "Keep", value: false }, { label: "Delete changes", value: true, main: true }] })) { await call("dropDraft", d.key); home(); } } }, "Delete"))))));
    const vault = info.vaults.find((v) => v.id === tab);
    const actions = h("div", { cls: "row" }, h("button", { cls: "main", onclick: (e) => menu(e.currentTarget, NEW.map(([label, name]) => [label, () => create(name).catch(say)]), "New file") }, icon("plus"), "New"), h("button", { onclick: () => call("open").then((id) => id && open(id)).catch(say) }, "Open a file"));
    main.append(actions);
    if (vault && !vault.folder) {
      main.append(h("section", { cls: "box empty" }, h("h2", {}, `Choose the ${vault.name} folder`), h("p", {}, "The library shows the documents, spreadsheets, PDFs and text files in it, and new files are saved there. You can also open a file from anywhere."), h("div", { cls: "row" }, h("button", { onclick: () => choose(vault.id) }, icon("folder"), "Choose folder"))));
      return;
    }
    const list = h("ul", { cls: "files", "aria-label": "Files" }), search = h("input", { type: "search", placeholder: "Search by name", "aria-label": "Search by name" }), order = h("select", { "aria-label": "Sort by" }, h("option", { value: "time" }, "Newest first"), h("option", { value: "name" }, "By name"));
    order.value = store.get("order", "time");
    let only = store.get("only", "");
    const chips = h("div", { cls: "chips", role: "group", "aria-label": "Show" });
    const paintChips = () => chips.replaceChildren(...[["", "All"], ["star", "Favorites"], ...kinds.map((k) => [k.id, k.label])].map(([id, label]) => h("button", { cls: "chip", "aria-pressed": String(only === id), onclick: () => { only = id; store.set("only", only); paintChips(); show(); } }, label)));
    const status = h("p", { cls: "muted", role: "status" }, "Looking…");
    main.append(h("div", { cls: "row find" }, search, vault ? order : ""), chips, vault ? h("p", { cls: "path row" }, h("span", { cls: "grow" }, vault.label), h("button", { cls: "plain", onclick: () => choose(vault.id) }, "Change folder")) : "", list, status);
    let files = [];
    try {
      const got = vault ? await call("list", vault.id) : { files: await call("recent") };
      files = got.files;
      if (got.more) main.append(h("p", { cls: "muted" }, "This folder holds more files than fit here. Use “Open a file” for the others."));
    } catch (e) { status.textContent = e.message; return; }
    const show = () => {
      const want = search.value.trim().toLowerCase();
      const hits = files.filter((f) => f.name.toLowerCase().includes(want) && (!only || (only === "star" ? f.star : kindOf(f.name)?.id === only)));
      if (vault) hits.sort(order.value === "name" ? (a, b) => a.name.localeCompare(b.name, undefined, { numeric: true }) : (a, b) => b.time - a.time);
      hits.sort((a, b) => !!b.star - !!a.star);
      status.textContent = hits.length ? "" : want ? "No file here has that in its name." : vault ? only ? "Nothing of this kind here." : "No files in this folder yet." : "Files you open show up here.";
      list.replaceChildren(...hits.slice(0, 400).map((f) => h("li", {}, h("button", { cls: "file grow", onclick: () => open(f.id) }, h("span", { cls: "type" }, split(f.name).ext.slice(1, 5).toUpperCase()), h("span", { cls: "grow" }, h("b", {}, f.name), h("small", {}, [when(f.time), f.folder, !vault && vaultName(f.vault)].filter(Boolean).join(" · ")))), h("button", { cls: `plain star${f.star ? " on" : ""}`, "aria-pressed": String(!!f.star), "aria-label": `Favorite ${f.name}`, onclick: async () => { f.star = !f.star; await call("star", f.id, f.star); show(); } }, icon("star")))));
    };
    search.addEventListener("input", show);
    order.addEventListener("change", () => { store.set("order", order.value); show(); });
    paintChips();
    show();
  }
  async function choose(vault) { try { if (await call("folder", vault)) home(); } catch (e) { say(e); } }

  // ---------- one file ----------
  function frame(view, notices = []) {
    const title = h("button", { cls: "name", title: "File actions", onclick: () => fileMenu(title) });
    bar = { title, undo: button("undo", "Undo", () => app.undo()), redo: button("redo", "Redo", () => app.redo()), save: h("button", { cls: "main save", onclick: () => save().catch(say) }, "Save") };
    const more = button("more", "More", () => fileMenu(more));
    root.replaceChildren(h("header", { cls: "top" }, button("home", "All files", leave), title, app.can ? [bar.undo, bar.redo] : [], bar.save, more), view);
    const news = [...notices];
    if (news.length && !store.get("quiet", []).includes(file?.id ?? "")) {
      const note = h("div", { cls: "notice" }, h("span", { cls: "grow" }, news.join(" ")), button("close", "Hide this note", () => { note.remove(); if (file?.id) store.set("quiet", [...store.get("quiet", []), file.id].slice(-200)); }));
      root.firstChild.after(note);
    }
    status();
  }
  const button = (look, label, run) => h("button", { cls: "tool", title: label, "aria-label": label, onmousedown: (e) => e.preventDefault(), onclick: run }, icon(look));
  function status() {
    if (!bar) return;
    bar.title.replaceChildren(h("b", {}, file.name), h("small", {}, [file.readonly ? "Read only" : dirty ? "Not saved" : file.id ? "Saved" : "New", vaultName(file.vault)].filter(Boolean).join(" · ")));
    const can = app?.can?.() ?? {};
    bar.undo.disabled = !can.undo; bar.redo.disabled = !can.redo;
    bar.save.disabled = saving || (!dirty && !!file.id);
    document.title = `${dirty ? "• " : ""}${file.name} – ${TITLE}`;
    paint(file.vault);
  }
  async function show(next, bytes) {
    const kind = kindOf(next.name);
    if (!kind) throw new Error("This app can’t show this kind of file.");
    const { el, notices } = bytes ? await kind.open(bytes, next.name) : kind.create(split(next.name).ext);
    if (app && app !== kind) app.leave();
    app = kind;
    document.body.dataset.app = kind.id;
    file = next; dirty = false; version = 0; draftOf = -1;
    draftKey = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
    frame(el, notices);
    app.shown?.();
  }
  async function create(name) { await show({ id: null, name, vault: info.vaults.some((v) => v.id === tab) ? tab : null }); }
  async function open(id) {
    try { const got = await call("read", id); await show({ id, name: got.name, vault: got.vault, stamp: got.stamp, readonly: got.readonly }, got.bytes); }
    catch (e) { await ask({ title: "This file can’t be opened", body: [e.message] }); if (!bar) home(); }
  }
  async function recover(d) {
    try {
      const got = await call("readDraft", d.key);
      await show({ id: got.meta.id, name: got.meta.name, vault: got.meta.vault, stamp: got.meta.stamp }, got.bytes);
      draftKey = d.key;
      changed();
      toast("Your unsaved changes are back. Save to keep them.");
    } catch (e) { say(e); }
  }
  /** The app calls this after every edit. */
  function changed() {
    version++;
    if (!dirty) { dirty = true; call("dirty", true); }
    status();
    clearTimeout(draftTimer);
    draftTimer = setTimeout(draft, Math.max(1500, draftCost * 8));
  }
  async function draft() {
    if (!dirty || draftOf === version || !file) return;
    const from = Date.now(), v = version, key = draftKey;
    try { const bytes = await app.bytes(split(file.name).ext); if (key !== draftKey || !dirty) return; await call("draft", key, { id: file.id, name: file.name, vault: file.vault, stamp: file.stamp }, bytes); draftOf = v; if (!dirty) call("dropDraft", key); } catch (e) { console.warn("draft", e.message); }
    draftCost = Date.now() - from;
  }
  function saved(v) {
    if (v === version) { dirty = false; clearTimeout(draftTimer); call("dirty", false); call("dropDraft", draftKey); }
    app.saved?.();
    status();
  }
  async function writing(work) {
    if (saving) return false;
    saving = true; status();
    try { return await work(); } finally { saving = false; if (file) status(); }
  }
  async function save() {
    app.settle?.();
    if (!file.id) return firstSave();
    if (file.readonly) { toast("This file can’t be changed where it is."); return saveCopy(split(file.name).ext); }
    return writing(async () => {
      const v = version, bytes = await app.bytes(split(file.name).ext);
      let got = await call("write", file.id, bytes, file.stamp);
      if (got.changed) {
        const pick = await ask({ title: `${file.name} was changed by another app`, body: ["Saving now would replace those changes with yours."], buttons: [{ label: "Cancel", value: null }, { label: "Replace", value: "replace" }, { label: "Save a copy", value: "copy", main: true }] });
        if (!pick) return false;
        if (pick === "copy") { saving = false; return saveCopy(split(file.name).ext); }
        got = await call("write", file.id, bytes, null);
      }
      file.stamp = got.stamp;
      saved(v);
      toast("Saved.");
      return true;
    });
  }
  const badName = (name) => (!name ? "Type a name." : /[\\/:*?"<>|\u0000-\u001f]/.test(name) || /^\./.test(name) ? "Leave out \\ / : * ? \" < > | and a dot at the start." : name.length > 120 ? "Use a shorter name." : "");
  async function firstSave() {
    const { ext, stem } = split(file.name), vault = info.vaults.find((v) => v.id === file.vault && v.folder);
    if (!vault) return saveCopy(ext);
    const name = await askText({ title: `Save in ${vault.name}`, label: "Name", value: stem === "Untitled" ? app.suggest?.() || stem : stem, ok: "Save", check: badName });
    if (!name) return false;
    return writing(async () => {
      const v = version, got = await call("create", vault.id, name.toLowerCase().endsWith(ext) ? name : name + ext, await app.bytes(ext));
      file = { ...file, id: got.id, name: got.name, stamp: got.stamp };
      saved(v);
      toast(`Saved in ${vault.name}.`);
      return true;
    });
  }
  /** Save under another name or as another type, anywhere. */
  async function saveCopy(ext) {
    app.settle?.();
    return writing(async () => {
      const v = version, stem = split(file.name).stem, bytes = await app.bytes(ext);
      const to = await call("saveAs", `${stem === "Untitled" ? app.suggest?.() || stem : stem}${ext}`);
      if (!to) return false;
      if (file.vault && to.vault && to.vault !== file.vault) {
        const ok = await ask({ wall: true, title: "This crosses the Membrane", body: [h("p", {}, `The file belongs to ${vaultName(file.vault)}. You are about to put a copy in ${vaultName(to.vault)}.`)], buttons: [{ label: "Cancel", value: false }, { label: "Approve crossing", value: true, main: true }] });
        if (!ok) { await call("cancelSave", to.id); return false; }
      }
      const got = await call("write", to.id, bytes, null);
      if (split(to.name).ext === split(file.name).ext || !file.id || app.follow?.(ext)) { file = { id: to.id, name: to.name, vault: to.vault, stamp: got.stamp }; saved(v); }
      toast(`Saved as ${to.name}.`);
      return true;
    });
  }
  async function settleChanges() {
    app.settle?.();
    if (!dirty) return true;
    const pick = await ask({ title: `Save the changes to ${file.name}?`, buttons: [{ label: "Cancel", value: null }, { label: "Don’t save", value: "drop" }, { label: "Save", value: "save", main: true }] });
    if (pick === "drop") { dirty = false; clearTimeout(draftTimer); await call("dropDraft", draftKey); return true; }
    if (pick !== "save") return false;
    try { return await save(); } catch (e) { say(e); return false; }
  }
  async function leave() { if (await settleChanges()) home(); }
  function fileMenu(where) {
    menu(where, [
      ...app.menu(), "-",
      ...app.saveAs().map(([label, ext]) => [label, () => saveCopy(ext).catch(say)]),
      [info.phone ? "Print or save as PDF" : "Save as PDF", () => print(false)], !info.phone && ["Print", () => print(true), { key: "Ctrl+P" }],
      !info.phone && file.id && ["Show in folder", () => call("reveal", file.id).catch(say)], info.phone && ["Share", async () => { try { if (dirty || !file.id) { if (!(await save())) return; } await call("share", file.id); } catch (e) { say(e); } }],
    ].filter(Boolean), "File");
  }
  async function print(paper) {
    try { app.settle?.(); const page = await app.print(); document.body.classList.add("printing"); await new Promise((r) => setTimeout(r, 60)); const done = await call(paper ? "print" : "pdf", split(file.name).stem, page); if (done && !paper && !info.phone) toast(`Saved as ${done}.`); }
    catch (e) { say(e); }
    finally { if (!info.phone) document.body.classList.remove("printing"); app.printed?.(); }
  }

  addEventListener("keydown", (e) => {
    if (!bar || e.defaultPrevented || e.altKey || !(e.ctrlKey || e.metaKey) || document.querySelector("dialog[open]")) return;
    const k = e.key.toLowerCase();
    if (k === "f" && app.find) { e.preventDefault(); app.find(); }
    else if (k === "s") { e.preventDefault(); if (e.shiftKey) saveCopy(split(file.name).ext).catch(say); else if (dirty || !file.id) save().catch(say); }
    else if (k === "p") { e.preventDefault(); print(true); }
    else if (k === "o") { e.preventDefault(); call("open").then(async (id) => { if (id && (await settleChanges())) open(id); }).catch(say); }
  });
  addEventListener("dragover", (e) => { if (e.dataTransfer?.types.includes("Files") && !e.target.closest?.(".ProseMirror")) e.preventDefault(); });
  shell.on(async (event) => {
    if (event.kind === "open") { if (!bar || (await settleChanges())) open(event.id); }
    else if (event.kind === "close") { if (!bar || (await settleChanges())) call("exit"); else call("stay"); }
    else if (event.kind === "pause") { clearTimeout(draftTimer); app?.settle?.(true); draft(); }
    else if (event.kind === "back") { const d = document.querySelector("dialog[open]"); if (d) d.close(); else if (closeMenu() || app?.back?.()) return; else if (bar) leave(); else call("exit"); }
  });
  addEventListener("error", (e) => toast(`Something went wrong: ${e.message}`));
  addEventListener("unhandledrejection", (e) => toast(`Something went wrong: ${e.reason?.message ?? e.reason}`));

  (async () => { await about(); const first = await call("launch"); if (first?.id) await open(first.id); else if (first?.create) await create(NEW.find(([k]) => k.toLowerCase() === first.create)?.[1] ?? NEW[0][1]); if (!bar) await home(); })().catch(say);
  const ui = { changed, status, file: () => file, readonly: () => !!file?.readonly, say, open };
  for (const k of kinds) k.attach(ui);
}
