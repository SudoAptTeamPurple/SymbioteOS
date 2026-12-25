// The whole interface, the same on the desktop and the phone. It never touches files itself:
// every call goes to the shell, which checks it again.
"use strict";
const shell = window.sorterShell;
const call = (name, ...args) => shell.call(name, ...args);
const $ = (id) => document.getElementById(id);
const VAULTS = { os: "Symbiote OS", colony: "Symbiote Colony", work: "Work/Personal" };
const KINDS = { pictures: "Pictures", video: "Video", audio: "Audio", documents: "Documents", archives: "Archives", installers: "Installers", none: "No extension", any: "Every file" };
const DAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
const blank = () => ({ name: "", vault: ui.vault, from: [], to: "", kinds: [], types: [], only: [], skip: [], minSize: 0, maxSize: 0, olderDays: 0, newerDays: 0, deep: false, hidden: false, action: "move", clash: "both", layout: "flat", schedule: { every: "off", hours: 6, time: "09:00", days: [1] } });
const ui = { vault: "work", view: "rules", info: null, state: { vaults: {}, rules: [] }, dirty: false };

function h(tag, props = {}, ...children) {
  const node = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) {
    if (v === undefined || v === false) continue;
    if (k.startsWith("on")) node.addEventListener(k.slice(2), v);
    else if (k in node && !k.includes("-")) node[k] = v;
    else node.setAttribute(k, v);
  }
  node.append(...children.flat().filter((c) => c !== null && c !== undefined && c !== false));
  return node;
}
const button = (label, onclick, className = "", more = {}) => h("button", { type: "button", className, onclick, ...more }, label);
const count = (n, word) => `${n.toLocaleString()} ${word}${n === 1 ? "" : "s"}`;
const size = (b) => { for (const u of ["B", "KB", "MB", "GB"]) { if (b < 1000) return `${b < 10 && u !== "B" ? b.toFixed(1) : Math.round(b)} ${u}`; b /= 1000; } return `${b.toFixed(1)} TB`; };
const short = (p) => (p === ui.info.home ? ui.info.homeName : p.startsWith(`${ui.info.home}/`) ? (ui.info.homeName === "~" ? "~/" : "") + p.slice(ui.info.home.length + 1) : p);
const leaf = (p) => p.slice(p.lastIndexOf("/") + 1);
const when = (ms) => new Date(ms).toLocaleString([], { dateStyle: "medium", timeStyle: "short" });

let toastTimer;
function toast(message, label, action) {
  $("toast").replaceChildren(h("span", {}, message), ...(label ? [button(label, () => { $("toast").replaceChildren(); action(); }, "plain")] : []));
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => $("toast").replaceChildren(), label ? 9000 : 5000);
}
/** Run something from a click. Errors are shown, and the button cannot be pressed twice. */
const act = (work) => async (event) => {
  const b = event?.currentTarget;
  if (b) b.disabled = true;
  try { await work(event); } catch (e) { toast(e.message); } finally { if (b) b.disabled = false; }
};

// ---------- sheet ----------
let sheetDone = null;
function sheet(...content) { const d = $("sheet"); d.replaceChildren(...content.flat().filter(Boolean)); if (!d.open) d.showModal(); }
function closeSheet() { $("sheet").close(); }
$("sheet").addEventListener("close", () => { const done = sheetDone; sheetDone = null; done?.(); });
const ask = (title, message, yes) => new Promise((resolve) => {
  let answer = false;
  sheetDone = () => resolve(answer);
  sheet(h("div", {}, h("h2", {}, title), h("p", { className: "muted" }, message)), h("div", { className: "row" }, button(yes, () => { answer = true; closeSheet(); }, "main"), button("Cancel", closeSheet)));
});

