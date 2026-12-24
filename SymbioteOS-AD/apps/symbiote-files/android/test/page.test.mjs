// Drives the phone's page by touch, with the phone's real Java engine behind it.
// Build the app first, then: NODE_PATH=$(npm root -g) node --test android/test/page.test.mjs
import assert from "node:assert/strict";
import { execFileSync, spawn } from "node:child_process";
import * as fs from "node:fs";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";

const here = join(dirname(fileURLToPath(import.meta.url)), "..");
let chromium, devices;
try { ({ chromium, devices } = createRequire(import.meta.url)("playwright")); } catch { /* Playwright is optional */ }
const ui = join(here, "out/assets/ui");
const PNG = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAoAAAAKCAYAAACNMs+9AAAAFUlEQVR42mNk+M9Qz0AEYBxVSF+FABJADveWkH6oAAAAAElFTkSuQmCC", "base64");

test("the phone app by touch", { skip: !chromium || !fs.existsSync(ui) ? "needs Playwright and a built app" : false }, async (t) => {
  const box = fs.realpathSync(fs.mkdtempSync(join(tmpdir(), "phone-")));
  const phone = join(box, "phone");
  for (const d of ["phone", "card", "app", "classes"]) fs.mkdirSync(join(box, d));
  const put = (p, data = p) => { fs.mkdirSync(dirname(join(phone, p)), { recursive: true }); fs.writeFileSync(join(phone, p), data); };
  for (const f of ["Download/ticket.pdf", "Download/podcast.mp3", "Download/recipe.txt", "Work/timesheet.csv", "Colony/phone-setup.md"]) put(f);
  for (const f of ["Download/trail.png", "Pictures/lake.png", "Pictures/hill.png"]) put(f, process.env.PHOTO ? fs.readFileSync(process.env.PHOTO) : PNG);
  const jar = fs.readdirSync(join(here, "libs")).filter((f) => /^(json|zip4j|xz|commons|libarchive).*\.jar$/.test(f)).map((f) => join(here, "libs", f)).join(":");
  execFileSync("javac", ["-nowarn", "-d", join(box, "classes"), "-cp", jar, join(here, "src/os/symbiote/files/Engine.java"), join(here, "src/os/symbiote/files/Archives.java"), join(here, "test/Harness.java")], { stdio: "pipe" });
  const java = spawn("java", ["-cp", `${join(box, "classes")}:${jar}`, "os.symbiote.files.Harness", ui, phone, join(box, "card"), join(box, "app")], { stdio: ["ignore", "pipe", "ignore"] });
  const url = await new Promise((ok) => { java.stdout.once("data", (d) => ok(String(d).trim())); });
  const browser = await chromium.launch();
  t.after(async () => { await browser.close(); java.kill(); fs.rmSync(box, { recursive: true, force: true }); });
  const context = await browser.newContext({ ...devices["Pixel 7"] });
  await context.addInitScript(() => { window.FilesPhone = { call: async (id, name, json) => window.filesReply(id, await (await fetch(`/call/${name}`, { method: "POST", body: json })).json()) }; });
  const page = await context.newPage();
  page.setDefaultTimeout(8000);
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  page.on("console", (m) => { if (m.type() === "error") errors.push(m.text()); });
  // Outside Android the page talks to the test server, which its own rules rightly forbid.
  await page.route("**/index.html", async (route) => { const r = await route.fetch(); await route.fulfill({ response: r, body: (await r.text()).replace("connect-src symfiles:", "connect-src 'self'") }); });
  const shot = async (name) => { if (process.env.SHOTS) await page.screenshot({ path: join(process.env.SHOTS, `phone-${name}.png`) }); };
  const item = (name) => page.getByRole("option").filter({ has: page.getByText(name, { exact: true }) });
  const place = (name) => page.locator("#places").getByRole("button", { name }).first();
  const press = (name) => page.getByRole("button", { name, exact: true }).tap();
  const back = () => page.evaluate(() => window.filesEvent({ kind: "back" }));

  await page.goto(url);
  await place(/^Work/).waitFor();
  assert.equal(await place(/^Symbiote OS/).count(), 0); // that vault stays on the computer
  for (const [dir, vault] of [["Work", "Work/Personal"], ["Colony", "Symbiote Colony"]]) {
    await page.locator("#places").getByRole("button", { name: /^Phone storage/ }).first().tap();
    await item(dir).tap();
    await press("More");
    await page.getByRole("menuitem", { name: `Use as ${vault}` }).tap();
    await page.getByText(`This folder is now the ${vault} vault.`).waitFor();
    await press("Places");
  }
  await shot("1-places");
  await place("Downloads").tap();
  await item("trail.png").locator("img").waitFor();
  await shot("2-downloads");

  // A tap on the icon chooses, taps add more, back lets go.
  await item("ticket.pdf").locator(".face").tap();
  await item("recipe.txt").tap();
  assert.equal(await page.locator("#picked b").textContent(), "2");
  await shot("3-chosen");
  await back();
  assert.equal(await page.locator("#picked").isVisible(), false);
  await item("recipe.txt").tap();
  await page.locator("#sheet pre").getByText("Download/recipe.txt").waitFor();
  await back();

  await press("Places");
  await place(/^Work/).tap();
  await item("timesheet.csv").locator(".face").tap();
  await press("Copy");
  await press("Places");
  await place(/^Symbiote Colony/).tap();
  await press("Copy here");
  await page.getByRole("heading", { name: "Cross the Membrane?" }).waitFor();
  await shot("4-membrane");
  await press("Approve crossing and copy 1 item");
  await item("timesheet.csv").waitFor();
  assert.ok(fs.existsSync(join(phone, "Colony/timesheet.csv")));
  await page.locator("#toast").getByRole("button", { name: "Undo" }).tap();
  await item("timesheet.csv").waitFor({ state: "detached" });

  // Compress with a password, look inside, extract, change and undo.
  await press("Places");
  await place("Downloads").tap();
  await item("trail.png").locator(".face").tap();
  await item("recipe.txt").tap();
  await press("More for these files");
  await page.getByRole("menuitem", { name: "Compress" }).tap();
  await page.getByLabel("Name", { exact: true }).fill("Trip");
  await page.getByPlaceholder("Password, if you want one").fill("pw");
  await shot("5-compress");
  await press("Compress");
  await page.getByText(/^Trip\.zip made/).waitFor();
  assert.equal(await page.locator("#picked b").textContent(), "1"); // the new archive is chosen
  await back();
  await item("Trip.zip").tap();
  await item("recipe.txt").waitFor();
  await page.getByText("This archive has a password.").waitFor();
  await item("recipe.txt").tap();
  await page.getByRole("heading", { name: "Password for Trip.zip" }).waitFor();
  await page.getByLabel("Password", { exact: true }).fill("no");
  await press("Open");
  await page.getByText("That password is wrong").waitFor();
  await shot("6-password");
  await page.getByLabel("Password", { exact: true }).fill("pw");
  await press("Open");
  await page.locator("#sheet pre").getByText("Download/recipe.txt").waitFor();
  await back();
  await shot("7-archive");
  await item("recipe.txt").locator(".face").tap();
  await press("Remove");
  await page.locator("#sheet").getByRole("button", { name: "Remove", exact: true }).tap();
  await item("recipe.txt").waitFor({ state: "detached" });
  await page.locator("#toast").getByRole("button", { name: "Undo" }).tap();
  await item("recipe.txt").waitFor();
  await press("Extract all");
  await press("Here");
  await item("Trip").waitFor();
  assert.equal(fs.readFileSync(join(phone, "Download/Trip/recipe.txt"), "utf8"), "Download/recipe.txt");
  await shot("8-extracted");
  await back();

  // Into another vault it asks, and does nothing without a yes.
  await press("Places");
  await place(/^Work/).tap();
  await item("timesheet.csv").locator(".face").tap();
  await press("More for these files");
  await page.getByRole("menuitem", { name: "Compress" }).tap();
  await press("Compress");
  await item("timesheet.zip").waitFor();
  await press("Extract");
  await press("Another folder");
  await place(/^Symbiote Colony/).tap();
  await press("Extract here");
  await page.getByRole("heading", { name: "Cross the Membrane?" }).waitFor();
  await shot("9-membrane-extract");
  await page.locator("#sheet").getByRole("button", { name: "Cancel" }).tap();
  assert.equal(fs.existsSync(join(phone, "Colony/timesheet.csv")), false);
  await press("Extract here");
  await press("Approve crossing and extract");
  await item("timesheet.csv").waitFor();
  await page.locator("#toast").getByRole("button", { name: "Undo" }).tap();
  await item("timesheet.csv").waitFor({ state: "detached" });
  await page.locator("#paste").waitFor({ state: "hidden" });

  // Copies go into a zip.
  await item("phone-setup.md").locator(".face").tap();
  await press("Copy");
  await press("Places");
  await place("Downloads").tap();
  await item("Trip.zip").tap();
  await press("Add here");
  await item("phone-setup.md").waitFor();

  await press("Places");
  await place("Bin").tap();
  await item("timesheet.csv").first().waitFor();
  await page.getByText("Files are deleted for good after 30 days.").waitFor();
  for (let i = 0; i < 12 && !(await page.evaluate(() => document.body.classList.contains("at-places"))); i++) { await back(); await page.waitForTimeout(60); }
  await place("Downloads").waitFor(); // back always ends on the first screen
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
  assert.deepEqual(errors, []);
});
