// Symbiote Orbweaver hook: runs inside the engine for the Symbiote profile only.
// Gives the browser its own name (window title, menus, About page), its own
// new tab page and a VPN status button. Every step is wrapped so a failure in
// one never breaks the browser; results go to ~/.local/share/symbiote-browser/hook.log
(function () {
  "use strict";
  const { classes: Cc, interfaces: Ci } = Components;
  const NAME = "Symbiote Orbweaver";
  const profD = Services.dirsvc.get("ProfD", Ci.nsIFile);
  const dataDir = profD.parent.path;
  const fileUrl = (rel) => "file://" + dataDir + "/" + rel;
  const START = fileUrl("start/index.html");
  const ABOUT = fileUrl("start/about.html");
  const BRAND = /(Mozilla\s+)?Firefox(\s+ESR)?|Nightly|Mozilla/g;
  const log = [];
  const note = (m) => { log.push(new Date().toISOString() + " " + m); };
  let IO; // file access, borrowed from the first window: this scope has none in newer engines
  const flush = () => { try { IO.writeUTF8(dataDir + "/hook.log", log.slice(-80).join("\n") + "\n"); } catch (e) {} };
  const safe = (label, fn) => { try { fn(); note("ok " + label); } catch (e) { note("FAIL " + label + ": " + e); } };

  note("hook loaded, version " + Services.appinfo.version);

  // New tab opens the SymbioteOS start page.
  safe("newtab", () => {
    const { AboutNewTab } = ChromeUtils.importESModule("resource:///modules/AboutNewTab.sys.mjs");
    AboutNewTab.newTabURL = START;
  });

  // VPN status button in the toolbar.
  const STATE_FILE = dataDir + "/start/status.js";
  let vpnState = { state: "off", tip: "Symbiote: reading network status" };
  async function readState() {
    try {
      const txt = await IO.readUTF8(STATE_FILE);
      const net = JSON.parse(txt.replace(/^[^{]*/, "").replace(/;\s*$/, ""));
      const ifs = (net.interfaces || []).filter((i) => i.group !== "guard" && i.up);
      const dev = ((net.route || {}).v4 || {}).dev;
      const via = ifs.find((i) => i.name === dev);
      const names = { tailscale: "Tailscale", wireguard: "WireGuard", proton: "ProtonVPN", tunnel: "VPN" };
      if (via) vpnState = { state: "on", tip: "Traffic goes through " + names[via.group] + " (" + dev + ")" };
      else if (ifs.length) vpnState = { state: "partial", tip: "A VPN is up but is not the default route" };
      else vpnState = { state: "off", tip: "No VPN connected" };
    } catch (e) { vpnState = { state: "off", tip: "Network status unavailable" }; }
  }
  safe("vpn-widget", () => {
    let CustomizableUI;
    try { // newer engines
      ({ CustomizableUI } = ChromeUtils.importESModule("moz-src:///browser/components/customizableui/CustomizableUI.sys.mjs"));
    } catch (e) {
      ({ CustomizableUI } = ChromeUtils.importESModule("resource:///modules/CustomizableUI.sys.mjs"));
    }
    CustomizableUI.createWidget({
      id: "symbiote-vpn-button",
      type: "button",
      label: "VPN status",
      tooltiptext: "VPN status",
      defaultArea: CustomizableUI.AREA_NAVBAR,
      onCommand(e) {
        const w = e.target.ownerGlobal;
        w.openTrustedLinkIn(START, "tab");
      },
      onCreated(node) {
        node.setAttribute("data-symbiote-state", vpnState.state);
        const win = node.ownerGlobal;
        IO = IO || win.IOUtils;
        const tick = async () => {
          if (win.closed) return;
          await readState();
          node.setAttribute("data-symbiote-state", vpnState.state);
          node.setAttribute("tooltiptext", vpnState.tip);
          node.setAttribute("label", "VPN");
        };
        tick();
        win.setInterval(tick, 10000);
      },
    });
  });

  function rebrand(root) {
    // Replace the engine's name in visible menu and panel text.
    const els = root.querySelectorAll ? root.querySelectorAll("[label],[value],[aria-label],[tooltiptext],[title]") : [];
    for (const el of els) {
      for (const a of ["label", "value", "aria-label", "tooltiptext", "title"]) {
        const v = el.getAttribute && el.getAttribute(a);
        if (v && BRAND.test(v)) { BRAND.lastIndex = 0; el.setAttribute(a, v.replace(BRAND, NAME)); }
        BRAND.lastIndex = 0;
      }
    }
  }

  function setupWindow(win) {
    const doc = win.document;
    IO = IO || win.IOUtils;
    const fix = (s) => s.replace(BRAND, NAME);

    safe("title", () => {
      const t = doc.querySelector("title");
      const apply = () => {
        const cur = doc.title;
        if (cur && BRAND.test(cur)) { BRAND.lastIndex = 0; doc.title = fix(cur); }
        BRAND.lastIndex = 0;
      };
      apply();
      new win.MutationObserver(apply).observe(t, { childList: true, characterData: true, subtree: true });
      doc.documentElement.setAttribute("titlemodifier", NAME);
    });

    safe("about", () => {
      win.openAboutDialog = function () { win.openTrustedLinkIn(ABOUT, "tab"); };
    });

    safe("menus", () => {
      rebrand(doc);
      for (const ev of ["popupshowing", "popupshown"]) {
        doc.addEventListener(ev, (e) => win.setTimeout(() => rebrand(e.target), 0));
      }
      // Panels (the app menu) are built lazily.
      new win.MutationObserver((muts) => {
        for (const m of muts) for (const n of m.addedNodes) if (n.nodeType === 1) rebrand(n);
      }).observe(doc.documentElement, { childList: true, subtree: true });
    });

    safe("home", () => {
      win.setTimeout(() => {
        const b = doc.getElementById("home-button");
        if (b) b.setAttribute("tooltiptext", "SymbioteOS start page");
      }, 1500);
    });
    note("window set up");
    flush();
  }

  Services.obs.addObserver((subject) => safe("window", () => setupWindow(subject)), "browser-delayed-startup-finished");
  flush();
})();
