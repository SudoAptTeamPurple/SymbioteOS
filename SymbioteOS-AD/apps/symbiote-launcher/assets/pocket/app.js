const KEY = "symbiote-pocket-v1";
const screen = document.querySelector("#screen");
const chip = document.querySelector("#status-chip");
const dialog = document.querySelector("#approve-dialog");
const approveTitle = document.querySelector("#approve-title");
const approveBody = document.querySelector("#approve-body");

const demoNotes = [
  {
    path: "Projects/Symbiote Nucleus.md",
    title: "Symbiote Nucleus",
    content: "# Symbiote Nucleus\n\nLocal-first mission workspace.\n\n## Principles\n- Plan before acting\n- Approve before side effects\n- Artifacts stay local\n\nSee [[Vault Research]] and [[Weekly Review]].",
  },
  {
    path: "Notes/Vault Research.md",
    title: "Vault Research",
    content: "# Vault Research\n\nScoped, read-first vault access. Markdown only.\n\n- Deny `Archives/`\n- Deny dotfolders\n- Mind map from headings + wikilinks",
  },
  {
    path: "Clipper/Inbox/Weekly Review.md",
    title: "Weekly Review",
    content: "# Weekly Review\n\n## Plan\n- Review trackers\n- Check backups\n\n## Notes\nCapture anything that needs a desktop mission.",
  },
];

const state = {
  tab: "notes",
  notes: demoNotes.slice(),
  missions: [
    { id: "m1", title: "Check backup", goal: "Verify the monthly restore sample", status: "planned", steps: [
      { id: "s1", title: "List backup files", done: false },
      { id: "s2", title: "Restore one test note", done: false },
    ] },
  ],
  schedule: [
    { id: "c1", name: "Weekly review", when: "Sun 18:00", model: "claude", status: "paused" },
  ],
  activeNote: null,
  noteMode: "preview",
  search: "",
  demo: true,
  vaultLabel: "Demo vault",
};

function load() {
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return;
    const saved = JSON.parse(raw);
    Object.assign(state, saved);
    state.tab = "notes";
    state.activeNote = null;
  } catch (error) {
    console.warn("Could not load Pocket state", error);
  }
}

function save() {
  localStorage.setItem(KEY, JSON.stringify({
    notes: state.notes,
    missions: state.missions,
    schedule: state.schedule,
    demo: state.demo,
    vaultLabel: state.vaultLabel,
  }));
}

