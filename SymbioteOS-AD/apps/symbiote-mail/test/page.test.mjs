// Drives the app's page by touch on a phone-sized screen, with the real mail engine and test mail servers behind it.
// Run through test/run.sh, which starts the servers and builds the harness.
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { existsSync, readFileSync, readdirSync } from "node:fs";
import { createRequire } from "node:module";
import { join } from "node:path";
import { createInterface } from "node:readline";
import { test } from "node:test";

const { chromium, devices } = createRequire(import.meta.url)("playwright");
const { UI, CLASSPATH, PORTS, SHOTS } = process.env;
const ports = JSON.parse(PORTS), PAGE = "https://mail.symbiote.invalid/";
const DOT = "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAoAAAAKCAYAAACNMs+9AAAAFUlEQVR42mNk+M9Qz0AEYBxVSF+FABJADveWkH6oAAAAAElFTkSuQmCC";
const TYPES = { html: "text/html", js: "text/javascript", css: "text/css", woff2: "font/woff2" };

test("mail and calendar by touch", async (t) => {
  const java = spawn("java", ["-cp", CLASSPATH, "os.symbiote.mail.Harness", join(ports.work, "ca.crt"), join(ports.work, "files")], { stdio: ["pipe", "pipe", "inherit"], env: { ...process.env, LC_ALL: "C.UTF-8" } });
  const waiting = new Map(), calls = [], outside = [], errors = [];
  let n = 0;
  createInterface({ input: java.stdout }).on("line", (l) => { const r = JSON.parse(l); waiting.get(r.n)?.(r); });
  const ask = (name, args) => new Promise((ok) => { waiting.set(++n, ok); java.stdin.write(`${JSON.stringify({ n, name, args })}\n`); });
  const browser = await chromium.launch();
  t.after(async () => { await browser.close(); java.stdin.end(); });
  const context = await browser.newContext({ ...devices["Pixel 7"], locale: "en-US", timezoneId: "America/New_York" });
  await context.route("**/*", (route) => { // the same rule as MainActivity.page
    const url = route.request().url(), name = url.startsWith(PAGE) ? url.slice(PAGE.length) : "";
    if (/^[a-z0-9-]+(\/[a-z0-9-]+)?\.(html|js|css|woff2)$/.test(name) && existsSync(join(UI, name))) return route.fulfill({ body: readFileSync(join(UI, name)), contentType: TYPES[name.split(".").pop()] });
    outside.push(url);
    return route.fulfill({ status: 404, body: "" });
  });
  await context.exposeFunction("phoneAsk", async (name, json) => {
    const args = JSON.parse(json);
    calls.push([name, args]);
    if (name === "picture") return { value: DOT };
    return ask(name, args);
  });
  await context.addInitScript(() => { window.MailPhone = { call: async (id, name, json) => window.mailReply(id, await window.phoneAsk(name, json)), ready() {} }; });
  const page = await context.newPage();
  page.setDefaultTimeout(5000);
  page.on("pageerror", (e) => errors.push(e.message));
  page.on("console", (m) => { if (m.type() === "error") errors.push(m.text()); });
  const shot = async (name) => { if (SHOTS) { await page.waitForTimeout(250); await page.screenshot({ path: join(SHOTS, `${name}.png`) }); } };
  const press = (name, exact = true) => page.getByRole("button", { name, exact }).tap();
  const field = (name) => page.getByLabel(name, { exact: true });
  const back = () => page.evaluate(() => window.mailEvent({ kind: "back" }));
  const says = (text) => page.getByText(text).first().waitFor();
  const top = (text) => page.locator("#top h1").getByText(text, { exact: true }).waitFor();
  const fits = async (where) => assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth && document.getElementById("main").scrollWidth <= document.getElementById("main").clientWidth), `${where} is wider than the screen`);

  let broken = false; // each step starts where the last one ended
  const step = (name, job) => t.test(name, { skip: broken }, async () => { try { await job(); } catch (e) { broken = true; await shot("failed"); throw e; } });

  await step("the calendar works without an account", async () => {
    await page.goto(`${PAGE}index.html`);
    await says("Add your email");
    await press("Calendar");
    await page.locator(".day.today").waitFor();
    await press("Add");
    await field("Title").fill("Dive trip");
    await press("Save");
    await says("Saved.");
    assert.equal(calls.filter((c) => c[0] === "keepDiary").at(-1)[1][1].length, 1); // one reminder
    await page.locator(".event").tap();
    await press("Mark as done");
    await page.locator(".event.done").waitFor();
    await press("Undo");
    await page.locator(".event:not(.done)").waitFor();
    await fits("the calendar");
  });

  await step("Proton through Bridge, with its certificate checked by eye", async () => {
    await press("Mail");
    await press("Add an account");
    await field("Your email address").fill("remora@example.com");
    await press("My own domain is at Proton");
    await shot("0-bridge");
    await field("The computer's name or address in Tailscale").fill("localhost");
    await page.getByText("Ports and sign-in name").tap();
    await field("IMAP port").fill(String(ports.bridgeImap));
    await field("SMTP port").fill(String(ports.bridgeSmtp));
    await field("The password Bridge shows for this mailbox").fill("wrong");
    await press("Connect");
    await says("Is this your Bridge?");
    assert.match(await page.locator("#print").textContent(), /^([0-9A-F]{2}:){31}[0-9A-F]{2}$/);
    assert.ok(!calls.some((c) => c[0] === "save")); // no password before the yes
    await shot("0-fingerprint");
    await press("They are the same");
    await page.locator(".note.bad").waitFor();
    await field("The password Bridge shows for this mailbox").fill("bridge-pass");
    await page.getByLabel("Send mail").check(); await page.getByLabel("Change mail").check();
    await fits("the account form");
    await press("Connect");
    await says("Saturday dive plan");
    await shot("1-inbox");
    await fits("the list");
  });

  await step("reading a hostile email", async () => {
    await page.getByRole("button", { name: /Fresh this week at the harbor/ }).tap();
    const letter = page.frameLocator("iframe");
    await letter.getByText("Mussels, kelp and warm bread").waitFor();
    await page.waitForTimeout(400);
    assert.equal(await page.title(), "Symbiote Synapse");
    assert.deepEqual(outside, []);
    assert.doesNotMatch(await page.locator("iframe").getAttribute("srcdoc"), /<script|javascript:|\son\w+\s*=|track\.example/i);
    assert.equal(await letter.locator("form, input, script, iframe, svg, meta[http-equiv=refresh]").count(), 0);
    assert.ok((await letter.locator("img[alt='Harbor Market']").getAttribute("src")).startsWith("data:image/png"));
    await fits("an email");
    await shot("2-read");
    await press("Show 1 picture");
    await page.waitForFunction(() => document.querySelector("iframe").contentDocument.querySelector("img[alt=Mussels]").src.startsWith("data:"));
    assert.deepEqual(calls.filter((c) => c[0] === "picture").map((c) => c[1][0]), ["https://pictures.example/mussels.png"]);
    await letter.getByText("www.harbormarket.example").tap();
    await says("Careful: the email says harbormarket.example, but the link goes to evil.example.");
    assert.ok(!calls.some((c) => c[0] === "link"));
    await back();
    await letter.getByText("odd").dispatchEvent("click"); // Playwright misses small targets in a zoomed frame
    await says("That link does not lead anywhere.");
    await page.waitForTimeout(200);
    assert.equal(await page.title(), "Symbiote Synapse");
    assert.ok(!calls.some((c) => c[0] === "link"));
    await back();
    await page.getByRole("button", { name: /Fresh this week/ }).waitFor();
  });

  await step("an invitation goes to the calendar", async () => {
    await page.getByRole("button", { name: /Invitation: Reef survey planning/ }).tap();
    await press("Add to calendar");
    await says("This does not answer the sender.");
    await shot("3-invitation");
    await page.locator("#sheet").getByRole("button", { name: "Add to calendar" }).tap();
    await top("Jan 2027");
    await page.locator(".event").getByText("Reef survey planning").waitFor();
    await says("12:00 PM to 12:30 PM");
    await press("Mail");
    await says("Saturday dive plan");
  });

  await step("search, archive, attachments", async () => {
    await press("Search");
    await field("Search sender or subject").fill("sticker"); await page.keyboard.press("Enter");
    await page.getByRole("button", { name: /Your sticker proof is ready/ }).tap();
    await says("This kind of file can run code.");
    await page.locator(".file").filter({ hasText: "Sticker proof" }).getByRole("button", { name: "Save" }).tap();
    await says("Saved Sticker proof ✓.pdf");
    await press("Archive");
    await says("Moved to Archive.");
    await back();
    await says("Saturday dive plan");
    await press("Accounts and folders");
    await press("Archive");
    await page.getByRole("button", { name: /Your sticker proof is ready/ }).waitFor();
    await press("Accounts and folders");
    await shot("4-folders");
    await press("Inbox");
  });

  await step("nothing is sent before the Membrane", async () => {
    await page.getByRole("button", { name: /Saturday dive plan/ }).tap();
    await page.locator("article").getByRole("button", { name: "Reply", exact: true }).tap();
    assert.equal(await field("Subject").inputValue(), "Re: Saturday dive plan");
    await field("Message").pressSequentially("I will be there. ");
    const note = (await ask("stage", ["list.txt", "tank\n"])).value;
    await page.evaluate((f) => window.mailEvent({ kind: "attached", files: [f], problem: "" }), note);
    await says("list.txt");
    await press("Review");
    await says("Cross the Membrane?");
    await shot("5-membrane");
    assert.ok(!calls.some((c) => c[0] === "send"));
    await press("Send to 1 person");
    await page.locator("#toast").getByText("Sent").waitFor();
    const sent = readdirSync(join(ports.work, "bridge-sent")).map((f) => JSON.parse(readFileSync(join(ports.work, "bridge-sent", f), "utf8")));
    assert.equal(sent.length, 1);
    assert.deepEqual(sent[0].to, ["ada@tidepool.example"]);
    assert.match(sent[0].raw, /I will be there\./); assert.match(sent[0].raw, /filename="?list\.txt/); assert.match(sent[0].raw, /In-Reply-To: </);
  });

  await step("an unsent message is not lost", async () => {
    await back();
    await press("Write");
    await field("Subject").fill("Half done");
    await back();
    await says("Keep this message?");
    await press("Keep it");
    await page.evaluate(() => write(fromMailto("mailto:maya@reef.example?subject=Hello%20there")));
    await says("Finish the other message first?");
    await press("Go to that message");
    assert.equal(await field("Subject").inputValue(), "Half done");
    await back(); await press("Discard");
    await says("Saturday dive plan");
  });

  await step("a repeating plan, one day deleted, files in and out", async () => {
    await press("Calendar");
    await press("Today");
    await press("Add");
    await field("Title").fill("Feed the reef tank");
    await page.getByRole("combobox", { name: "Type" }).selectOption("review");
    await page.getByRole("combobox", { name: "Repeats" }).selectOption("day");
    await field("Place").fill("Lab 2");
    await fits("the event form");
    await shot("7-edit");
    await press("Save");
    await press("Month after");
    await press("Month before");
    assert.ok(await page.locator(".marks .k-review").count() > 5);
    await press("Upcoming");
    await page.locator(".event").filter({ hasText: "Feed the reef tank" }).nth(1).tap();
    await says("Every day");
    await press("Delete");
    await press("Only this day");
    await says("Deleted that day.");
    const kept = () => calls.filter((c) => c[0] === "keepDiary").at(-1)[1][0];
    assert.equal(kept().find((x) => x.title === "Feed the reef tank").skip.length, 1);
    await press("More");
    await press("Share as .ics file");
    await page.waitForTimeout(200);
    const text = calls.filter((c) => c[0] === "shareText").at(-1)[1][1];
    assert.match(text, /RRULE:FREQ=DAILY/); assert.match(text, /EXDATE:/);
    const plan = ["BEGIN:VCALENDAR", "VERSION:2.0", ...[["b1@user", "🛠 BUILD — Phone launcher", 0, "13"], ["b2@user", "🚀 SHIP — Mail and Calendar", 1, "16"], ["b3@user", "⏳ DEADLINE — Permit papers", 2, "09"]].flatMap(([uid, name, d, h]) => { const day = new Date(Date.now() + d * 864e5).toISOString().slice(0, 10).replace(/-/g, ""); return ["BEGIN:VEVENT", `UID:${uid}`, `DTSTART:${day}T${h}0000`, `DTEND:${day}T${h}4500`, `SUMMARY:${name}`, "END:VEVENT"]; }), "END:VCALENDAR"].join("\r\n");
    await page.evaluate((s) => Cal.offer(s), plan);
    await press("Add 3 items");
    await says("Added.");
    await press("Today");
    await page.locator(".event").filter({ hasText: "Phone launcher" }).waitFor();
    await page.waitForTimeout(100); await page.evaluate(() => toast(""));
    await shot("6-calendar");
    await fits("a full month");
    await press("Upcoming"); await shot("8-upcoming");
    await press("Add"); await field("Title").fill("x"); await back(); await says("Discard your changes?"); await press("Discard");
    await page.evaluate(() => Cal.offer("not a calendar")); await says("Nothing to add"); await press("Close");
    await press("More"); await press("Email this week's plan");
    assert.match(await field("Message").inputValue(), /Phone launcher/);
    await back(); await press("Discard");
  });

  await step("sideways and with large text", async () => {
    await press("Month"); 
    await page.setViewportSize({ width: 915, height: 412 }); await fits("sideways");
    await page.setViewportSize({ width: 320, height: 640 }); await fits("a narrow phone");
    await press("Add"); await fits("the form on a narrow phone"); await back();
    await press("Mail"); await fits("the list on a narrow phone");
  });

  assert.deepEqual(outside, []);
  assert.deepEqual(errors.filter((e) => !/^Blocked script execution in 'about:srcdoc'/.test(e)), []); // the frame refuses even the test's own scripts
});
