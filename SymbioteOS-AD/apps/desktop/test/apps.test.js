import assert from "node:assert/strict";
import { mkdtempSync, mkdirSync, readFileSync, statSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import vm from "node:vm";
import { parseArgs } from "../src/apps.js";
import { checkPath, checkProgram, checkShow, RHEL_AI } from "../src/rules.js";
import { createServer, policyFor } from "../src/serve.js";
import { createStore } from "../src/store.js";

const apps = new URL("../../", import.meta.url);
const text = (p) => readFileSync(new URL(p, apps), "utf8");
const box = () => mkdtempSync(join(tmpdir(), "sos-"));
const load = (file, name, extra = {}) => vm.runInNewContext(`${text(file)};${name}`, { ...extra });

test("the command line picks an app and a full path", () => {
  assert.deepEqual(parseArgs(["x", "--app=code", "/a b/c.md"]), { name: "code", path: "/a b/c.md" });
  assert.deepEqual(parseArgs(["x", "--app=__proto__", "rel"]), { name: "notes", path: "" });
  assert.deepEqual(parseArgs(["/opt/x"]), { name: "notes", path: "" });
});

test("Notes stays inside the chosen vault", () => {
  const home = box(), vault = join(home, "vault"), c = { home, vault };
  for (const d of ["vault/.git", "other", "Archives"]) mkdirSync(join(home, d), { recursive: true });
  symlinkSync(join(home, "other"), join(vault, "way-out"));
  assert.equal(checkPath("notes", `${vault}/new/a.md`, c), join(vault, "new/a.md"));
  for (const bad of [`${vault}/../other/x`, `${vault}/.git/config`, `${vault}/way-out/x`, home, "/etc/passwd", "a.md", `${vault}/a\0`])
    assert.throws(() => checkPath("notes", bad, c), bad);
  assert.throws(() => checkPath("notes", `${vault}/a.md`, { home, vault: "" }));
  assert.throws(() => checkPath("notes", `${home}/Archives/x`, { home, vault: home }));
  assert.throws(() => checkPath("mail", `${vault}/a.md`, c));
});

test("Mail may only show its own attachments", () => {
  const home = box();
  assert.ok(checkShow("mail", `${home}/Downloads/Mail attachments/a.pdf`, { home }));
  assert.throws(() => checkShow("mail", `${home}/Downloads/a.pdf`, { home }));
});

test("each app runs only its own programs", () => {
  const home = box(), vault = join(home, "v"); mkdirSync(vault);
  const c = { home, vault, tmp: "/tmp", mailHelper: "/opt/h.py" };
  const ok = (p, cmd, ...a) => assert.doesNotThrow(() => checkProgram(p, cmd, a, undefined, c), `${cmd} ${a}`);
  const no = (p, cmd, ...a) => assert.throws(() => checkProgram(p, cmd, a, undefined, c), undefined, `${cmd} ${a}`);
  ok("notes", "git", "push"); ok("notes", "git", "push", "-u", "origin", "claude/x"); ok("notes", "env", ...RHEL_AI);
  ok("notes", "git", "add", "--", `${vault}/a.md`); ok("notes", "git", "commit", "-m", "-x", "--", `${vault}/a.md`);
  no("notes", "git", "push", "--force"); no("notes", "git", "push", "-u", "origin", "--mirror"); no("notes", "git", "add", "--", `${home}/k`);
  no("notes", "git", "add", "--"); no("notes", "git", "-c", "alias.x=!sh", "x"); no("notes", "bash", "-c", "id"); no("notes", "env", "sh");
  no("notes", "goose", "session"); no("notes", "python3", "-I", "/opt/h.py");
  ok("mail", "python3", "-I", "/opt/h.py"); no("mail", "python3", "-c", "1"); no("mail", "git", "push");
  ok("mail", "secret-tool", "store", "--label=Proton Mail Bridge (Symbiote Synapse)", "service", "symbiote-mail", "account", "a@b.example");
  no("mail", "secret-tool", "lookup", "service", "symbiote-mail"); ok("code", "bash", "-lic", "id");
});

test("saved items survive a restart and stay private", async () => {
  const file = join(box(), "d", "items.json"), a = createStore(file);
  await Promise.all([a.set("sos_items/1", { t: "x" }), a.set("sos_items/2", { t: "y" })]);
  await a.delete("sos_items/1");
  assert.deepEqual(await createStore(file).list("sos_items"), [{ id: "2", data: { t: "y" } }]);
  assert.equal(statSync(file).mode & 0o777, 0o600);
  await assert.rejects(async () => a.set("../x", {}));
});

test("the page server keeps to its folder and sets a strict policy", async () => {
  const web = box(), page = box();
  writeFileSync(join(web, "index.html"), "<html><head></head><script>1</script>"); writeFileSync(join(page, "bridge.js"), "2");
  const get = (p, host = "notes") => createServer({ web, page, host: "notes" })(new Request(`sos://${host}${p}`));
  const r = await get("/index.html");
  assert.match(r.headers.get("content-security-policy"), /default-src 'none'.*sha256-/);
  assert.match(await r.text(), /_shell\/bridge\.js/);
  assert.equal(await (await get("/_shell/bridge.js")).text(), "2");
  assert.equal((await get("/%2e%2e%2f%2e%2e%2fetc/passwd")).status, 404);
  assert.equal((await get("/index.html", "mail")).status, 404);
  assert.doesNotMatch(policyFor(""), /https?:/);
});

test("the two copies of the RHEL AI file match each other and the rule", () => {
  assert.equal(text("symbiote-notes/rhel-ai.js"), text("symbiote-code/rhel-ai.js"));
  assert.deepEqual([...load("symbiote-notes/rhel-ai.js", "RHEL_AI").ARGS], RHEL_AI);
});

test("git status is read with odd names, renames and conflicts", () => {
  const s = load("symbiote-notes/sync.js", "VAULT_SYNC");
  const r = s.parse("## main...origin/main [ahead 2, behind 1]\0 M a é.md\0R  new.md\0old.md\0?? x -> y.md\0UU c.md\0");
  assert.deepEqual([r.branch, r.upstream, r.ahead, r.behind], ["main", true, 2, 1]);
  assert.deepEqual([...r.files.map((f) => [f.path, f.code, f.from || "", f.conflict]).map(String)], ["a é.md,M,,false", "new.md,R,old.md,false", "x -> y.md,U,,false", "c.md,U,,true"]);
  assert.equal(s.webUrl("https://me:token@github.com/a/b.git\n"), "https://github.com/a/b");
  assert.equal(s.webUrl("git@github.com:a/b.git"), "https://github.com/a/b");
});

test("no colours from outside the brand kit are left", () => {
  for (const f of ["symbiote-code/app.css", "symbiote-code/app.js", "symbiote-notes/index.html", "content-calendar-mail/mail.css"])
    assert.doesNotMatch(text(f), /#(c41f80|e0359a|3a0033|85004f|1f1330|ff7ab8)/i, f);
});