function esc(value) {
  return String(value ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
}

function markdown(text) {
  let out = esc(text || "");
  out = out.replace(/```([\s\S]*?)```/g, (_m, code) => `<pre><code>${code.trim()}</code></pre>`);
  out = out.replace(/`([^`]+)`/g, "<code>$1</code>");
  out = out.replace(/^### (.+)$/gm, "<h3>$1</h3>");
  out = out.replace(/^## (.+)$/gm, "<h2>$1</h2>");
  out = out.replace(/^# (.+)$/gm, "<h1>$1</h1>");
  out = out.replace(/\[\[([^\]]+)\]\]/g, '<a href="#" data-wiki="$1">$1</a>');
  out = out.replace(/\[([^\]]+)\]\((https?:\/\/[^)]+)\)/g, '<a href="$2" target="_blank" rel="noreferrer">$1</a>');
  out = out.replace(/\*\*([^*]+)\*\*/g, "<strong>$1</strong>");
  out = out.replace(/(^|\n)> (.+)/g, "$1<blockquote>$2</blockquote>");
  out = out.split("\n").map((line) => /^<(h\d|pre|blockquote|ul|li)/.test(line) ? line : (line === "" ? "" : `<p>${line}</p>`)).join("");
  return out;
}

function mindmap(text) {
  const title = (text.match(/^# (.+)$/m) || [])[1] || "Untitled";
  const headings = [...text.matchAll(/^#{2,4} (.+)$/gm)].map((m) => m[1].trim());
  const links = [...text.matchAll(/\[\[([^\]]+)\]\]/g)].map((m) => m[1].trim());
  return `<div class="mindmap">
    <div class="map-node center">${esc(title)}</div>
    ${headings.slice(0, 12).map((h) => `<div class="map-node child">${esc(h)}</div>`).join("")}
    ${links.slice(0, 12).map((l) => `<div class="map-node child">[[${esc(l)}]]</div>`).join("")}
  </div>`;
}

function approve(title, body) {
  approveTitle.textContent = title;
  approveBody.textContent = body;
  dialog.showModal();
  return new Promise((resolve) => {
    const done = (value) => {
      dialog.close();
      resolve(value);
    };
    document.querySelector("#approve-cancel").onclick = () => done(false);
    document.querySelector("#approve-ok").onclick = () => done(true);
  });
}

let toastTimer;
function toast(message) {
  document.querySelector(".toast")?.remove();
  const el = document.createElement("div");
  el.className = "toast";
  el.textContent = message;
  document.body.append(el);
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.remove(), 2600);
}

function updateChip() {
  chip.textContent = state.demo ? "DEMO · OFFLINE" : `${state.notes.filter((n) => !n.hidden).length} NOTES · LOCAL`;
  chip.classList.toggle("live", !state.demo);
}

function renderNotes() {
  const q = state.search.trim().toLowerCase();
  const notes = state.notes.filter((n) => !n.hidden && (!q || `${n.path} ${n.content}`.toLowerCase().includes(q)));
  const active = state.notes.find((n) => n.path === state.activeNote);
  screen.innerHTML = `
    <div class="eyebrow">VAULT · READ FIRST</div>
    <h1>${esc(state.vaultLabel)}</h1>
    <div class="search"><input id="note-search" placeholder="Search notes" value="${esc(state.search)}"></div>
    <div class="card soft hint">Browse Markdown from a Syncthing-synced folder. Writes stay local until you export them.</div>
    <div class="list">${notes.length ? notes.map((n) => `
      <button class="list-item ${n.path === state.activeNote ? "active" : ""}" data-note="${esc(n.path)}">
        <span><span class="title">${esc(n.title || n.path.split("/").pop())}</span><span class="sub">${esc(n.path)}</span></span>
        <span class="badge">MD</span>
      </button>`).join("") : `<div class="card hint">No notes match this search.</div>`}</div>
    ${active ? `<div class="card" style="margin-top:14px;">
      <div class="row" style="justify-content:space-between;">
        <strong>${esc(active.title || active.path)}</strong>
        <div class="row">
          <button class="action" id="note-preview">Preview</button>
          <button class="action ghost" id="note-source">Source</button>
          <button class="action ghost" id="note-export">Export .md</button>
        </div>
      </div>
      <div class="sub muted mono" style="margin:6px 0 12px;">${esc(active.path)}</div>
      ${state.noteMode === "source" ? `<textarea rows="12" id="note-editor">${esc(active.content)}</textarea>` : `<div class="markdown">${markdown(active.content)}</div>`}
      <div style="margin-top:14px;"><div class="eyebrow">MIND MAP</div>${mindmap(active.content)}</div>
    </div>` : ""}`;
  document.querySelector("#note-search").addEventListener("input", (e) => {
    state.search = e.target.value;
    renderNotes();
    document.querySelector("#note-search").focus();
  });
  screen.querySelectorAll("[data-note]").forEach((btn) => btn.addEventListener("click", () => {
    state.activeNote = btn.dataset.note;
    renderNotes();
  }));
  if (active) {
    document.querySelector("#note-preview")?.addEventListener("click", () => { state.noteMode = "preview"; renderNotes(); });
    document.querySelector("#note-source")?.addEventListener("click", () => { state.noteMode = "source"; renderNotes(); });
    document.querySelector("#note-editor")?.addEventListener("change", async (e) => {
      const ok = await approve("Update local note?", `This changes the in-app copy of ${active.path}. Nothing is written to disk until you export it.`);
      if (!ok) { renderNotes(); return; }
      active.content = e.target.value;
      active.title = (active.content.match(/^# (.+)$/m) || [])[1] || active.title;
      state.demo = false;
      save();
      toast("Local note updated");
      renderNotes();
    });
    document.querySelector("#note-export")?.addEventListener("click", () => download(`${active.path.split("/").pop()}`, active.content, "text/markdown"));
  }
}

function renderMissions() {
  screen.innerHTML = `
    <div class="eyebrow">HERMES-STYLE</div>
    <h1>Missions</h1>
    <div class="card soft hint">Plan → act → observe → approve. Mobile is a lightweight view; heavy runs stay on the desktop.</div>
    <div class="card">
      <label class="label">New mission</label>
      <div class="row"><input class="grow" id="mission-title" placeholder="Mission title"><button class="primary" id="mission-add">Add</button></div>
    </div>
    <div class="list">${state.missions.map((m) => `
      <div class="card">
        <div class="row" style="justify-content:space-between;"><strong>${esc(m.title)}</strong><span class="badge ${m.status === "done" ? "ok" : "warn"}">${esc(m.status)}</span></div>
        <div class="muted" style="font-size:13px;margin:5px 0 10px;">${esc(m.goal || "No goal")}</div>
        ${m.steps.map((s) => `<div class="step ${s.done ? "done" : ""}"><button data-step="${esc(m.id)}:${esc(s.id)}">${s.done ? "✓" : "○"}</button><span class="grow">${esc(s.title)}</span></div>`).join("")}
        <div class="row" style="margin-top:10px;"><input class="grow" data-step-input="${esc(m.id)}" placeholder="Add a step"><button class="action" data-step-add="${esc(m.id)}">＋</button></div>
      </div>`).join("") || `<div class="card hint">No missions yet.</div>`}</div>`;
  document.querySelector("#mission-add").addEventListener("click", () => {
    const input = document.querySelector("#mission-title");
    const title = input.value.trim();
    if (!title) return;
    state.missions.unshift({ id: `m${Date.now()}`, title, goal: "", status: "planned", steps: [] });
    state.demo = false; save(); renderMissions(); toast("Mission added");
  });
  screen.querySelectorAll("[data-step]").forEach((b) => b.addEventListener("click", () => {
    const [mid, sid] = b.dataset.step.split(":");
    const step = state.missions.find((m) => m.id === mid)?.steps.find((s) => s.id === sid);
    if (step) { step.done = !step.done; save(); renderMissions(); }
  }));
  screen.querySelectorAll("[data-step-add]").forEach((b) => b.addEventListener("click", async () => {
    const mid = b.dataset.stepAdd;
    const input = screen.querySelector(`[data-step-input="${mid}"]`);
    const title = input.value.trim();
    if (!title) return;
    const ok = await approve("Add plan step?", `Add "${title}" to this mission? Mobile changes stay local until synced.`);
    if (!ok) return;
    const mission = state.missions.find((m) => m.id === mid);
    mission.steps.push({ id: `s${Date.now()}`, title, done: false });
    state.demo = false; save(); renderMissions();
  }));
}

function renderCapture() {
  screen.innerHTML = `
    <div class="eyebrow">CAPTURE · APPROVAL GATED</div>
    <h1>Quick capture</h1>
    <div class="card">
      <label class="label">Title</label><input id="capture-title" placeholder="Note title">
      <label class="label" style="margin-top:10px;">Folder</label>
      <select id="capture-folder"><option>Clipper/Inbox</option><option>Notes</option><option>Projects</option></select>
      <label class="label" style="margin-top:10px;">Markdown</label><textarea id="capture-body" rows="7" placeholder="# Title\n\nWrite a short note..."></textarea>
      <div class="row" style="margin-top:10px;"><button class="primary grow" id="capture-save">Create local capture</button></div>
    </div>
    <div class="card soft hint">Only these folders are allowed. Archives, dotfolders and secrets are never touched. Creating a capture asks for approval, like the desktop app.</div>
    <div class="eyebrow">ARTIFACT CARDS</div>
    <div class="list">${state.notes.filter((n) => n.path.startsWith("Clipper/Inbox/")).slice(-5).reverse().map((n) => `
      <div class="card"><strong>${esc(n.title || n.path)}</strong><div class="muted" style="font-size:12px;">${esc(n.path)} · local</div></div>`).join("") || `<div class="card hint">No captures yet.</div>`}</div>`;
  document.querySelector("#capture-save").addEventListener("click", async () => {
    const title = document.querySelector("#capture-title").value.trim();
    const folder = document.querySelector("#capture-folder").value;
    const body = document.querySelector("#capture-body").value.trim();
    if (!title && !body) { toast("Add a title or some text"); return; }
    const noteTitle = title || (body.match(/^# (.+)$/m) || [])[1] || "Untitled capture";
    const ok = await approve("Create local capture?", `${folder}/${noteTitle}.md\n\nIt is stored in this app only. Export or sync it when you are ready.`);
    if (!ok) return;
    state.notes.push({ path: `${folder}/${noteTitle}.md`, title: noteTitle, content: body || `# ${noteTitle}\n` });
    state.demo = false; save(); renderCapture(); toast("Capture saved locally");
  });
}

