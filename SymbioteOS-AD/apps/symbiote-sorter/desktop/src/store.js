// Where rules, vault folders and the record of runs are kept.
import * as fs from "node:fs";
import { join } from "node:path";
import { canPutBack, carryOut, cleanRule, crossings, isDue, LIMITS, newId, plan, problems, putBack, real, VAULT_NAMES, VAULTS } from "./engine.js";

const RUN_ID = /^\d{13}-[a-f0-9]{12}$/;
const DAY = 86400000;

export function createStore(folder, kinds) {
  const stateFile = join(folder, "rules.json");
  const autoFile = join(folder, "auto.json");
  const runsDir = join(folder, "runs");
  const bin = join(folder, "bin");
  const lockFile = join(folder, "lock");
  for (const d of [folder, runsDir, bin]) fs.mkdirSync(d, { recursive: true, mode: 0o700 });

  const readJson = (file, fallback) => {
    let data;
    try { data = fs.readFileSync(file, "utf8"); } catch (e) { if (e.code === "ENOENT") return fallback; throw e; }
    try { return JSON.parse(data); } catch {
      fs.copyFileSync(file, `${file}.damaged-${Date.now()}`); // keep it, never overwrite it silently
      return fallback;
    }
  };
  const writeJson = (file, value) => {
    fs.writeFileSync(`${file}.new`, JSON.stringify(value, null, 1), { mode: 0o600, flush: true });
    fs.renameSync(`${file}.new`, file);
  };
  const state = () => {
    const s = readJson(stateFile, {});
    const vaults = Object.fromEntries(VAULTS.map((v) => [v, typeof s.vaults?.[v] === "string" ? s.vaults[v] : ""]));
    return { vaults, rules: (Array.isArray(s.rules) ? s.rules : []).map(cleanRule) };
  };
  const save = (s) => writeJson(stateFile, { app: "symbiote-sorter", version: 1, ...s });

  /** One run at a time, also between the window and the timer. */
  let held = false;
  function lock() {
    if (held) throw new Error("Another run is still going. Try again when it is done.");
    for (let i = 0; i < 2; i++) {
      try { fs.writeFileSync(lockFile, String(process.pid), { flag: "wx" }); held = true; return () => { held = false; fs.rmSync(lockFile, { force: true }); }; } catch (e) {
        if (e.code !== "EEXIST") throw e;
        const pid = Number(fs.readFileSync(lockFile, "utf8"));
        let alive = false;
        try { process.kill(pid, 0); alive = pid > 0 && pid !== process.pid; } catch { /* that run has ended */ }
        if (alive) break;
        fs.rmSync(lockFile, { force: true });
      }
    }
    throw new Error("Another run is still going. Try again when it is done.");
  }

  const runFile = (id) => { if (!RUN_ID.test(id)) throw new Error("Unknown run."); return join(runsDir, `${id}.jsonl`); };
  function readRun(id) {
    const run = { id, files: [] };
    for (const row of fs.readFileSync(runFile(id), "utf8").split("\n")) {
      let x;
      try { x = JSON.parse(row); } catch { continue; } // blank, or cut off mid-write
      if (x.run) Object.assign(run, x.run);
      else if (x.file) run.files.push(x.file);
      else if (x.undo !== undefined && run.files[x.undo]) { if (x.note) run.files[x.undo].undoNote = x.note; else run.files[x.undo].undone = true; }
    }
    return run;
  }
  const runIds = () => fs.readdirSync(runsDir).map((f) => f.replace(/\.jsonl$/, "")).filter((id) => RUN_ID.test(id)).sort().reverse();
  function summary(id) {
    const run = readRun(id);
    const count = { moved: 0, copied: 0, binned: 0, skipped: 0, failed: 0, undone: 0, open: 0, bytes: 0 };
    for (const f of run.files) {
      count[f.status]++;
      if (f.undone) count.undone++;
      if (canPutBack(f)) count.open++;
      if (!["skipped", "failed"].includes(f.status)) count.bytes += f.size;
    }
    return { ...run, files: undefined, count };
  }

  function* execute(planned, options = {}) {
    const unlock = lock();
    try {
      const { vaults } = state();
      const id = `${Date.now()}-${newId()}`;
      const { rule } = planned;
      const started = Date.now();
      const work = carryOut(planned, { bin, runId: id, vaults, allowCrossing: options.allowCrossing, log: (file) => fs.appendFileSync(runFile(id), `${JSON.stringify({ file })}\n`, { mode: 0o600 }) });
      const crossed = crossings(rule, vaults).length > 0;
      fs.writeFileSync(runFile(id), `${JSON.stringify({ run: { rule: rule.id, name: rule.name, vault: rule.vault, action: rule.action, started, auto: planned.scheduled, crossed } })}\n`, { mode: 0o600 });
      try {
        for (const step of work) { yield step; if (options.stopped?.()) break; }
      } catch (e) { if (!readRun(id).files.length) fs.rmSync(runFile(id)); throw e; }
      return summary(id);
    } finally { unlock(); }
  }

  const api = {
    bin, state, execute, summary,
    plan(raw, options = {}) {
      const rule = cleanRule(raw);
      const wrong = problems(rule, kinds);
      if (wrong.length) throw new Error(wrong[0]);
      return plan(rule, { ...options, vaults: state().vaults, kinds, bin });
    },
    crossings: (raw) => crossings(cleanRule(raw), state().vaults),
    saveRule(raw) {
      const s = state();
      const rule = cleanRule(raw);
      const wrong = problems(rule, kinds);
      if (wrong.length) throw new Error(wrong.join(" "));
      if (rule.schedule.every !== "off" && crossings(rule, s.vaults).length) throw new Error("A rule that crosses the Membrane cannot run by itself. Turn its schedule off, or keep it inside one vault.");
      const at = s.rules.findIndex((r) => r.id === rule.id);
      const same = at >= 0 && JSON.stringify(s.rules[at].schedule) === JSON.stringify(rule.schedule);
      rule.since = same ? s.rules[at].since : Date.now(); // a new schedule starts now, not in the past
      if (at >= 0) s.rules[at] = rule; else s.rules.push(rule);
      save(s);
      return rule;
    },
    deleteRule(id) { const s = state(); s.rules = s.rules.filter((r) => r.id !== id); save(s); },
    setVault(vault, path) {
      if (!VAULTS.includes(vault)) throw new Error("Unknown vault.");
      const s = state();
      const target = path ? real(path) : "";
      if (target) {
        if (!target.startsWith("/") || target === "/") throw new Error("Choose a folder, not the whole computer.");
        const twin = VAULTS.find((v) => v !== vault && s.vaults[v] && real(s.vaults[v]) === target);
        if (twin) throw new Error(`That folder is already the ${VAULT_NAMES[twin]} vault.`);
      }
      s.vaults[vault] = target;
      save(s);
    },
    runs: (limit = 60) => runIds().slice(0, limit).map(summary),
    run: readRun,
    undo(id, only) {
      const unlock = lock();
      try {
        const { files } = readRun(id);
        const result = { back: 0, left: [] };
        for (let i = files.length - 1; i >= 0; i--) {
          if (!canPutBack(files[i]) || (Array.isArray(only) && !only.includes(i))) continue;
          const note = putBack(files[i], { bin, runId: id, index: i });
          fs.appendFileSync(runFile(id), `${JSON.stringify({ undo: i, note })}\n`);
          if (note) result.left.push({ file: files[i].from, note }); else result.back++;
        }
        return result;
      } finally { unlock(); }
    },
    /** Binned files older than 30 days are deleted for good, and old records go too. */
    cleanUp(now = Date.now()) {
      for (const d of fs.readdirSync(bin)) if (RUN_ID.test(d) && now - Number(d.slice(0, 13)) > 30 * DAY) fs.rmSync(join(bin, d), { recursive: true, force: true });
      for (const id of runIds().slice(LIMITS.runs)) if (!fs.existsSync(join(bin, id))) fs.rmSync(runFile(id), { force: true });
    },
    exportRules: () => JSON.stringify({ app: "symbiote-sorter", version: 1, rules: state().rules }, null, 2),
    /** Rules from a file arrive with their schedule off, so nothing starts by itself. */
    importRules(content) {
      let data;
      try { data = JSON.parse(content); } catch { throw new Error("This is not a Symbiote Leafcutter rules file."); }
      if (data?.app !== "symbiote-sorter" || !Array.isArray(data.rules)) throw new Error("This is not a Symbiote Leafcutter rules file.");
      const s = state();
      const added = data.rules.slice(0, 200).map((r) => { const rule = cleanRule({ ...r, id: "" }); rule.schedule.every = "off"; return rule; }).filter((r) => r.name);
      s.rules.push(...added);
      save(s);
      return added.length;
    },
    /** Called by the timer. Runs every rule that is due and returns what happened. */
    runDue(now = Date.now()) {
      const last = readJson(autoFile, {});
      const { rules, vaults } = state();
      const out = [];
      for (const rule of rules.filter((r) => isDue(r, last[r.id], now))) {
        if (crossings(rule, vaults).length) { out.push({ name: rule.name, held: true }); continue; }
        try {
          const planned = api.plan(rule, { scheduled: true, now });
          if (planned.files.some((f) => f.go)) {
            const work = execute(planned);
            let step = work.next();
            while (!step.done) step = work.next();
            out.push({ name: rule.name, count: step.value.count });
          }
        } catch (e) { out.push({ name: rule.name, error: e.message }); if (/Another run/.test(e.message)) continue; }
        last[rule.id] = now;
        writeJson(autoFile, last);
      }
      api.cleanUp(now);
      return out;
    },
  };
  return api;
}
