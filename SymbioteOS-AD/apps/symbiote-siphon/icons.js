// Draws every icon in overlay/ and desktop/ from mark.svg. Needs Playwright: NODE_PATH=$(npm root -g) node icons.js
const { chromium } = require("playwright");
const { readFileSync, writeFileSync, mkdirSync } = require("node:fs");
const { dirname } = require("node:path");
const mark = readFileSync(`${__dirname}/mark.svg`, "utf8");
const front = mark.replace(/<rect width="512"[^>]*>/, "");
// One colour only: status bar, themed icons, and the mark inside the app. No masks, so the app's SVG reader can draw it.
const shape = (fill) => `<path fill="${fill}" fill-rule="evenodd" d="M126 262C112 146 172 74 256 74s144 72 130 188c-2 18-22 24-36 12-14-11-32-11-46 0-14 12-34 12-48 0-14 12-34 12-48 0-14-11-32-11-46 0-14 12-34 6-36-12zM218 122v90c0 9 9 14 17 10l76-45c8-5 8-15 0-20l-76-45c-8-4-17 1-17 10z"/><g fill="none" stroke="${fill}" stroke-width="18" stroke-linecap="round"><path d="M256 306c0 32-34 36-34 66s46 34 46 62M174 310c-6 28-28 36-26 62M338 310c6 28 28 36 26 62"/></g><g fill="${fill}"><circle cx="222" cy="368" r="22"/><circle cx="268" cy="432" r="18"/><circle cx="148" cy="384" r="15"/><circle cx="364" cy="384" r="15"/></g>`;
const flat = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="66 66 380 390">${shape("#ffffff")}</svg>`;
const outline = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="66 66 380 390"><g fill="none" stroke="#ffffff" stroke-width="26" stroke-linecap="round" stroke-linejoin="round"><path d="M126 262C112 146 172 80 256 80s144 66 130 182c-2 18-22 24-36 12-14-11-32-11-46 0-14 12-34 12-48 0-14 12-34 12-48 0-14-11-32-11-46 0-14 12-34 6-36-12zM224 130v74l64-37zM256 306c0 32-34 36-34 66s46 34 46 62M174 310c-6 28-28 36-26 62M338 310c6 28 28 36 26 62"/></g></svg>`;
const banner = `<div style="width:320px;height:180px;background:#070709;color:#F3EFF8;display:flex;align-items:center;gap:10px;padding-left:18px;box-sizing:border-box;font:700 28px sans-serif">${front.replace("<svg ", '<svg width="110" height="110" ')}<span>Symbiote<br>Siphon</span></div>`;
(async () => {
  const browser = await chromium.launch();
  const page = await browser.newPage();
  const draw = async (path, w, h, html) => {
    const file = `${__dirname}/${path}`;
    mkdirSync(dirname(file), { recursive: true });
    await page.setViewportSize({ width: w, height: h });
    await page.setContent(`<body style="margin:0;display:grid;place-items:center;height:100vh">${html}`);
    await page.screenshot({ path: file, omitBackground: true });
  };
  const size = (art, n) => art.replace("<svg ", `<svg width="${n}" height="${n}" `);
  const text = (path, body) => { mkdirSync(dirname(`${__dirname}/${path}`), { recursive: true }); writeFileSync(`${__dirname}/${path}`, body); };
  text("overlay/icons/fladder_icon.svg", flat);
  text("overlay/icons/fladder_icon_outline.svg", outline);
  await draw("overlay/icons/fladder_notification_icon.png", 512, 512, size(flat, 500));
  for (const n of ["fladder_icon", "fladder_icon_desktop"]) await draw(`overlay/icons/production/${n}.png`, 512, 512, size(mark, 512));
  const res = "overlay/android/app/src";
  for (const [d, k] of Object.entries({ mdpi: 1, hdpi: 1.5, xhdpi: 2, xxhdpi: 3, xxxhdpi: 4 })) {
    await draw(`${res}/production/res/mipmap-${d}/ic_launcher.png`, 48 * k, 48 * k, size(mark, 48 * k));
    // Android cuts its own shape out of the front layer, so the art stays in the middle.
    await draw(`${res}/production/res/mipmap-${d}/ic_launcher_foreground.png`, 108 * k, 108 * k, size(front, 78 * k));
    await draw(`${res}/production/res/mipmap-${d}/ic_launcher_monochrome.png`, 108 * k, 108 * k, size(flat, 56 * k));
    await draw(`${res}/production/res/drawable-${d}/ic_notification.png`, 24 * k, 24 * k, size(flat, 23 * k));
    await draw(`${res}/main/res/drawable-${d}/ic_notification.png`, 24 * k, 24 * k, size(flat, 23 * k));
    for (const night of ["", "night-"]) await draw(`${res}/main/res/drawable-${night}${d}/splash.png`, 256 * k, 256 * k, size(front, 190 * k));
  }
  for (const d of ["drawable", "drawable-v21", "drawable-night", "drawable-night-v21"])
    await draw(`${res}/main/res/${d}/background.png`, 1, 1, '<i style="width:9px;height:9px;background:#070709"></i>');
  await draw(`${res}/main/res/drawable-nodpi/app_banner.png`, 320, 180, banner);
  await draw("desktop/os.symbiote.siphon.png", 512, 512, size(mark, 512));
  await browser.close();
})();
