// Draws the PNG icons from mark.svg. Needs Playwright: NODE_PATH=$(npm root -g) node icons/draw.cjs
const { chromium } = require("playwright");
const { readFileSync, mkdirSync } = require("node:fs");
const { join } = require("node:path");
(async () => {
  const svg = readFileSync(join(__dirname, "mark.svg"), "utf8"), res = join(__dirname, "../android/res/mipmap-xxxhdpi");
  mkdirSync(res, { recursive: true });
  const browser = await chromium.launch(), page = await browser.newPage();
  const draw = async (path, size, inner, art) => {
    await page.setViewportSize({ width: size, height: size });
    await page.setContent(`<body style="margin:0;display:grid;place-items:center;height:100vh">${art.replace("<svg ", `<svg width="${inner}" height="${inner}" `)}`);
    await page.screenshot({ path, omitBackground: true });
  };
  await draw(join(__dirname, "symbiote-office.png"), 256, 256, svg);
  await draw(join(res, "ic_launcher.png"), 192, 192, svg);
  // Android cuts its own shape out of the front layer, so the art stays in the middle.
  await draw(join(res, "ic_front.png"), 432, 310, svg.replace(/<rect width="512"[^>]*>/, ""));
  await browser.close();
})();
