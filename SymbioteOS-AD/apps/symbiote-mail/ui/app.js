"use strict";
const $ = (id) => document.getElementById(id);
/** Makes an element. Text always goes in as text, so nothing from an email can become part of the page. */
function el(tag, props = {}, ...kids) {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) {
    if (v === undefined || v === null || v === false) continue;
    if (k === "on") for (const [n, f] of Object.entries(v)) e.addEventListener(n, f);
    else if (k === "class") e.className = v;
    else if (k in e && k !== "list") e[k] = v; else e.setAttribute(k, v === true ? "" : v);
  }
  e.append(...kids.flat().filter((x) => x !== null && x !== undefined && x !== false && x !== ""));
  return e;
}
const button = (label, press, props = {}) => el("button", { type: "button", ...props, on: { click: press } }, ...[label].flat());
const iconButton = (name, label, press, props = {}) => button(icon(name), press, { class: "plain icon", "aria-label": label, ...props });

const S = { accounts: [], account: null, folders: {}, path: "INBOX", filter: "all", words: "", searching: false, items: [], more: false, before: 0, validity: 0, open: null, draft: null, screen: "", from: "list", ask: 0 };
const me = () => S.accounts.find((a) => a.id === S.account);
const ROLES = { inbox: "Inbox", sent: "Sent", drafts: "Drafts", archive: "Archive", junk: "Spam", trash: "Trash", all: "All mail", flagged: "Starred" };
const ORDER = Object.keys(ROLES);
const VAULTS = { work: "Work/Personal", colony: "Symbiote Colony" };
const FILTERS = [["all", "All", {}], ["unread", "Unread", { unread: true }], ["starred", "Starred", { starred: true }], ["week", "Last 7 days", { days: 7 }]];
const RISKY = /\.(exe|msi|bat|cmd|com|scr|ps1|vbs|jse?|wsf|jar|sh|bash|run|bin|appimage|deb|rpm|apk|xapk|desktop|py|pl|rb|php|html?|xhtml|svg|iso|img|dmg|docm|xlsm|pptm|lnk|reg|hta)$/i;

const code = (e) => /^([A-Z]+): /.exec(e.message)?.[1] || "";
const words = (e) => e.message.replace(/^[A-Z]+: /, "");
const name = (p) => p?.name || p?.addr || "Unknown sender";
const full = (list) => list.map((p) => (p.name ? `${p.name} <${p.addr}>` : p.addr)).join(", ");
const size = (n) => (n > 1048576 ? `${(n / 1048576).toFixed(1)} MB` : `${Math.max(1, Math.round(n / 1024))} KB`);
const when = (t) => {
  if (!t) return "";
  const d = new Date(t), n = new Date();
  if (d.toDateString() === n.toDateString()) return d.toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });
  return d.toLocaleDateString([], { month: "short", day: "numeric", year: d.getFullYear() === n.getFullYear() ? undefined : "numeric" });
};
const folderName = (path) => { const f = (S.folders[S.account] || []).find((x) => x.path === path); return f ? ROLES[f.role] || f.name : path === "INBOX" ? "Inbox" : path; };

let toastTimer, toastAt = 0;
function toast(text, act) {
  clearTimeout(toastTimer);
  toastAt = Date.now();
  $("toast").replaceChildren(...(text ? [el("span", {}, text), act ? button(act[0], () => { toast(""); act[1](); }, { class: "plain" }) : ""].filter(Boolean) : []));
  if (text) toastTimer = setTimeout(() => toast(""), act ? 7000 : 4000);
}
function sheet(title, body, foot = [], menu = false) {
  const d = $("sheet");
  d.replaceChildren(el("div", { class: menu ? "body menu" : "body" }, title ? el("h2", { id: "sheetTitle" }, title) : "", ...body), foot.length ? el("div", { class: "foot" }, ...foot) : "");
  if (!d.open) d.showModal();
  d.scrollTop = 0;
}
const closeSheet = () => $("sheet").open && $("sheet").close();
$("sheet").addEventListener("click", (e) => { if (e.target === $("sheet") && !$("sheet").dataset.busy) closeSheet(); });
$("sheet").addEventListener("cancel", (e) => { if ($("sheet").dataset.busy) e.preventDefault(); });
/** Runs one thing for a button, shows that it is busy, and tells what went wrong. */
async function busy(b, label, job, wrong = (e) => toast(words(e))) {
  const was = [...b.childNodes];
  b.disabled = true;
  if (label) b.replaceChildren(label);
  try { return await job(); } catch (e) { wrong(e); } finally { b.disabled = false; if (label) b.replaceChildren(...was); }
}