/** The desktop has its own folder window. On the phone, folders are listed here. */
function pickFolder(start) {
  if (ui.info.picker === "native") return call("pick", start || "");
  return new Promise((resolve) => {
    let answer = "";
    sheetDone = () => resolve(answer);
    const show = async (path) => {
      const here = await call("folders", path);
      sheet(
        h("div", {}, h("h2", {}, "Choose a folder"), h("p", { className: "path" }, here.path ? short(here.path) : "Storage")),
        h("ul", { className: "files scroll" },
          here.up !== null && h("li", {}, button("Up one folder", act(() => show(here.up)), "plain")),
          here.folders.map((f) => h("li", {}, button(f.name, act(() => show(f.path)), "plain"))),
          !here.folders.length && h("li", { className: "muted" }, "No folders in here.")),
        h("div", { className: "row" }, here.path && button("Use this folder", () => { answer = here.path; closeSheet(); }, "main"),
          here.path && button("New folder", act(async () => { const name = await promptName(); if (name) await show(await call("makeFolder", here.path, name)); else await show(here.path); })),
          button("Cancel", closeSheet)));
    };
    const promptName = () => new Promise((done) => {
      const input = h("input", { "aria-label": "Folder name", maxLength: 80 });
      sheet(h("div", {}, h("h2", {}, "New folder")), h("div", {}, input), h("div", { className: "row" }, button("Make it", () => done(input.value.trim()), "main"), button("Back", () => done(""))));
      input.focus();
    });
    show(start || "").catch(() => show("")).catch((e) => { toast(e.message); closeSheet(); });
  });
}

// ---------- describing rules ----------
function kindsText(rule) {
  if (rule.kinds.includes("any")) return "every file";
  const parts = [...rule.kinds.map((k) => (k === "none" ? "files without an extension" : KINDS[k].toLowerCase())), ...rule.types.map((t) => `.${t}`)];
  return parts.length > 1 ? `${parts.slice(0, -1).join(", ")} and ${parts.at(-1)}` : parts[0] || "";
}
function describe(rule) {
  const from = rule.from.map((f) => leaf(f) || f).join(" and ");
  const layout = { flat: "", keep: ", keeping subfolders", month: ", in a folder per month", kind: ", in a folder per kind" }[rule.layout];
  const age = rule.olderDays ? ` older than ${count(rule.olderDays, "day")}` : "";
  if (rule.action === "bin") return `Put ${kindsText(rule)}${age} from ${from} in the bin`;
  return `${rule.action === "copy" ? "Copy" : "Move"} ${kindsText(rule)}${age} from ${from} to ${leaf(rule.to) || rule.to}${layout}`;
}
function scheduleText({ every, hours, time, days }) {
  return { off: "Runs when you press Preview", hours: `Every ${count(hours, "hour")}`, day: `Every day at ${time}`, week: `${[1, 2, 3, 4, 5, 6, 0].filter((d) => days.includes(d)).map((d) => DAYS[d]).join(", ")} at ${time}` }[every];
}
const starters = () => {
  const s = ui.info.starters;
  return [
    s.downloads && ["Sort Downloads by kind", { name: "Sort Downloads by kind", from: [s.downloads], to: s.downloads, kinds: ["any"], layout: "kind" }],
    s.pictures && ["File photos by month", { name: "Photos by month", from: [s.camera || s.downloads], to: s.pictures, kinds: ["pictures"], layout: "month" }],
    s.downloads && ["Clear old installers", { name: "Clear old installers", from: [s.downloads], kinds: ["installers"], olderDays: 30, action: "bin" }],
  ].filter(Boolean);
};

// ---------- frame ----------
async function refresh() { ui.state = await call("state"); }
async function go(view) { ui.view = view; ui.dirty = false; await render(); $("main").focus({ preventScroll: true }); window.scrollTo(0, 0); }
async function leave() { return !ui.dirty || ask("Leave without saving?", "The changes to this rule are not saved.", "Leave"); }
function frame() {
  document.body.dataset.vault = ui.vault;
  $("vaults").replaceChildren(...Object.entries(VAULTS).map(([id, name]) => {
    const open = ui.info.openVaults.includes(id);
    return h("button", { type: "button", role: "tab", "data-vault": id, "aria-selected": String(id === ui.vault), title: open ? "" : "Stays on the computer", onclick: act(async () => { if (!(await leave())) return; ui.vault = id; await go(ui.view === "history" ? "history" : "rules"); }) }, name);
  }));
  $("views").replaceChildren(...[["rules", "Rules"], ["history", "History"]].map(([id, name]) => button(name, act(async () => { if (await leave()) await go(id); }), "", { "aria-current": ui.view === id ? "page" : undefined })));
}
async function render() {
  frame();
  const main = $("main");
  if (!ui.info.openVaults.includes(ui.vault)) return main.replaceChildren(h("h2", {}, "Symbiote OS stays on the computer"), h("p", { className: "muted" }, "Remora carries Symbiote Colony and Work/Personal. Sort Symbiote OS files in Symbiote Leafcutter on the computer."));
  if (ui.view === "history") return renderHistory(main);
  await refresh();
  renderRules(main);
}

