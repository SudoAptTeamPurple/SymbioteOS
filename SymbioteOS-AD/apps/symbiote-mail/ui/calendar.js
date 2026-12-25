// The calendar tab: a month with the chosen day below it, and a list of what is coming.
"use strict";
const Cal = (() => {
  const C = { items: [], loaded: false, sel: "", month: null, view: "month" };
  const today = () => Plan.key(new Date());
  const long = (d) => Plan.day(d).toLocaleDateString([], { weekday: "long", month: "long", day: "numeric", year: d.slice(0, 4) === today().slice(0, 4) ? undefined : "numeric" });
  const clock = (tm) => new Date(2000, 0, 1, ...tm.split(":").map(Number)).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });
  const hours = (e) => {
    const x = e.item;
    if (!x.tm) return e.of > 1 ? `All day, day ${e.part + 1} of ${e.of}` : "All day";
    const end = new Date(new Date(`${e.start}T${x.tm}:00`).getTime() + (x.len || 0) * 60000), stop = clock(`${end.getHours()}:${end.getMinutes()}`);
    if (e.of > 1) return e.part === 0 ? `From ${clock(x.tm)}` : e.part === e.of - 1 ? `Until ${stop}` : "All day";
    return `${clock(x.tm)} to ${stop}`;
  };
  const range = (x, start, n = Plan.span(x)) => (!x.tm && n > 1 ? `${long(start)} to ${long(Plan.add(start, n - 1))}` : `${long(start)}, ${hours({ item: x, start, part: 0, of: n }).replace(/^[AF]/, (c) => c.toLowerCase())}`);
  const BELLS = [["", "No reminder"], ["0", "When it starts"], ["10", "10 minutes before"], ["30", "30 minutes before"], ["60", "1 hour before"], ["1440", "1 day before"]];
  const BELLS_DAY = [["", "No reminder"], ["0", "That day at 9:00"], ["1440", "The day before at 9:00"], ["10080", "A week before at 9:00"]];

  async function ready() {
    if (C.loaded) return;
    C.items = await phone("diary");
    C.loaded = true;
    C.sel ||= today();
    C.month ||= C.sel.slice(0, 7);
    phone("bells", Plan.alarms(C.items, today())).catch(() => {}); // looks a year ahead, so each visit moves that along
  }
  /** Saves first and shows it after, so the screen never claims something that was not kept. */
  async function keep(items) { await phone("keepDiary", items, Plan.alarms(items, today())); C.items = items; }
  const change = (items, said, undo) => { const was = C.items; return keep(items).then(() => { if (said) toast(said, undo && ["Undo", () => keep(was).then(show, (e) => toast(words(e)))]); }); };

  async function show() {
    try { await ready(); } catch (e) { return go("calendar", [title("Calendar")], el("p", { class: "empty" }, words(e)), { tab: "calendar", vault: "" }); }
    const chips = el("div", { class: "chips", role: "group", "aria-label": "Show" }, [["month", "Month"], ["next", "Upcoming"]].map(([v, t]) => button(t, () => { C.view = v; show(); }, { "aria-pressed": String(C.view === v) })), button("Today", () => { C.sel = today(); C.month = C.sel.slice(0, 7); C.view = "month"; show(); }, { style: "margin-left:auto" }));
    const name = C.view === "month" ? Plan.day(`${C.month}-01`).toLocaleDateString([], { month: "short", year: "numeric" }) : "Upcoming";
    const top = [title(name), ...(C.view === "month" ? [iconButton("back", "Month before", () => turn(-1)), iconButton("next", "Month after", () => turn(1))] : []), iconButton("more", "More", more)];
    go("calendar", top, [chips, C.view === "month" ? month() : coming()], { tab: "calendar", vault: "", fab: ["add", "Add", () => edit()] });
  }
  function turn(n) { const d = Plan.day(`${C.month}-01`); d.setMonth(d.getMonth() + n); C.month = Plan.key(d).slice(0, 7); C.sel = today().startsWith(C.month) ? today() : `${C.month}-01`; show(); }

  function month() {
    const first = Plan.day(`${C.month}-01`), from = Plan.add(`${C.month}-01`, -first.getDay()), weeks = Math.ceil((first.getDay() + new Date(first.getFullYear(), first.getMonth() + 1, 0).getDate()) / 7), last = Plan.add(from, weeks * 7 - 1);
    const by = {};
    for (const e of Plan.between(C.items, from, last)) (by[e.d] ||= []).push(e);
    const cells = Array.from({ length: weeks * 7 }, (_, i) => Plan.add(from, i)).map((d) => {
      const has = by[d] || [];
      return el("button", { type: "button", class: `day${d.startsWith(C.month) ? "" : " out"}${d === today() ? " today" : ""}`, "data-d": d, "aria-pressed": String(d === C.sel), "aria-label": `${long(d)}${d === today() ? ", today" : ""}, ${has.length === 1 ? "1 item" : `${has.length} items`}`, on: { click: () => { C.sel = d; C.month = d.slice(0, 7); show(); } } },
        el("span", { class: "n" }, String(+d.slice(8))), el("span", { class: "marks", "aria-hidden": "true" }, has.slice(0, 3).map((e) => el("i", { class: `k-${Plan.kind(e.item)}${e.done ? " done" : ""}` }, Plan.KINDS[Plan.kind(e.item)][1])), has.length > 3 ? el("i", {}, "+") : ""));
    });
    const grid = el("div", { class: "month" }, Plan.NAMES.map((n) => el("span", { class: "dow", "aria-hidden": "true" }, Plan.day(`2023-01-0${Plan.NAMES.indexOf(n) + 1}`).toLocaleDateString([], { weekday: "narrow" }))), cells);
    let x0 = 0, y0 = 0;
    grid.addEventListener("touchstart", (e) => { x0 = e.touches[0].clientX; y0 = e.touches[0].clientY; }, { passive: true });
    grid.addEventListener("touchend", (e) => { const dx = e.changedTouches[0].clientX - x0; if (Math.abs(dx) > 60 && Math.abs(dx) > 2 * Math.abs(e.changedTouches[0].clientY - y0)) turn(dx < 0 ? 1 : -1); }, { passive: true });
    const on = by[C.sel] || [];
    return el("div", {}, grid, el("section", { class: "agenda" }, el("h2", {}, long(C.sel)), on.length ? on.map(row) : el("p", { class: "muted" }, "Nothing on this day.")));
  }
  function coming() {
    const t = today(), all = Plan.between(C.items, t, Plan.add(t, 90)).filter((e) => !e.part || e.d === t), out = [];
    let d = "";
    for (const e of all) { if (e.d !== d) out.push(el("h2", {}, e.d === t ? `Today, ${long(e.d)}` : (d = e.d, long(e.d)))); d = e.d; out.push(row(e)); }
    return el("section", { class: "agenda" }, out.length ? out : el("div", { class: "empty", style: "padding:16px 0" }, el("h2", {}, "Nothing planned"), el("p", { class: "muted" }, "The next 90 days are free. Add something, or bring in an .ics file from the More menu.")));
  }
  function row(e) {
    const x = e.item, k = Plan.kind(x);
    return el("button", { type: "button", class: `event k-${k}${e.done ? " done" : ""}`, on: { click: () => look(e) } }, el("i", { "aria-hidden": "true" }, e.done ? "✓" : Plan.KINDS[k][1]), el("span", { class: "grow" }, el("b", {}, x.title), el("small", {}, [hours(e), k === "event" ? "" : Plan.KINDS[k][0], x.place, e.done ? "Done" : ""].filter(Boolean).join(" · "))), x.rep ? icon("refresh", 16) : "");
  }
  function look(e) {
    const x = e.item;
    const put = (n) => C.items.map((i) => (i.id === x.id ? n : i));
    const act = (items, said, undo = true) => { closeSheet(); change(items, said, undo).then(show, (er) => toast(words(er))); };
    const done = () => act(put(x.rep ? { ...x, doneDays: e.done ? x.doneDays.filter((d) => d !== e.start) : [...(x.doneDays || []), e.start] } : { ...x, done: !e.done }), e.done ? "Open again." : "Done.");
    const drop = () => {
      if (!x.rep) return act(C.items.filter((i) => i.id !== x.id), `Deleted “${x.title}”.`);
      const all = C.items.filter((i) => i.id !== x.id);
      sheet("Delete which ones?", [el("p", {}, `${x.title}. ${Plan.say(x.rep, x.d)}.`)], [button("Only this day", () => act(put({ ...x, skip: [...(x.skip || []), e.start] }), "Deleted that day.")), e.start > x.d ? button("This and all later ones", () => act(put({ ...x, rep: { ...x.rep, count: 0, until: Plan.add(e.start, -1) } }), "Deleted from that day on.")) : "", button("All of them", () => act(all, `Deleted “${x.title}”.`)), button("Cancel", closeSheet, { class: "plain" })].filter(Boolean));
    };
    sheet(x.title, [el("p", {}, range(x, e.start)), x.rep ? el("p", { class: "muted" }, Plan.say(x.rep, x.d)) : "", x.place ? el("p", {}, ...linked(x.place)) : "", x.notes ? el("p", { class: "letter" }, ...linked(x.notes)) : "", x.bell !== null && x.bell !== undefined ? el("p", { class: "muted" }, bellName(x)) : ""].filter(Boolean),
      [button(x.rep ? "Edit all of them" : "Edit", () => { closeSheet(); edit(x); }, { class: "main" }), button(e.done ? "Mark as open" : "Mark as done", done), button("Delete", drop, { class: "plain" })]);
  }
  const bellName = (x) => (x.tm ? BELLS : BELLS_DAY).find(([v]) => v === String(x.bell))?.[1] || `${x.bell} minutes before`;

  let changed = false;
  const close = () => (changed ? sheet("Discard your changes?", [], [button("Discard", () => { closeSheet(); show(); }), button("Keep editing", closeSheet, { class: "main" })]) : show());
  function edit(old) {
    changed = false;
    const x = old ? { ...old } : { id: "", d: C.sel || today(), tm: "10:00", len: 60, days: 1, ch: "event", title: "", notes: "", place: "", done: false, bell: 30, rep: null };
    const end = x.tm ? new Date(new Date(`${x.d}T${x.tm}:00`).getTime() + x.len * 60000) : null;
    const f = { d: x.d, from: x.tm || "10:00", d2: end ? Plan.key(end) : Plan.add(x.d, (x.days || 1) - 1), to: end ? `${String(end.getHours()).padStart(2, "0")}:${String(end.getMinutes()).padStart(2, "0")}` : "11:00" };
    const input = (props, change) => el("input", { ...props, on: { input: (e) => change(e.target.value) } });
    const select = (options, value, change) => el("select", { on: { change: (e) => change(e.target.value) } }, options.map(([v, t]) => el("option", { value: v, selected: v === value }, t)));
    const label = (t, ...kids) => el("label", { class: "field" }, t, ...kids);
    const wrong = el("div", { role: "alert" });
    const times = el("div", { class: "times" }), bells = el("div");
    const draw = () => {
      const d2 = input({ type: "date", value: f.d2, required: true }, (v) => { f.d2 = v; });
      const d1 = input({ type: "date", value: f.d, required: true }, (v) => { if (v && f.d2) { f.d2 = Plan.add(f.d2, Plan.apart(f.d, v)); d2.value = f.d2; } if (v) f.d = v; });
      const t2 = input({ type: "time", value: f.to }, (v) => { f.to = v; });
      const t1 = input({ type: "time", value: f.from }, (v) => { if (v && f.from && f.to && f.d === f.d2) { const m = (s) => +s.slice(0, 2) * 60 + +s.slice(3), n = Math.min(1439, m(v) + Math.max(5, m(f.to) - m(f.from))); f.to = `${String(Math.floor(n / 60)).padStart(2, "0")}:${String(n % 60).padStart(2, "0")}`; t2.value = f.to; } f.from = v; });
      times.replaceChildren(el("div", { class: "pair even" }, label("Starts", d1), x.tm ? label("At", t1) : ""), el("div", { class: "pair even" }, label("Ends", d2), x.tm ? label("At", t2) : ""));
      const list = x.tm ? BELLS : BELLS_DAY, now = x.bell === null || x.bell === undefined ? "" : String(x.bell);
      bells.replaceChildren(label("Reminder", select(list.some(([v]) => v === now) ? list : [...list, [now, `${now} minutes before`]], now, (v) => { x.bell = v === "" ? null : +v; })));
    };
    const same = JSON.stringify(x.rep), own = [["", "Does not repeat"], ["day", "Every day"], ["work", "Every weekday"], ["week", "Every week"], ["week2", "Every 2 weeks"], ["month", "Every month"], ["year", "Every year"]];
    const which = !x.rep ? "" : x.rep.nth || (x.rep.count && old) || (x.rep.days?.length > 1 && x.rep.days.length !== 5) ? "keep" : x.rep.freq === "week" && x.rep.days?.length === 5 ? "work" : x.rep.freq === "week" && x.rep.every === 2 ? "week2" : x.rep.every > 1 ? "keep" : x.rep.freq;
    if (which === "keep") own.push(["keep", Plan.say(x.rep, x.d)]);
    const RULE = { "": null, day: { freq: "day", every: 1 }, work: { freq: "week", every: 1, days: [1, 2, 3, 4, 5] }, week: { freq: "week", every: 1 }, week2: { freq: "week", every: 2 }, month: { freq: "month", every: 1 }, year: { freq: "year", every: 1 } };
    let rule = which, stop = x.rep?.until || "";
    const until = el("div", { hidden: !x.rep }, label("Repeat until (empty: no end)", input({ type: "date", value: stop }, (v) => { stop = v; })));
    const name = input({ value: x.title, maxLength: 200, autocomplete: "off", autocapitalize: "sentences" }, (v) => { x.title = v; });
    const save = button("Save", (e) => { e.preventDefault(); finish(); }, { class: "main", type: "submit" });
    const finish = () => busy(save, "Saving…", async () => {
      const bad = (t) => { wrong.replaceChildren(el("div", { class: "note bad" }, t)); };
      if (!x.title.trim()) { name.focus(); return bad("Give it a title."); }
      if (!f.d || !f.d2 || (x.tm && (!f.from || !f.to))) return bad("Fill in when it starts and ends.");
      const n = { ...x, title: x.title.trim(), d: f.d, id: x.id || `u${Date.now().toString(36)}` };
      if (x.tm) { n.tm = f.from; n.len = Math.round((new Date(`${f.d2}T${f.to}:00`) - new Date(`${f.d}T${f.from}:00`)) / 60000); if (n.len <= 0) return bad("It ends before it starts."); }
      else { n.tm = ""; n.days = Plan.apart(f.d, f.d2) + 1; if (n.days < 1) return bad("It ends before it starts."); }
      n.rep = rule === "keep" ? JSON.parse(same) : RULE[rule] && { ...RULE[rule] };
      if (n.rep) { delete n.rep.until; if (stop) { if (stop < n.d) return bad("The repeat stops before it starts."); n.rep.until = stop; } n.skip ||= []; n.doneDays ||= []; n.done = false; if (rule === "work" && !Plan.starts(n, n.d, n.d).length) n.d = Plan.starts(n, n.d, Plan.add(n.d, 7))[0]; }
      await change(old ? C.items.map((i) => (i.id === n.id ? n : i)) : [...C.items, n]);
      if (n.bell !== null) phone("askNotify").catch(() => {});
      C.sel = n.d; C.month = n.d.slice(0, 7);
      show();
      toast("Saved.");
    });
    draw();
    go("event", [iconButton("close", "Close", close), title(old ? "Edit" : "New")], el("form", { class: "pad", noValidate: true, on: { input: () => { changed = true; }, submit: (e) => { e.preventDefault(); finish(); } } }, label("Title", name), label("Type", select(Object.entries(Plan.KINDS).map(([k, [n]]) => [k, n]), Plan.kind(x), (v) => { x.ch = v; })),
      el("label", { class: "tick" }, el("input", { type: "checkbox", checked: !x.tm, on: { change: (e) => { x.tm = e.target.checked ? "" : f.from || "10:00"; x.bell = x.bell === null ? null : e.target.checked ? 0 : 30; draw(); } } }), el("span", {}, "All day")), times,
      label("Repeats", select(own, which, (v) => { rule = v; until.hidden = !v; })), until, bells, label("Place", input({ value: x.place || "", maxLength: 300, autocomplete: "off" }, (v) => { x.place = v; })), label("Notes", el("textarea", { value: x.notes || "", style: "min-height:120px", on: { input: (e) => { x.notes = e.target.value; } } })), wrong, save), { tabs: false, tab: "calendar", vault: "" });
    if (!old) name.focus();
  }

  // ---------- files and invitations ----------
  function more() {
    const out = (how) => async () => { closeSheet(); if (!C.items.length) return toast("The calendar is empty."); try { const said = await phone("shareText", "symbioteos-calendar.ics", Plan.toIcs(C.items), how); if (said) toast(said); } catch (e) { toast(words(e)); } };
    sheet("", [button([icon("inbox"), "Bring in an .ics file"], () => { closeSheet(); phone("pickIcs").catch((e) => toast(words(e))); }, { class: "box" }), button([icon("archive"), "Save as .ics file"], out("save"), { class: "box" }), button([icon("sent"), "Share as .ics file"], out("share"), { class: "box" }), S.accounts.length ? button([icon("mail"), "Email this week's plan"], () => { closeSheet(); write(week()); }, { class: "box" }) : ""].filter(Boolean), [], true);
  }
  function week() {
    const t = today(), last = Plan.add(t, 6), short = (d) => Plan.day(d).toLocaleDateString([], { month: "short", day: "numeric" });
    let body = `SymbioteOS plan, ${short(t)} to ${short(last)}\n`, d = "";
    for (const e of Plan.between(C.items, t, last)) { if (e.d !== d) body += `\n${long(d = e.d)}\n`; body += `  ${e.done ? "[done] " : ""}${hours(e)}  ${e.item.title}${e.item.place ? ` (${e.item.place})` : ""}\n`; }
    return { to: me().user, subject: `SymbioteOS plan: ${short(t)} to ${short(last)}`, body: d ? body : `${body}\nNothing scheduled this week.\n`, typed: true };
  }
  /** Shows what a file would change, and changes it only after a yes. */
  async function offer(text, mail = false) {
    try { await ready(); } catch (e) { return toast(words(e)); }
    let file;
    try { file = Plan.fromIcs(text); } catch { file = { items: [], gone: [], late: [] }; }
    const here = (uid) => C.items.find((x) => Plan.uidOf(x) === uid), off = file.gone.map(here).filter(Boolean), days = file.late.filter((l) => here(l.uid)).length;
    if (!file.items.length && !off.length && !days) return sheet("Nothing to add", [el("p", {}, file.gone.length || file.late.length ? "This calls off something that is not in your calendar." : "No calendar items were found in that file.")], [button("Close", closeSheet)]);
    const known = file.items.filter((x) => C.items.some((i) => i.id === x.id)).length, n = file.items.length, one = n === 1 && !off.length ? file.items[0] : null;
    const yes = button(!n ? "Update the calendar" : one ? (known ? "Update" : "Add to calendar") : `Add ${n} items`, () => busy(yes, "Saving…", async () => {
      await keep(Plan.merge(C.items, file));
      const first = file.items.map((x) => x.d).sort().find((d) => d >= today()) || file.items[0]?.d;
      if (first) { C.sel = first; C.month = first.slice(0, 7); C.view = "month"; }
      closeSheet();
      show();
      toast(known && one ? "Updated." : n ? "Added." : "Updated.");
    }), { class: "main" });
    sheet(one ? one.title : n ? `Add ${n} items?` : "Called off", [
      one ? el("p", {}, range(one, one.d)) : n ? el("ul", { class: "small", style: "margin:0;padding-left:20px" }, file.items.slice(0, 6).map((x) => el("li", {}, `${x.title}, ${long(x.d)}`)), n > 6 ? el("li", {}, `and ${n - 6} more`) : "") : "",
      one?.rep ? el("p", { class: "muted" }, Plan.say(one.rep, one.d)) : "", one?.place ? el("p", {}, one.place) : "", off.length ? el("p", {}, `Taken out: ${off.map((x) => x.title).join(", ")}.`) : "", !n && days ? el("p", {}, "One day of a repeating item is taken out.") : "",
      known && !one ? el("p", { class: "muted" }, `${known} of them are already here and will be updated.`) : "", file.once ? el("p", { class: "muted" }, `${file.once === 1 ? "One item repeats" : `${file.once} items repeat`} in a way this calendar can't follow, so it comes in once, on its first date.`) : "",
      mail && file.method === "REQUEST" ? el("p", { class: "muted" }, "This does not answer the sender. Reply to the email to tell them if you are coming.") : ""].filter(Boolean), [yes, button("Cancel", closeSheet, { class: "plain" })]);
  }
  return { show, offer, C, back: close, day: (d) => { C.sel = d; C.month = d.slice(0, 7); C.view = "month"; return show(); } };
})();