function go(screen, top, body, { fab = null, tabs = true, tab = "mail", vault = me()?.vault || "" } = {}) {
  S.screen = screen;
  S.ask++;
  if (Date.now() - toastAt > 300) toast(""); // an old notice belongs to the screen before
  document.body.dataset.vault = vault;
  $("top").replaceChildren(...top);
  $("main").replaceChildren(...[body].flat());
  $("main").scrollTop = 0;
  $("new").hidden = !fab;
  if (fab) { $("new").replaceChildren(icon(fab[0]), fab[1]); $("new").onclick = fab[2]; }
  $("tabs").hidden = !tabs;
  for (const b of $("tabs").children) if (b.dataset.tab === tab) b.setAttribute("aria-current", "page"); else b.removeAttribute("aria-current");
}
const title = (text, small) => el("div", { class: "name" }, el("h1", { class: "cut" }, text), small ? el("small", { class: "cut" }, small) : "");

// ---------- the list ----------
function list(fresh = true) {
  const a = me();
  if (!a) return welcome();
  const search = el("input", { type: "search", placeholder: "Sender or subject", "aria-label": "Search sender or subject", value: S.words, autocomplete: "off", enterKeyHint: "search" });
  search.addEventListener("keydown", (e) => { if (e.key === "Enter") { S.words = search.value.trim(); search.blur(); load(); } });
  const top = S.searching
    ? [iconButton("back", "Close search", () => { S.searching = false; const had = S.words; S.words = ""; list(!!had); }), el("div", { class: "name" }, search)]
    : [iconButton("menu", "Accounts and folders", boxes), title(folderName(S.path), a.user), iconButton("search", "Search", () => { S.searching = true; list(false); $("top").querySelector("input").focus(); }), iconButton("refresh", "Refresh", () => load())];
  const chips = el("div", { class: "chips", role: "group", "aria-label": "Show" }, FILTERS.map(([id, label]) => button(label, () => { S.filter = id; list(); }, { "aria-pressed": String(S.filter === id) })));
  go("list", top, [chips, el("div", { id: "mail" })], { fab: ["drafts", "Write", () => write(S.draft?.typed ? S.draft : {})] });
  if (fresh) load(); else drawList();
}
async function load(older = false) {
  const ask = ++S.ask, account = S.account, box = $("mail");
  if (!older) { S.items = []; S.more = false; box?.replaceChildren(el("p", { class: "empty muted" }, "Loading…")); }
  try {
    const filter = { ...FILTERS.find((f) => f[0] === S.filter)[2], words: S.words };
    const r = await phone("list", account, S.path, older ? S.before : 0, filter);
    if (ask !== S.ask) return;
    const have = new Set(S.items.map((m) => m.uid));
    S.items = S.items.concat(r.items.filter((m) => !have.has(m.uid)));
    Object.assign(S, { more: r.more, before: r.before, validity: r.validity });
    drawList();
    if (!S.folders[account]) phone("folders", account).then((f) => { S.folders[account] = f; }, () => {});
  } catch (e) {
    if (ask !== S.ask) return;
    if (older) return toast(words(e), ["Try again", () => load(true)]);
    box?.replaceChildren(problem(e, () => load()));
  }
}
function problem(e, again) {
  const settings = ["LOGIN", "CERT", "TAILNET", "SECURE"].includes(code(e));
  return el("div", { class: "empty" }, el("h2", {}, code(e) === "REACH" ? "No connection" : "That did not work"), el("p", {}, words(e)),
    el("div", { class: "row" }, button("Try again", again, { class: "main" }), settings || code(e) === "REACH" ? button("Account settings", () => setup(me())) : ""));
}
function drawList() {
  const box = $("mail");
  if (!box) return;
  const out = ["sent", "drafts"].includes((S.folders[S.account] || []).find((f) => f.path === S.path)?.role);
  if (!S.items.length) {
    const plain = S.filter === "all" && !S.words;
    return box.replaceChildren(el("div", { class: "empty" }, el("h2", {}, plain ? "Nothing here" : "No matches"), el("p", { class: "muted" }, plain ? "This folder is empty." : "No mail in this folder fits. Try another folder or filter.")));
  }
  box.replaceChildren(el("ul", { class: "list" }, S.items.map((m) => {
    const who = out ? m.to : m.from, shown = out ? `To ${who.map(name).join(", ") || "nobody"}` : name(who[0]);
    return el("li", {}, el("button", { type: "button", class: m.seen ? "mail" : "mail new", on: { click: () => read(m) } },
      el("span", { class: "face", "aria-hidden": "true" }, (name(who[0]).match(/[\p{L}\p{N}]/u)?.[0] || "?").toUpperCase()),
      el("span", { class: "grow" }, el("span", { class: "who cut", style: "display:block" }, m.seen ? "" : el("span", { hidden: true }, "Unread. "), shown), el("span", { class: "what cut", style: "display:block" }, m.subject || "(no subject)")),
      el("span", { class: "side" }, el("time", {}, when(m.date)), m.starred ? icon("flagged", 16) : "")));
  }), S.more ? el("li", { class: "pad" }, button("Show older", (e) => busy(e.currentTarget, "Loading…", () => load(true)))) : ""));
}