// ---------- rules ----------
function vaultBar() {
  const folder = ui.state.vaults[ui.vault];
  const pick = act(async () => { const path = await pickFolder(folder); if (path) { await call("vault", ui.vault, path); await render(); } });
  return h("section", { className: "box", "aria-label": "Vault folder" }, h("div", { className: "row" },
    h("div", { className: "grow" }, h("h3", {}, `${VAULTS[ui.vault]} folder`),
      folder ? h("p", { className: "path" }, short(folder)) : h("p", { className: "muted" }, "Not chosen yet. Once it is, no other vault's rule can reach into it without your approval.")),
    button(folder ? "Change" : "Choose folder", pick, folder ? "" : "main")));
}
function accessBar() {
  if (!ui.info.access) return null;
  return h("section", { className: "box" }, h("h3", {}, "Allow access to files"), h("p", {}, "Android asks you to turn on “All files access” before any app can sort folders. This app has no internet permission, so your files stay on the phone."), h("div", {}, button("Open the setting", act(() => call("askAccess")), "main")));
}
function renderRules(main) {
  const rules = ui.state.rules.filter((r) => r.vault === ui.vault);
  const access = accessBar();
  if (access) return main.replaceChildren(access);
  main.replaceChildren(
    vaultBar(),
    h("div", { className: "row" }, h("h2", { className: "grow" }, "Rules"), button("Import", act(importRules), "plain"), ui.state.rules.length > 0 && button("Export", act(async () => { if (await call("export")) toast("Rules saved to a file."); }), "plain"), button("New rule", () => edit(blank()), "main")),
    rules.length ? h("ul", { className: "list" }, rules.map(ruleCard)) : h("section", { className: "box" }, h("p", {}, starters().length ? "No rules in this vault yet. Start from one of these, or make your own." : "No rules in this vault yet. Press New rule to make the first one."), h("div", { className: "row" }, starters().map(([label, rule]) => button(label, () => edit({ ...blank(), ...rule }))))));
}
async function importRules() {
  const n = await call("import");
  if (n === null) return;
  await render();
  toast(n ? `${count(n, "rule")} added, with schedules off. Check their folders.` : "There were no rules for this device in that file.");
}
function ruleCard(rule) {
  const cross = rule.crossings.length > 0;
  return h("li", { className: `box${cross ? " wall" : ""}` },
    h("div", {}, cross && h("p", { className: "label" }, "Membrane"), h("h3", {}, rule.name), h("p", {}, describe(rule)), h("p", { className: "muted" }, cross ? `Crosses the Membrane into ${[...new Set(rule.crossings.map((c) => VAULTS[c.vault]))].join(" and ")}. It asks you every time.` : scheduleText(rule.schedule))),
    h("div", { className: "row" }, button("Preview", act(() => preview(rule)), "main", { "aria-label": `Preview ${rule.name}` }), button("Edit", () => edit(rule), "", { "aria-label": `Edit ${rule.name}` }),
      button("Duplicate", () => edit({ ...rule, id: "", name: `${rule.name} copy` }), "plain"),
      button("Delete rule", act(async () => { await call("remove", rule.id); await render(); toast(`Deleted “${rule.name}”.`, "Undo", act(async () => { await call("save", rule); await render(); })); }), "plain")));
}

