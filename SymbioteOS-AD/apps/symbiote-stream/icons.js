// Draws every icon in overlay/ from mark.svg. Needs Playwright: NODE_PATH=$(npm root -g) node icons.js
const { chromium } = require("playwright");
const { readFileSync, mkdirSync } = require("node:fs");
const { dirname } = require("node:path");
const mark = readFileSync(`${__dirname}/mark.svg`, "utf8");
const front = mark.replace(/<rect width="512"[^>]*>/, "");
// One colour only, for the status bar and the start screen.
const flat = `<svg viewBox="0 0 24 24" xmlns="http://www.w3.org/2000/svg"><path fill="#fff" fill-rule="evenodd" d="M4.5 4h15A2.5 2.5 0 0 1 22 6.500v8a2.500 2.500 0 0 1-2.500 2.500h-15A2.500 2.500 0 0 1 2 14.500v-8A2.500 2.500 0 0 1 4.500 4zM10 7.300v6.400l5.500-3.200zM4 19h16v1.700H4z"/></svg>`;
const update = `<svg viewBox="0 0 24 24" xmlns="http://www.w3.org/2000/svg"><path fill="#fff" d="M11 3h2v9l3.500-3.500 1.400 1.400L12 15.800 6.100 9.900l1.400-1.400L11 12zM5 18h14v2H5z"/></svg>`;
const banner = `<div style="width:320px;height:180px;background:#070709;color:#F3EFF8;display:flex;align-items:center;gap:14px;padding-left:22px;box-sizing:border-box;font:700 28px sans-serif">${front.replace("<svg ", '<svg width="96" height="96" ')}<span>Symbiote<br>Lamprey</span></div>`;
const header = `<div style="width:1134px;height:671px;background:radial-gradient(circle at 85% 20%,rgba(157,92,255,.55),transparent 55%),radial-gradient(circle at 10% 90%,rgba(7,7,9,.6),transparent 60%)"></div>`;
(async () => {
  const browser = await chromium.launch();
  const page = await browser.newPage();
  const draw = async (path, w, h, html) => {
    const file = `${__dirname}/overlay/app/src/main/res/${path}`;
    mkdirSync(dirname(file), { recursive: true });
    await page.setViewportSize({ width: w, height: h });
    await page.setContent(`<body style="margin:0;display:grid;place-items:center;height:100vh">${html}`);
    await page.screenshot({ path: file, omitBackground: true });
  };
  const size = (art, n) => art.replace("<svg ", `<svg width="${n}" height="${n}" `);
  for (const [d, k] of Object.entries({ mdpi: 1, hdpi: 1.5, xhdpi: 2, xxhdpi: 3, xxxhdpi: 4 })) {
    await draw(`mipmap-${d}/ic_launcher.png`, 48 * k, 48 * k, size(mark, 48 * k));
    // Android cuts its own shape out of the front layer, so the art stays in the middle.
    await draw(`mipmap-${d}/ic_launcher_foreground.png`, 108 * k, 108 * k, size(front, 72 * k));
    await draw(`mipmap-${d}/ic_mono.png`, 108 * k, 108 * k, size(flat, 60 * k));
    await draw(`drawable-${d}/ic_newpipe_triangle_white.png`, 24 * k, 24 * k, size(flat, 24 * k));
    await draw(`drawable-${d}/ic_newpipe_update.png`, 24 * k, 24 * k, size(update, 24 * k));
  }
  await draw("mipmap-xhdpi/newpipe_tv_banner.png", 320, 180, banner);
  await draw("drawable-nodpi/background_header.png", 1134, 671, header);
  await browser.close();
})();