// ---------- accounts and folders ----------
function boxes() {
  const part = (a) => {
    const rows = el("div", { style: "display:block;padding:0" });
    const draw = () => {
      const all = [...(S.folders[a.id] || [{ path: "INBOX", name: "Inbox", role: "inbox" }])].sort((x, y) => (ORDER.indexOf(x.role) + 1 || 99) - (ORDER.indexOf(y.role) + 1 || 99) || x.path.localeCompare(y.path));
      rows.replaceChildren(...all.map((f) => button([icon(f.role || "folder"), el("span", { class: "cut" }, ROLES[f.role] || f.path)], () => { Object.assign(S, { account: a.id, path: f.path, filter: "all", words: "", searching: false }); list(); },
        { class: "box", "aria-current": a.id === S.account && f.path === S.path ? "page" : null })));
    };
    draw();
    phone("folders", a.id).then((f) => { S.folders[a.id] = f; if (rows.isConnected) draw(); }, (e) => { if (rows.isConnected && !S.folders[a.id]) rows.append(el("p", { class: "small muted", style: "padding:4px 12px" }, words(e))); });
    return el("section", { "data-vault": a.vault }, el("div", {}, el("div", { class: "grow" }, el("h2", {}, a.user), el("p", { class: "small muted" }, VAULTS[a.vault])), iconButton("settings", `Settings for ${a.user}`, () => setup(a))), rows);
  };
  go("boxes", [iconButton("back", "Back to mail", () => list(false)), title("Accounts and folders")], el("div", { class: "boxes" }, S.accounts.map(part), el("div", { class: "pad" }, button([icon("add"), "Add an account"], () => address()))));
}

