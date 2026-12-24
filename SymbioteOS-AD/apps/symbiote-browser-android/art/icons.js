// Draws the PNG icons from mark.svg. Needs Playwright: NODE_PATH=$(npm root -g) node art/icons.js
const { chromium } = require("playwright");
const { readFileSync } = require("node:fs");
(async () => {
  const svg = readFileSync(`${__dirname}/mark.svg`, "utf8");
  const browser = await chromium.launch();
  const page = await browser.newPage();
  const draw = async (name, size, inner, art) => {
    await page.setViewportSize({ width: size, height: size });
    await page.setContent(`<body style="margin:0;display:grid;place-items:center;height:100vh">${art.replace("<svg ", `<svg width="${inner}" height="${inner}" `)}`);
    await page.screenshot({ path: `${__dirname}/../res/mipmap-xxxhdpi/${name}.png`, omitBackground: true });
  };
  await draw("ic_launcher", 192, 192, svg);
  // Android cuts its own shape out of the front layer, so the art stays in the middle.
  await draw("ic_front", 432, 320, svg.replace(/<rect width="512"[^>]*>/, ""));
  await browser.close();
})();