// ---------- editor ----------
function edit(original) {
  ui.view = "edit";
  ui.dirty = false;
  const r = structuredClone(original);
  const touch = () => { ui.dirty = true; };
  const field = (label, control, hint) => h("label", {}, h("span", {}, label), control, hint && h("span", { className: "muted" }, hint));
  const pickOne = (key, options, target = r, after) => h("select", { onchange: (e) => { target[key] = e.target.value; touch(); after?.(); } }, Object.entries(options).map(([v, t]) => h("option", { value: v, selected: target[key] === v }, t)));
  const number = (key, factor = 1, target = r) => h("input", { type: "number", min: 0, step: "any", inputMode: "decimal", value: target[key] ? target[key] / factor : "", oninput: (e) => { target[key] = Math.round(Number(e.target.value) * factor) || 0; touch(); } });
  const lines = (key) => h("textarea", { value: r[key].join("\n"), oninput: (e) => { r[key] = e.target.value.split("\n"); touch(); }, spellcheck: false });
  const check = (label, on, change, className = "check") => h("label", { className }, h("input", { type: "checkbox", checked: on, onchange: (e) => { change(e.target.checked); touch(); } }), label);

  const sources = h("ul", { className: "list" });
  const drawSources = () => sources.replaceChildren(...r.from.map((f) => h("li", { className: "row" }, h("span", { className: "path grow" }, short(f)), button("Remove", () => { r.from = r.from.filter((x) => x !== f); touch(); drawSources(); }, "plain", { "aria-label": `Remove ${short(f)}` }))));
  const add = button("Add folder", act(async () => { const p = await pickFolder(r.from.at(-1) || ui.state.vaults[ui.vault]); if (p && !r.from.includes(p)) { r.from.push(p); touch(); drawSources(); } }));
  const goal = h("span", { className: "path grow" });
  const drawGoal = () => { goal.textContent = r.to ? short(r.to) : "No folder chosen"; };
  const where = h("div", { className: "two" });
  const target = h("div", { className: "row" }, h("span", {}, "Into"), goal, button("Choose folder", act(async () => { const p = await pickFolder(r.to || ui.state.vaults[ui.vault]); if (p) { r.to = p; touch(); drawGoal(); } })));
  const options = h("div", { className: "two" }, field("Arrange them", pickOne("layout", { flat: "All in that folder", kind: "A folder per kind", month: "A folder per month", keep: "Keep their subfolders" })), field("If the name is taken", pickOne("clash", { both: "Keep both, number the new one", skip: "Leave the new one where it is", replace: "Replace, old one goes to the bin" })));
  const drawAction = () => { target.hidden = options.hidden = r.action === "bin"; binNote.hidden = r.action !== "bin"; };
  const binNote = h("p", { className: "muted" }, "Files stay in the app's own bin for 30 days. You can put them back from History until then.");
  where.append(field("Do this", pickOne("action", { move: "Move", copy: "Copy", bin: "Put in the bin" }, r, drawAction)));

  const time = field("At", h("input", { type: "time", value: r.schedule.time, oninput: (e) => { r.schedule.time = e.target.value; touch(); } }));
  const hours = field("Hours between runs", number("hours", 1, r.schedule));
  const days = h("div", { className: "chips", role: "group", "aria-label": "Days" }, [1, 2, 3, 4, 5, 6, 0].map((d) => check(DAYS[d], r.schedule.days.includes(d), (on) => { r.schedule.days = on ? [...r.schedule.days, d] : r.schedule.days.filter((x) => x !== d); }, "chip")));
  const drawWhen = () => { const e = r.schedule.every; hours.hidden = e !== "hours"; time.hidden = !["day", "week"].includes(e); days.hidden = e !== "week"; autoNote.hidden = e === "off"; };
  const autoNote = h("p", { className: "muted" }, ui.info.autoNote);

  const save = act(async () => {
    await call("save", { ...r, vault: ui.vault });
    ui.dirty = false;
    await go("rules");
    toast("Rule saved. Preview it to see what it would do.");
  });
  const name = h("input", { value: r.name, maxLength: 80, oninput: (e) => { r.name = e.target.value; touch(); } });
  $("main").replaceChildren(
    h("h2", {}, original.id ? "Edit rule" : "New rule"),
    field("Name", name),
    h("fieldset", {}, h("legend", {}, "Look in"), sources, h("div", { className: "row" }, add, check("Subfolders too", r.deep, (on) => { r.deep = on; })), h("p", { className: "muted" }, "Links, unfinished downloads and folders under Git are always left alone.")),
    h("fieldset", {}, h("legend", {}, "For these files"),
      h("div", { className: "chips", role: "group", "aria-label": "Kinds of file" }, Object.entries(KINDS).map(([k, label]) => check(label, r.kinds.includes(k), (on) => { r.kinds = on ? [...r.kinds, k] : r.kinds.filter((x) => x !== k); }, "chip"))),
      field("Other extensions", h("input", { value: r.types.join(" "), placeholder: "gpx stl", oninput: (e) => { r.types = e.target.value.split(/[\s,]+/); touch(); } }), "Separate them with spaces."),
      h("details", { open: Boolean(r.only.length || r.skip.length || r.minSize || r.maxSize || r.olderDays || r.newerDays || r.hidden) }, h("summary", {}, "Narrow it by name, size or age"),
        h("div", { className: "two" }, field("Only names like", lines("only"), "One per line. * is any text, ? is one character."), field("Never names like", lines("skip"), "End with / to skip a whole folder.")),
        h("div", { className: "two" }, field("At least (MB)", number("minSize", 1e6)), field("At most (MB)", number("maxSize", 1e6)), field("Older than (days)", number("olderDays")), field("Newer than (days)", number("newerDays"))),
        check("Include hidden files", r.hidden, (on) => { r.hidden = on; }))),
    h("fieldset", {}, h("legend", {}, "Then"), where, target, options, binNote),
    h("fieldset", {}, h("legend", {}, "When"), h("div", { className: "two" }, field("Run", pickOne("every", { off: "Only when I say so", hours: "Every few hours", day: "Every day", week: "On chosen days" }, r.schedule, drawWhen)), hours, time), days, autoNote),
    h("div", { className: "row" }, button("Save rule", save, "main"), button("Preview", act(() => preview({ ...r, vault: ui.vault }, true))), button("Cancel", act(async () => { if (await leave()) await go("rules"); }), "plain")));
  drawSources(); drawGoal(); drawAction(); drawWhen(); frame();
  window.scrollTo(0, 0);
  if (!r.name) name.focus();
}