// ---------- reading ----------
async function read(m) {
  const a = me(), at = { account: S.account, path: S.path, validity: S.validity, uid: m.uid };
  S.scroll = $("main").scrollTop;
  S.open = m;
  const back = iconButton("back", "Back to the list", leave);
  go("read", [back, title("")], el("p", { class: "empty muted" }, "Opening…"), { tabs: false });
  const ask = S.ask;
  let full;
  try { full = await phone("get", at.account, at.path, at.validity, at.uid); }
  catch (e) { if (ask === S.ask) $("main").replaceChildren(problem(e, () => read(m))); return; }
  if (ask !== S.ask) return;
  S.letter = full;
  const role = (S.folders[S.account] || []).find((f) => f.path === S.path)?.role || (S.path === "INBOX" ? "inbox" : "");
  const change = async (what, said) => { await phone("change", at.account, at.path, at.validity, [at.uid], what); if (said) { S.items = S.items.filter((x) => x.uid !== m.uid); leave(); toast(said); } };
  const move = (what, said) => (e) => busy(e.currentTarget, null, () => change(what, said));
  const more = () => sheet("", [
    button([icon("reply"), "Reply to all"], () => { closeSheet(); write(answer(full, true)); }, { class: "box" }),
    button([icon("sent"), "Forward"], () => { closeSheet(); write(forward(full)); }, { class: "box" }),
    a.change && button([icon("unread"), "Mark as unread"], () => { closeSheet(); change("unread").then(() => { m.seen = false; leave(); }, (e) => toast(words(e))); }, { class: "box" }),
    a.change && button([icon("flagged"), m.starred ? "Remove star" : "Add star"], () => { closeSheet(); change(m.starred ? "unstar" : "star").then(() => { m.starred = !m.starred; toast(m.starred ? "Starred." : "Star removed."); }, (e) => toast(words(e))); }, { class: "box" }),
    a.change && ["trash", "archive", "junk"].includes(role) && button([icon("inbox"), "Move to Inbox"], () => { closeSheet(); change("inbox", "Moved to Inbox.").catch((e) => toast(words(e))); }, { class: "box" }),
  ].filter(Boolean), [], true);
  $("top").replaceChildren(back, el("div", { class: "name" }),
    a.change && role !== "archive" ? iconButton("archive", "Archive", move("archive", "Moved to Archive.")) : "", a.change && role !== "trash" ? iconButton("trash", "Move to Trash", move("trash", "Moved to Trash.")) : "",
    iconButton("reply", "Reply", () => write(answer(full, false))), iconButton("more", "More", more));

  const host = el("div"), notes = el("div", { style: "display:contents" }), pick = { page: !!full.html };
  const draw = () => {
    notes.replaceChildren();
    if (!pick.page) {
      host.className = "letter";
      host.replaceChildren(...linked(full.text || new DOMParser().parseFromString(full.html, "text/html").body.textContent || "This message has no text."));
    } else {
      host.className = "page";
      const shown = Letter.show(host, full, offer);
      if (shown.far) {
        const b = button(`Show ${shown.far === 1 ? "1 picture" : `${shown.far} pictures`}`, () => busy(b, "Loading pictures…", async () => { const missing = await shown.pictures((u) => phone("picture", u)); if (missing) toast(missing === 1 ? "1 picture could not be loaded." : `${missing} pictures could not be loaded.`); note.remove(); }));
        const note = el("div", { class: "note small" }, el("p", {}, "Pictures from the web are left out, because loading them can tell the sender that you opened this."), b);
        notes.append(note);
      }
    }
    if (full.html && full.text) notes.append(button(pick.page ? "Show as plain text" : "Show as sent", () => { pick.page = !pick.page; draw(); }, { class: "plain" }));
  };
  const person = full.from[0];
  $("main").replaceChildren(el("article", { class: "pad" }, el("h2", { style: "overflow-wrap:anywhere" }, full.subject || "(no subject)"),
    el("div", { class: "from" }, el("span", { class: "face", "aria-hidden": "true" }, (name(person).match(/[\p{L}\p{N}]/u)?.[0] || "?").toUpperCase()),
      el("div", {}, el("b", {}, name(person)), person?.name ? el("div", { class: "small muted" }, person.addr) : "", el("div", { class: "small muted" }, `To ${fullList(full.to)}`), full.cc.length ? el("div", { class: "small muted" }, `Cc ${fullList(full.cc)}`) : "", el("div", { class: "small muted" }, full.date ? new Date(full.date).toLocaleString([], { dateStyle: "medium", timeStyle: "short" }) : ""))),
    ...full.files.filter((f) => f.invite).map((f) => file(f, at)), notes, host, ...full.files.filter((f) => !f.invite).map((f) => file(f, at)),
    el("div", { class: "row" }, button([icon("reply"), "Reply"], () => write(answer(full, false)), { class: "main" }), button("Reply to all", () => write(answer(full, true))))));
  draw();
  if (a.change && !m.seen) phone("change", at.account, at.path, at.validity, [at.uid], "read").then(() => { m.seen = true; }, () => {});
}
const fullList = (l) => l.map(name).join(", ") || "nobody";
function leave() { list(false); $("main").scrollTop = S.scroll || 0; }
function file(f, at) {
  const act = (label, how, props) => button(label, (e) => busy(e.currentTarget, "One moment…", async () => { const said = await phone("file", at.account, at.path, at.validity, at.uid, f.at, how); if (said) toast(said); }), props);
  if (f.invite) return el("div", { class: "file" }, el("div", {}, icon("calendar"), el("b", { class: "grow" }, "Calendar invitation")), el("div", { class: "row" }, button("Add to calendar", (e) => busy(e.currentTarget, "One moment…", async () => Cal.offer(await phone("file", at.account, at.path, at.validity, at.uid, f.at, "read"), true)), { class: "main" }), act("Save file", "save")));
  const risky = RISKY.test(f.name);
  return el("div", { class: "file" }, el("div", {}, icon("clip"), el("span", { class: "grow" }, f.name), el("span", { class: "small muted" }, size(f.size))), risky ? el("p", { class: "risk" }, "This kind of file can run code. Only open it if you expected it.") : "",
    el("div", { class: "row" }, risky ? "" : act("Open", "open"), act("Save", "save"), act("Share", "share")));
}
/** Plain text with its web addresses as buttons. */
function linked(text) {
  const out = [];
  let at = 0;
  for (const m of text.matchAll(/https?:\/\/[^\s<>"]+[^\s<>".,;:!?)\]}']/g)) { out.push(text.slice(at, m.index), button(m[0], () => offer(m[0], m[0]))); at = m.index + m[0].length; }
  return [...out, text.slice(at)];
}
function offer(href, shown) {
  if (/^mailto:/i.test(href)) return write(fromMailto(href));
  let u;
  try { u = new URL(href); } catch { return toast("That link does not lead anywhere."); }
  if (!/^https?:$/.test(u.protocol)) return toast("That is not a web link, so it won't open.");
  const says = /^(?:https?:\/\/)?((?:[a-z0-9-]+\.)+[a-z]{2,})/i.exec(shown)?.[1].toLowerCase().replace(/^www\./, "");
  const host = u.hostname.toLowerCase(), lies = says && host !== says && !host.endsWith(`.${says}`);
  sheet("Open this link?", [lies ? el("div", { class: "note bad" }, `Careful: the email says ${says}, but the link goes to ${host}.`) : "", el("p", {}, "It goes to ", el("b", {}, host), u.protocol === "http:" ? ", without a secure connection." : "."), el("p", { class: "code" }, u.href.length > 400 ? `${u.href.slice(0, 400)}…` : u.href)].filter(Boolean),
    [button("Open in browser", () => { closeSheet(); phone("link", u.href).catch((e) => toast(words(e))); }, { class: lies ? "" : "main" }), button("Cancel", closeSheet, { class: "plain" })]);
}

