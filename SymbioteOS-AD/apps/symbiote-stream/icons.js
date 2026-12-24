// Draws the PNG icons from mark.svg. Needs Playwright: NODE_PATH=$(npm root -g) node icons.js
const { chromium } = require("playwright");
const { readFileSync, mkdirSync } = require("node:fs");
(async () => {
  const svg = readFileSync(`${__dirname}/mark.svg`, "utf8");
  const browser = await chromium.launch();
  const page = await browser.newPage();
  const draw = async (path, size, inner, art) => {
    await page.setViewportSize({ width: size, height: size });
    await page.setContent(`<body style="margin:0;display:grid;place-items:center;height:100vh">${art.replace("<svg ", `<svg width="${inner}" height="${inner}" `)}`);
    await page.screenshot({ path: `${__dirname}/${path}`, omitBackground: true });
  };
  mkdirSync(`${__dirname}/app/src/main/res/mipmap-xxxhdpi`, { recursive: true });
  await draw("app/src/main/res/mipmap-xxxhdpi/ic_launcher.png", 192, 192, svg);
  // Android cuts its own shape out of the front layer, so the art stays in the middle.
  await draw("app/src/main/res/mipmap-xxxhdpi/ic_front.png", 432, 290, svg.replace(/<rect width="512"[^>]*>/, ""));
  await browser.close();
})();