// ---------- preview and run ----------
const VERB = { move: "Move", copy: "Copy", bin: "Bin" };
async function preview(rule, draft = false) {
  const p = await call("preview", rule);
  const cross = p.crossings.length > 0;
  const names = [...new Set(p.crossings.map((c) => VAULTS[c.vault]))].join(" and ");
  const label = `${VERB[rule.action]} ${count(p.go, "file")}`;
  const run = button(cross ? `Approve crossing and ${label.toLowerCase()}` : label, act(async () => { await runPlan(p, cross); }), cross ? "gold" : "main");
  sheet(
    h("div", {}, h("h2", {}, p.total ? `${count(p.go, "file")}, ${size(p.bytes)}` : "Nothing to sort"), h("p", { className: "muted" }, p.total ? "Nothing has changed yet." : "No file in these folders fits the rule right now.")),
    cross && h("div", { className: "wall" }, h("p", { className: "label" }, "Membrane"), h("p", {}, `This rule belongs to ${VAULTS[rule.vault]} and reaches into ${names}. It only runs if you approve the crossing.`)),
    p.notes.length > 0 && h("div", { className: "muted" }, p.notes.map((n) => h("p", {}, n))),
    p.total > 0 && h("ul", { className: "files scroll" }, p.files.map((f) => h("li", { className: f.go ? "" : "no" }, h("div", { className: "grow" }, h("div", { className: "path" }, leaf(f.from)), h("div", { className: "path muted" }, f.go ? (rule.action === "bin" ? "to the bin" : `to ${short(f.to)}`) : "stays"), f.note && h("div", { className: "muted" }, f.note)), h("span", { className: "muted" }, size(f.size)))), p.total > p.files.length && h("li", { className: "muted" }, `and ${count(p.total - p.files.length, "more file")}`)),
    h("div", { className: "row" }, p.go > 0 && !draft && run, draft && p.go > 0 && h("span", { className: "muted" }, "Save the rule to run it."), button(p.go ? "Not now" : "Close", closeSheet)));
}
async function runPlan(p, cross) {
  const bar = h("progress", { max: p.total, value: 0, "aria-label": "Progress" });
  const now = h("p", { className: "path muted" });
  ui.progress = (e) => { bar.value = e.done; now.textContent = leaf(e.file); };
  sheet(h("div", {}, h("h2", {}, "Sorting")), h("div", {}, bar, now), h("div", { className: "row" }, button("Stop", () => call("stop"))));
  try {
    const run = await call("run", p.id, cross);
    closeSheet();
    await go("history");
    const { failed } = run.count;
    toast(`${result(run)}.${failed ? ` ${count(failed, "file")} could not be sorted; open the run to see why.` : ""}`, run.count.open ? "Undo" : "", () => undo(run.id));
  } catch (e) { closeSheet(); throw e; } finally { ui.progress = null; }
}
const result = ({ count: c }) => [c.moved && `Moved ${count(c.moved, "file")}`, c.copied && `Copied ${count(c.copied, "file")}`, c.binned && `Put ${count(c.binned, "file")} in the bin`].filter(Boolean).join(", ") || "No files changed";