function renderSchedule() {
  screen.innerHTML = `
    <div class="eyebrow">SCHEDULE · MARKERS ONLY</div>
    <h1>Schedule</h1>
    <div class="card soft hint">Nothing runs automatically on the phone. Statuses are local markers; real cron/systemd stays a desktop decision.</div>
    <div class="card">
      <div class="row"><input class="grow" id="schedule-name" placeholder="Schedule name"><input id="schedule-when" placeholder="Sun 18:00" style="max-width:130px"></div>
      <div class="row" style="margin-top:8px;"><button class="primary" id="schedule-add">Add marker</button></div>
    </div>
    <div class="list">${state.schedule.map((s) => `
      <div class="card row" style="justify-content:space-between;"><span><strong>${esc(s.name)}</strong><div class="muted" style="font-size:12px;">${esc(s.when)} · ${esc(s.model)}</div></span><button class="action ${s.status === "active" ? "warn" : ""}" data-schedule="${esc(s.id)}">${esc(s.status)}</button></div>`).join("") || `<div class="card hint">No schedules yet.</div>`}</div>`;
  document.querySelector("#schedule-add").addEventListener("click", () => {
    const name = document.querySelector("#schedule-name").value.trim();
    if (!name) return;
    state.schedule.push({ id: `c${Date.now()}`, name, when: document.querySelector("#schedule-when").value.trim() || "unscheduled", model: "claude", status: "paused" });
    state.demo = false; save(); renderSchedule();
  });
  screen.querySelectorAll("[data-schedule]").forEach((b) => b.addEventListener("click", async () => {
    const item = state.schedule.find((s) => s.id === b.dataset.schedule);
    if (!item) return;
    if (item.status !== "active") {
      const ok = await approve("Activate local marker?", `${item.name} will be marked active in this app only. No job is installed and no model runs automatically.`);
      if (!ok) return;
      item.status = "active";
    } else item.status = "paused";
    save(); renderSchedule();
  }));
}