// ---------- writing ----------
const quote = (m) => `\n\nOn ${m.date ? new Date(m.date).toLocaleString([], { dateStyle: "medium", timeStyle: "short" }) : "an earlier day"}, ${name(m.from[0])} wrote:\n${plainOf(m).split("\n").map((l) => `> ${l}`).join("\n")}`;
const plainOf = (m) => (m.text || new DOMParser().parseFromString(m.html || "", "text/html").body.textContent || "").trim();
function answer(m, all) {
  const mine = me().user.toLowerCase(), to = (m.reply.length ? m.reply : m.from).map((p) => p.addr);
  const cc = all ? [...new Set([...m.to, ...m.cc].map((p) => p.addr))].filter((x) => x.toLowerCase() !== mine && !to.includes(x)) : [];
  return { to: to.join(", "), cc: cc.join(", "), subject: /^re:/i.test(m.subject) ? m.subject : `Re: ${m.subject}`, body: quote(m), inReplyTo: m.messageId, references: m.references, reply: true };
}
function forward(m) {
  const lines = [`From: ${full(m.from)}`, `Date: ${m.date ? new Date(m.date).toLocaleString() : ""}`, `Subject: ${m.subject}`, `To: ${full(m.to)}`];
  if (m.files.length) toast("Attachments are not forwarded. Save them, then attach them here.");
  return { subject: /^fwd?:/i.test(m.subject) ? m.subject : `Fwd: ${m.subject}`, body: `\n\n---------- Forwarded message ----------\n${lines.join("\n")}\n\n${plainOf(m)}` };
}
function fromMailto(link) {
  const [to, query = ""] = link.slice(7).split("?");
  const safe = (s) => { try { return decodeURIComponent(s); } catch { return s; } };
  const d = { to: safe(to) };
  for (const part of query.split("&")) { const [k, v = ""] = part.split("="); if (/^(to|cc|bcc|subject|body)$/i.test(k)) d[k.toLowerCase()] = d[k.toLowerCase()] ? `${d[k.toLowerCase()]}, ${safe(v)}` : safe(v); }
  return d;
}
const split = (s) => (s.match(/(?:"[^"]*"|[^,;\n"])+/g) || []).map((x) => (/<([^<>]+)>\s*$/.exec(x)?.[1] || x).trim()).filter(Boolean);
let draftTimer;
const keepDraft = (now) => { clearTimeout(draftTimer); const go = () => phone("draft", S.draft && { ...S.draft, files: [] }).catch(() => {}); if (now) return go(); draftTimer = setTimeout(go, 800); };
function write(d = {}) {
  if (!me()) return welcome();
  // One unsent message at a time: an older one is offered, not lost.
  if (S.draft && d !== S.draft && S.draft.typed) return sheet("Finish the other message first?", [el("p", {}, `You have an unsent message${S.draft.subject ? `: ${S.draft.subject}` : "."}`)],
    [button("Go to that message", () => { closeSheet(); write(S.draft); }, { class: "main" }), button("Discard it and start the new one", () => { closeSheet(); drop(); write(d); })]);
  if (S.screen !== "write" && S.screen !== "setup") S.from = ["read", "calendar"].includes(S.screen) ? S.screen : "list";
  S.draft = { account: S.account, to: "", cc: "", bcc: "", subject: "", body: "", inReplyTo: "", references: "", files: [], ...d };
  const f = S.draft;
  const type = (key) => (e) => { f[key] = e.target.value; f.typed = true; keepDraft(); };
  const field = (key, label, props = {}) => el("label", { class: "line" }, el("span", {}, label), el("input", { value: f[key], autocomplete: "off", ...props, on: { input: type(key) } }), "");
  const people = { inputMode: "email", autocapitalize: "none", spellcheck: false };
  const extra = el("div", { hidden: !f.cc && !f.bcc }, field("cc", "Cc", people), field("bcc", "Bcc", people));
  const to = field("to", "To", people);
  to.lastChild?.remove?.();
  to.append(el("input", { value: f.to, autocomplete: "off", ...people, on: { input: type("to") } }), button("Cc", (e) => { e.preventDefault(); extra.hidden = !extra.hidden; }, { class: "plain", "aria-label": "Show Cc and Bcc" }));
  const body = el("textarea", { value: f.body, "aria-label": "Message", placeholder: "Write your message", on: { input: type("body") } });
  const from = S.accounts.length > 1 ? el("label", { class: "line" }, el("span", {}, "From"), el("select", { on: { change: (e) => { f.account = e.target.value; keepDraft(); } } }, S.accounts.map((a) => el("option", { value: a.id, selected: a.id === f.account }, a.user)))) : "";
  go("write", [iconButton("close", "Close", () => shut()), title(f.reply ? "Reply" : "New message"), iconButton("clip", "Attach files", () => phone("attach").catch((e) => toast(words(e)))), button("Review", () => review(), { class: "main" })],
    el("div", { class: "write" }, from, to, extra, field("subject", "Subject", { autocapitalize: "sentences" }), el("div", { id: "files", class: "files" }), body), { tabs: false });
  drawFiles();
  if (f.to) { body.focus(); body.setSelectionRange(0, 0); $("main").scrollTop = 0; } else to.querySelector("input").focus();
}
function drawFiles() {
  $("files")?.replaceChildren(...S.draft.files.map((x) => button([icon("clip", 18), el("span", { class: "cut" }, x.name), el("span", { class: "muted small" }, size(x.size)), icon("close", 16)], () => { S.draft.files = S.draft.files.filter((y) => y !== x); phone("detach", x.token).catch(() => {}); drawFiles(); }, { "aria-label": `Remove ${x.name}` })));
}
function drop() { for (const x of S.draft?.files || []) phone("detach", x.token).catch(() => {}); S.draft = null; keepDraft(true); }
function shut(now = false) {
  if (S.draft?.typed && !now) return sheet("Keep this message?", [el("p", {}, "It stays on this phone, and you can finish it later. Attachments are not kept if the app closes.")], [button("Keep it", () => { closeSheet(); shut(true); toast("Kept.", ["Open", () => write(S.draft)]); }, { class: "main" }), button("Discard", () => { closeSheet(); drop(); shut(true); })]);
  if (S.draft && !S.draft.typed) drop();
  if (S.from === "calendar") Cal.show(); else if (S.from === "read" && S.open) read(S.open); else list(false);
}
function review() {
  const f = S.draft, a = S.accounts.find((x) => x.id === f.account) || me();
  const to = split(f.to), cc = split(f.cc), bcc = split(f.bcc), n = to.length + cc.length + bcc.length;
  if (!n) return toast("Add at least one person to send it to.");
  if (!a.send) return sheet("Sending is off", [el("p", {}, `${a.user} is set to read only. You can allow sending in its settings. Your message is kept.`)], [button("Open settings", () => { closeSheet(); keepDraft(true); setup(a); }, { class: "main" }), button("Not now", closeSheet, { class: "plain" })]);
  const wrong = el("p", { role: "alert", hidden: true });
  const send = button(n === 1 ? "Send to 1 person" : `Send to ${n} people`, async () => {
    $("sheet").dataset.busy = "1";
    wrong.hidden = true;
    await busy(send, "Sending…", async () => {
      const done = await phone("send", a.id, { to, cc, bcc, subject: f.subject, body: f.body, inReplyTo: f.inReplyTo, references: f.references, confirmed: true }, f.files.map((x) => x.token));
      S.draft = null;
      keepDraft(true);
      closeSheet();
      shut(true);
      toast(done.note || "Sent.");
    }, (e) => { wrong.textContent = words(e); wrong.hidden = false; });
    delete $("sheet").dataset.busy;
  }, { class: "gold" });
  const row = (k, v) => (v ? [el("dt", {}, k), el("dd", {}, v)] : []);
  sheet("Cross the Membrane?", [el("div", { class: "wall" }, el("p", {}, "This leaves your phone and can't be taken back."), el("dl", {}, row("From", a.user), row("To", to.join(", ")), row("Cc", cc.join(", ")), row("Bcc", bcc.join(", ")), row("Subject", f.subject || "(no subject)"), row("Attached", f.files.map((x) => `${x.name} (${size(x.size)})`).join(", ")))),
    f.body.trim() ? "" : el("p", {}, "The message is empty."), wrong].filter(Boolean), [send, button("Back to writing", closeSheet, { class: "plain" })]);
}