// ---------- history ----------
async function undo(id, only) {
  try {
    const done = await call("undo", id, only || null);
    await render();
    toast(done.left.length ? `${count(done.back, "file")} put back. ${count(done.left.length, "file")} left alone: ${done.left[0].note.toLowerCase()}.` : `${count(done.back, "file")} put back.`);
  } catch (e) { toast(e.message); }
}
async function renderHistory(main) {
  const runs = (await call("runs")).filter((r) => r.vault === ui.vault);
  main.replaceChildren(h("h2", {}, "History"), runs.length ? h("ul", { className: "list" }, runs.map((run) => {
    const c = run.count;
    const list = h("ul", { className: "files" });
    const more = h("details", { ontoggle: async () => { if (more.open && !list.childElementCount) list.replaceChildren(...(await call("files", run.id)).map((f, i) => fileRow(run, f, i))); } }, h("summary", {}, "Files"), list);
    return h("li", { className: `box${run.crossed ? " wall" : ""}` },
      h("div", { className: "row" }, h("div", { className: "grow" }, h("h3", {}, run.name), h("p", {}, result(run) + (c.bytes ? ` (${size(c.bytes)})` : "")), h("p", { className: "muted" }, [when(run.started), run.auto && "by schedule", run.crossed && "crossed the Membrane", c.failed && `${c.failed} failed`, c.skipped && `${c.skipped} skipped`, c.undone && `${c.undone} put back`].filter(Boolean).join(" · "))),
        c.open > 0 && button("Undo", act(() => undo(run.id)), "", { "aria-label": `Undo ${run.name}, ${when(run.started)}` })), more);
  })) : h("p", { className: "muted" }, "Nothing has run in this vault yet. Every run is listed here, and you can undo it."));
}
function fileRow(run, f, i) {
  const state = f.undone ? "Put back" : f.undoNote || f.note || "";
  const open = ["moved", "copied", "binned"].includes(f.status) && !f.undone;
  return h("li", {}, h("div", { className: "grow" }, h("div", { className: "path" }, short(f.from)), h("div", { className: "path muted" }, { moved: `moved to ${short(f.to)}`, copied: `copied to ${short(f.to)}`, binned: "in the bin", skipped: "left where it was", failed: "not sorted" }[f.status]), state && h("div", { className: "muted" }, state)), open && button("Put back", act(() => undo(run.id, [i])), "", { "aria-label": `Put back ${leaf(f.from)}` }));
}

// ---------- start ----------
shell.on((event) => {
  if (event.kind === "progress") ui.progress?.(event);
  if (event.kind === "back") { if ($("sheet").open) closeSheet(); else if (ui.view !== "rules") act(async () => { if (await leave()) await go("rules"); })(); else call("exit"); }
  if (event.kind === "resume") act(async () => { ui.info = await call("info"); if (ui.view === "rules") await render(); })();
});
act(async () => {
  ui.info = await call("info");
  await refresh();
  if (!ui.info.openVaults.includes(ui.vault)) ui.vault = ui.info.openVaults[0];
  await render();
})();
