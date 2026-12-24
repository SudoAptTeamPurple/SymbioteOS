// Draws the PNG icon from ui/icons/mark.svg. Needs Playwright: NODE_PATH=$(npm root -g) node icons.js
import { createRequire } from "node:module";
import { readFileSync } from "node:fs";
const { chromium } = createRequire(import.meta.url)("playwright");
const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 256, height: 256 } });
await page.setContent(`<body style="margin:0">${readFileSync(new URL("ui/icons/mark.svg", import.meta.url), "utf8").replace("<svg ", '<svg width="256" height="256" ')}`);
await page.screenshot({ path: new URL("icons/symbiote-stylet.png", import.meta.url).pathname, omitBackground: true });
await browser.close();