// ---------- setting up an account ----------
const SERVICES = [
  [/^(gmail|googlemail)\.com$/, { host: "imap.gmail.com", smtpHost: "smtp.gmail.com", tip: "Gmail needs an app password, which needs 2-Step Verification on your Google Account. Your normal password won't work here.", link: "https://myaccount.google.com/apppasswords" }],
  [/^(icloud|me|mac)\.com$/, { host: "imap.mail.me.com", smtpHost: "smtp.mail.me.com", smtpPort: 587, smtpTls: "starttls", tip: "iCloud needs an app-specific password from your Apple Account.", link: "https://account.apple.com" }],
  [/^(yahoo\.[a-z.]+|ymail\.com|rocketmail\.com)$/, { host: "imap.mail.yahoo.com", smtpHost: "smtp.mail.yahoo.com", tip: "Yahoo needs an app password from your account's security page.", link: "https://login.yahoo.com/account/security" }],
  [/^(fastmail\.(com|fm))$/, { host: "imap.fastmail.com", smtpHost: "smtp.fastmail.com", tip: "Fastmail needs an app password, made in Fastmail under Settings.", link: "https://app.fastmail.com/settings/security" }],
];
const NO_ACCESS = [
  [/^(outlook|hotmail|live|msn)\.[a-z.]+$/, "Outlook.com only lets apps in through Microsoft's own sign-in, which this app does not have. Use Outlook for this address."],
  [/^(tuta|tutanota|tutamail|keemail)\.(com|de|io|me)$/, "Tuta does not let other mail apps in. Use Tuta's own app for this address."],
  [/^duck\.com$/, "A duck.com address only forwards mail. Add the address that it forwards to."],
];
function welcome() {
  go("welcome", [title("Mail")], el("div", { class: "empty" }, el("h2", {}, "Add your email"), el("p", {}, "The app talks straight to your mail service. Your password stays on this phone, locked with the phone's own key."), el("p", { class: "muted" }, "It starts read-only. You choose if it may change or send mail."), button("Add an account", () => address(), { class: "main" })));
}
function address() {
  const input = el("input", { type: "email", autocomplete: "email", autocapitalize: "none", required: true });
  const wrong = el("div", { role: "alert" });
  const next = (e) => {
    e.preventDefault();
    const user = input.value.trim(), domain = user.split("@")[1]?.toLowerCase();
    if (!domain || !/\.[a-z]/.test(domain)) return wrong.replaceChildren(el("p", {}, "Type the whole address, like name@example.com."));
    const no = NO_ACCESS.find(([r]) => r.test(domain));
    if (no) return wrong.replaceChildren(el("div", { class: "note bad" }, no[1]));
    if (/^(proton(mail)?\.(me|com|ch)|pm\.me)$/.test(domain)) return setup({ kind: "bridge", user });
    setup({ kind: "mail", user, ...(SERVICES.find(([r]) => r.test(domain))?.[1] || {}) });
  };
  go("address", [iconButton("back", "Back", () => list(false)), title("Add an account")], el("form", { class: "pad", noValidate: true, on: { submit: next } }, el("label", { class: "field" }, "Your email address", input), wrong, button("Next", next, { class: "main", type: "submit" }), button("My own domain is at Proton", () => { const user = input.value.trim(); setup({ kind: "bridge", user }); }, { class: "plain" })), { tabs: false });
  input.focus();
}
const colons = (hex) => hex.toUpperCase().match(/../g).join(":");
function setup(a) {
  const old = S.accounts.some((x) => x.id === a.id), bridge = a.kind === "bridge";
  const c = { imapPort: bridge ? 1143 : 993, smtpPort: bridge ? 1025 : 465, imapTls: bridge ? "starttls" : "ssl", smtpTls: bridge ? "starttls" : "ssl", vault: "work", name: "", host: "", smtpHost: "", login: "", pin: "", ...a };
  const text = (key, label, props = {}) => el("label", { class: "field" }, label, el("input", { value: c[key] ?? "", autocomplete: "off", autocapitalize: "none", spellcheck: false, ...props, on: { input: (e) => { c[key] = e.target.value; } } }));
  const pick = (key, label, options) => el("label", { class: "field" }, label, el("select", { on: { change: (e) => { c[key] = e.target.value; if (key === "vault") document.body.dataset.vault = c.vault; } } }, options.map(([v, t]) => el("option", { value: v, selected: c[key] === v }, t))));
  const tick = (key, label, about) => el("label", { class: "tick" }, el("input", { type: "checkbox", checked: !!c[key], on: { change: (e) => { c[key] = e.target.checked; if (key === "notify" && c.notify) phone("askNotify").catch(() => {}); } } }), el("span", {}, label, el("small", {}, about)));
  const TLS = [["ssl", "TLS"], ["starttls", "STARTTLS"]];
  const password = el("input", { type: "password", autocomplete: "off", placeholder: old ? "Leave empty to keep the saved one" : "" });
  const wrong = el("div", { role: "alert" });
  const save = button(old ? "Save" : "Connect", (e) => { e.preventDefault(); connect(); }, { class: "main", type: "submit" });
  const connect = () => busy(save, "Connecting…", async () => {
    wrong.replaceChildren();
    if (bridge && !c.pin) return approve(await phone("look", c));
    const conf = await phone("save", c, password.value);
    password.value = "";
    S.accounts = S.accounts.filter((x) => x.id !== conf.id).concat(conf);
    if (!old || S.account !== conf.id) Object.assign(S, { account: conf.id, path: "INBOX", filter: "all", words: "", searching: false });
    if (S.draft?.typed) write(S.draft); else list();
    toast(old ? "Saved." : "Connected.");
  }, (e) => { wrong.replaceChildren(el("div", { class: "note bad" }, words(e), code(e) === "CERT" ? button("Look at the new certificate", () => { c.pin = ""; connect(); }) : "")); wrong.scrollIntoView({ block: "nearest" }); });
  const approve = (seen) => sheet("Is this your Bridge?", [el("p", {}, "Run this on the computer. The two fingerprints must be the same."), el("pre", { class: "code" }, `openssl s_client -connect localhost:1143 -starttls imap </dev/null 2>/dev/null | openssl x509 -noout -fingerprint -sha256`), el("p", {}, "This phone sees:"), el("pre", { class: "code", id: "print" }, colons(seen))],
    [button("They are the same", () => { closeSheet(); c.pin = seen; connect(); }, { class: "main" }), button("They differ, stop", closeSheet)]);

  const how = bridge && el("details", { open: !old }, el("summary", {}, "First, on your computer"), el("div", { class: "note small" },
    el("p", {}, "1. Start Proton Mail Bridge and sign in. Bridge needs a paid Proton plan."), el("p", {}, "2. Let your own devices reach Bridge through Tailscale. Nothing is opened to the internet:"),
    el("pre", { class: "code" }, "sudo tailscale serve --bg --tcp 1143 tcp://localhost:1143\nsudo tailscale serve --bg --tcp 1025 tcp://localhost:1025"), el("p", {}, "3. Turn on Tailscale on this phone too. The computer must be awake whenever you read mail here.")));
  const service = !bridge && a.tip && el("div", { class: "note small" }, el("p", {}, a.tip), button("Open that page", () => phone("link", a.link).catch((e) => toast(words(e)))));
  const servers = el("details", { open: !bridge && !c.host }, el("summary", {}, bridge ? "Ports and sign-in name" : "Mail servers"),
    bridge ? el("div", { class: "pair even" }, text("imapPort", "IMAP port", { inputMode: "numeric" }), text("smtpPort", "SMTP port", { inputMode: "numeric" }))
      : [el("div", { class: "pair" }, text("host", "Incoming (IMAP)"), text("imapPort", "Port", { inputMode: "numeric" })), pick("imapTls", "Incoming security", TLS), el("div", { class: "pair" }, text("smtpHost", "Outgoing (SMTP)"), text("smtpPort", "Port", { inputMode: "numeric" })), pick("smtpTls", "Outgoing security", TLS)],
    text("login", "Sign-in name, if it is not your address"));
  const remove = old && button("Remove this account from the phone", () => sheet("Remove this account?", [el("p", {}, `${a.user} and its password are removed from this phone. Your mail stays at your mail service.`)], [button("Remove", async () => { closeSheet(); try { await phone("remove", a.id); } catch (e) { return toast(words(e)); } S.accounts = S.accounts.filter((x) => x.id !== a.id); Object.assign(S, { account: S.accounts[0]?.id || null, path: "INBOX" }); list(); }, { class: "main" }), button("Cancel", closeSheet, { class: "plain" })]));
  go("setup", [iconButton("back", "Back", () => list(false)), title(old ? "Account settings" : bridge ? "Proton Mail" : "Add an account", old ? a.user : bridge ? "Through Bridge on your computer" : "")],
    el("form", { class: "pad", noValidate: true, on: { submit: (e) => { e.preventDefault(); connect(); } } }, how, service, text("user", "Email address", { type: "email" }), bridge && text("host", "The computer's name or address in Tailscale", { placeholder: "computer.example.ts.net" }),
      el("label", { class: "field" }, bridge ? "The password Bridge shows for this mailbox" : a.tip ? "App password" : "Password", password), text("name", "Your name, as others see it", { autocapitalize: "words" }), servers, pick("vault", "Vault", Object.entries(VAULTS)),
      el("fieldset", {}, el("legend", {}, "What the app may do"), tick("change", "Change mail", "Mark as read, star, archive, and move to Trash. Nothing is deleted for good."), tick("send", "Send mail", "You still approve every message."), tick("notify", "Tell me about new mail", bridge ? "Looks about every 15 minutes, while the computer is awake." : "Looks about every 15 minutes.")),
      wrong, save, remove), { tabs: false });
  document.body.dataset.vault = c.vault;
}

