// Started by the systemd timer, without a window: run the rules that are due.
import { spawnSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { dataFolder } from "./paths.js";
import { createStore } from "./store.js";

const kinds = JSON.parse(readFileSync(new URL("../web/kinds.json", import.meta.url), "utf8"));
const results = createStore(dataFolder(), kinds).runDue();
const lines = [];
for (const r of results) {
  const done = r.count ? r.count.moved + r.count.copied + r.count.binned : 0;
  const text = r.held ? "held at the Membrane, open the app to approve it" : r.error ? r.error : `${done} sorted${r.count.failed ? `, ${r.count.failed} failed` : ""}`;
  lines.push(`${r.name}: ${text}`);
}
if (lines.length) {
  console.log(lines.join("\n"));
  spawnSync("notify-send", ["--app-name=Symbiote Leafcutter", "--icon=symbiote-sorter", "Symbiote Leafcutter", lines.join("\n")], { stdio: "ignore" });
}
