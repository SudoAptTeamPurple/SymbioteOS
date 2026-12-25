// Draws ui/icons/symbiote-storydeck.png from mark.svg: npx electron icons.cjs (without a screen: xvfb-run -a …)
const { app, BrowserWindow } = require("electron");
const { readFileSync, writeFileSync } = require("node:fs");
app.disableHardwareAcceleration();
app.whenReady().then(async () => {
  const svg = readFileSync(`${__dirname}/ui/icons/mark.svg`, "utf8").replace("<svg ", '<svg width="256" height="256" ');
  const w = new BrowserWindow({ width: 256, height: 256, frame: false, transparent: true, show: false, webPreferences: { offscreen: true } });
  await w.loadURL(`data:text/html;charset=utf-8,${encodeURIComponent(`<body style="margin:0;overflow:hidden">${svg}`)}`);
  await new Promise((r) => setTimeout(r, 500));
  writeFileSync(`${__dirname}/ui/icons/symbiote-storydeck.png`, (await w.webContents.capturePage()).resize({ width: 256, height: 256 }).toPNG());
  app.quit();
});