// ---------- what the phone tells the page ----------
function back() {
  if ($("sheet").open) { if (!$("sheet").dataset.busy) closeSheet(); return; }
  if (S.screen === "read") return leave();
  if (S.screen === "write") return shut();
  if (S.screen === "list" && S.searching) { S.searching = false; const had = S.words; S.words = ""; return list(!!had); }
  if (["boxes", "address"].includes(S.screen) || (S.screen === "setup" && S.accounts.length)) return list(false);
  if (S.screen === "setup") return address();
  if (S.screen === "event") return Cal.back();
  if (S.screen === "calendar" && S.accounts.length) return list(false);
  phone("exit");
}
function arrived(s) {
  if (s.account && S.accounts.some((a) => a.id === s.account)) { Object.assign(S, { account: s.account, path: "INBOX", filter: "all", words: "", searching: false }); closeSheet(); return list(); }
  if (s.problem) toast(s.problem);
  if (s.ics !== undefined) { closeSheet(); return Cal.offer(s.ics); }
  if (s.day) { closeSheet(); return Cal.day(s.day); }
  if (s.mailto) { closeSheet(); write({ ...fromMailto(s.mailto), typed: true }); }
  if (s.write) { closeSheet(); write({ subject: s.subject, body: s.body, typed: true }); }
  window.MailPhone.ready();
}
window.mailEvent = (e) => {
  if (e.kind === "back") back();
  if (e.kind === "arrived") phone("info").then((i) => i.start && arrived(i.start), () => {});
  if (e.kind === "attached") {
    if (e.problem) toast(e.problem);
    if (S.draft && e.files.length) { S.draft.files.push(...e.files); S.draft.typed = true; drawFiles(); }
  }
  if (e.kind === "notify" && !e.ok) toast("Android won't show the notices until you allow them for Symbiote Synapse in its settings.");
};

$("tabs").append(button([icon("mail"), "Mail"], () => { if (S.screen !== "list") list(!S.items.length); }, { "data-tab": "mail" }), button([icon("calendar"), "Calendar"], () => Cal.show(), { "data-tab": "calendar" }));
phone("info").then((i) => {
  S.accounts = i.accounts;
  S.account = i.accounts[0]?.id || null;
  if (i.draft?.typed) S.draft = { ...i.draft, files: [] };
  list();
  // Someone who only uses the calendar starts there.
  if (!S.account && !i.start) phone("diary").then((d) => { if (d.length && S.screen === "welcome") Cal.show(); }, () => {});
  if (i.start) arrived(i.start);
  else if (S.draft) toast("You have an unsent message.", ["Open", () => write(S.draft)]);
}, (e) => go("broken", [title("Symbiote Synapse")], el("div", { class: "empty" }, el("h2", {}, "The app could not start"), el("p", {}, words(e)))));