function download(filename, content, type = "application/json") {
  // Inside the ToxinOS launcher a page can't save a download itself, so it hands the file to Android,
  // which asks where to save it.
  if (window.ToxinPocket && typeof window.ToxinPocket.save === "function") {
    window.ToxinPocket.save(String(filename), String(content), String(type));
    return;
  }
  const url = URL.createObjectURL(new Blob([content], { type }));
  const a = document.createElement("a");
  a.href = url; a.download = filename; a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function renderSettings() {
  screen.innerHTML = `
    <div class="eyebrow">SETTINGS · LOCAL</div>
    <h1>Pocket settings</h1>
    <div class="card">
      <strong>Syncthing vault import</strong>
      <p class="hint">Choose the Markdown files in your Syncthing-synced vault folder. Nothing leaves the device.</p>
      <input type="file" id="folder-import" webkitdirectory directory multiple>
      <p class="hint" style="margin-top:8px;">Fallback: <input type="file" id="files-import" multiple accept=".md,.markdown,.txt"></p>
    </div>
    <div class="card">
      <strong>Pocket state</strong>
      <p class="hint">Notes, missions and schedule markers as one JSON file. Keep it in the Syncthing folder if you want them to follow you.</p>
      <div class="row"><button class="primary grow" id="state-export">Export JSON</button><button class="ghost grow" id="state-import-button">Import JSON</button></div>
      <input type="file" id="state-import" accept="application/json,.json" class="hidden">
    </div>
    <div class="card">
      <strong>Claude BYOK</strong>
      <p class="hint">Optional, later. No API key is stored in this web app or vault. Use Claude on the desktop for model runs.</p>
      <span class="badge warn">DEFERRED</span>
    </div>
    <div class="card soft hint">Reference pattern: Claude Duet / Covo-style approval cards, artifact cards and status chips — adapted to a personal/work vault companion. No affiliation with Anthropic.</div>`;
  document.querySelector("#state-export").addEventListener("click", () => download("symbiote-pocket.json", JSON.stringify({
    notes: state.notes, missions: state.missions, schedule: state.schedule, vaultLabel: state.vaultLabel, exportedAt: new Date().toISOString(),
  }, null, 2)));
  document.querySelector("#state-import-button").addEventListener("click", () => document.querySelector("#state-import").click());
  document.querySelector("#state-import").addEventListener("change", async (e) => {
    const file = e.target.files[0];
    if (!file) return;
    const ok = await approve("Import Pocket state?", `Replace the local notes/missions/schedule with ${file.name}? Export first if you want a copy.`);
    if (!ok) return;
    try {
      const data = JSON.parse(await file.text());
      if (!Array.isArray(data.notes)) throw new Error("No notes array found.");
      state.notes = data.notes;
      state.missions = Array.isArray(data.missions) ? data.missions : [];
      state.schedule = Array.isArray(data.schedule) ? data.schedule : [];
      state.vaultLabel = data.vaultLabel || "Imported vault";
      state.demo = false; state.activeNote = null; save(); render(); toast("Pocket state imported");
    } catch (error) { toast(`Import failed: ${error.message}`); }
  });
  const importFiles = async (files) => {
    const md = [...files].filter((f) => /\.(md|markdown|txt)$/i.test(f.name));
    if (!md.length) { toast("No Markdown files found"); return; }
    const ok = await approve("Import vault Markdown?", `Read ${md.length} Markdown file(s) into this app? Archives and dotfolders will be skipped.`);
    if (!ok) return;
    const notes = [];
    for (const file of md) {
      const path = (file.webkitRelativePath || file.name).replace(/^[^/]+\//, "");
      const parts = path.split("/");
      if (parts.some((p) => p.startsWith(".") || p === "Archives")) continue;
      if (file.size > 2 * 1024 * 1024) continue;
      const content = await file.text();
      const note = { path, title: (content.match(/^# (.+)$/m) || [])[1] || file.name.replace(/\.md$/i, ""), content };
      // soul.md is kept with the vault but not listed.
      if (/(^|\/)soul\.md$/i.test(path)) note.hidden = true;
      notes.push(note);
    }
    if (!notes.length) { toast("No allowed Markdown files found"); return; }
    state.notes = notes; state.demo = false; state.activeNote = null; save(); render(); toast(`${notes.filter((n) => !n.hidden).length} notes imported`);
  };
  document.querySelector("#folder-import").addEventListener("change", (e) => importFiles(e.target.files));
  document.querySelector("#files-import").addEventListener("change", (e) => importFiles(e.target.files));
}

function render() {
  updateChip();
  document.querySelectorAll(".tab").forEach((b) => b.classList.toggle("active", b.dataset.tab === state.tab));
  ({ notes: renderNotes, missions: renderMissions, capture: renderCapture, schedule: renderSchedule, settings: renderSettings })[state.tab]();
}

document.querySelectorAll(".tab").forEach((b) => b.addEventListener("click", () => {
  state.tab = b.dataset.tab;
  render();
}));

screen.addEventListener("click", (e) => {
  const link = e.target.closest("[data-wiki]");
  if (!link) return;
  e.preventDefault();
  const name = link.dataset.wiki.toLowerCase();
  const note = state.notes.find((n) => !n.hidden && (n.title.toLowerCase() === name || n.path.toLowerCase().endsWith(`${name}.md`)));
  if (note) { state.activeNote = note.path; state.noteMode = "preview"; renderNotes(); }
  else toast(`Note not imported: ${link.dataset.wiki}`);
});

if ("serviceWorker" in navigator && location.protocol !== "file:") {
  navigator.serviceWorker.register("sw.js").catch(() => {});
}

load();
render();
