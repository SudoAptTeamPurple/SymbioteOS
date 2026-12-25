// Symbiote Orbweaver start page. Reads status.js (written by the launcher from
// local network state) and keeps shortcuts in localStorage. The only outside
// request is the optional "Check public IP" button.
(function () {
  "use strict";
  var $ = function (id) { return document.getElementById(id); };
  function el(tag, attrs, kids) {
    var n = document.createElement(tag);
    for (var k in attrs || {}) {
      if (k === "text") n.textContent = attrs[k];
      else if (k === "cls") n.className = attrs[k];
      else n.setAttribute(k, attrs[k]);
    }
    (kids || []).forEach(function (c) { if (c) n.appendChild(c); });
    return n;
  }
  var store = {
    get: function (k, d) { try { var v = localStorage.getItem("symbiote-browser." + k); return v ? JSON.parse(v) : d; } catch (e) { return d; } },
    set: function (k, v) { try { localStorage.setItem("symbiote-browser." + k, JSON.stringify(v)); } catch (e) {} }
  };

  // ---- Clock ----
  function tick() {
    var d = new Date();
    $("time").textContent = d.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
    $("date").textContent = d.toLocaleDateString([], { weekday: "long", day: "numeric", month: "long" });
    var h = d.getHours();
    $("greet").textContent = (h < 5 ? "Late night" : h < 12 ? "Good morning" : h < 18 ? "Good afternoon" : "Good evening") + " on SymbioteOS";
  }
  tick(); setInterval(tick, 10000);

  // ---- Search ----
  var ENGINES = {
    "DuckDuckGo": "https://duckduckgo.com/?q=",
    "Startpage": "https://www.startpage.com/do/search?query=",
    "Brave Search": "https://search.brave.com/search?q=",
    "Mojeek": "https://www.mojeek.com/search?q="
  };
  var engSel = $("engine");
  Object.keys(ENGINES).forEach(function (k) { engSel.appendChild(el("option", { value: k, text: k })); });
  engSel.value = store.get("engine", "DuckDuckGo");
  engSel.addEventListener("change", function () { store.set("engine", engSel.value); });

  var tailHosts = {};
  function toUrl(s) {
    s = s.trim();
    if (!s) return "";
    if (/^[a-z][a-z0-9+.-]*:\/\//i.test(s) || /^(about|file):/i.test(s)) return s;
    var host = s.split(/[\/:?#]/)[0].toLowerCase();
    var isIp = /^\d{1,3}(\.\d{1,3}){3}$/.test(host) || /^\[[0-9a-f:]+\]$/i.test(host);
    var isLocal = /\.(ts\.net|local|lan|home|internal|arpa)$/i.test(host) || host === "localhost";
    if (tailHosts[host] || isIp || isLocal) return "http://" + s;
    if (!/\s/.test(s) && /^[a-z0-9-]+(\.[a-z0-9-]+)+(:\d+)?([\/?#].*)?$/i.test(s)) return "https://" + s;
    return null;
  }
  $("search").addEventListener("submit", function (e) {
    e.preventDefault();
    var s = $("q").value; if (!s.trim()) return;
    var u = toUrl(s);
    location.href = u || (ENGINES[engSel.value] + encodeURIComponent(s.trim()));
  });

  // ---- Shortcuts ----
  var DEFAULT_LINKS = [
    { n: "Proton Mail", u: "https://mail.proton.me" },
    { n: "Proton Drive", u: "https://drive.proton.me" },
    { n: "Proton Calendar", u: "https://calendar.proton.me" },
    { n: "Proton Pass", u: "https://pass.proton.me" },
    { n: "Proton VPN", u: "https://account.protonvpn.com" },
    { n: "Tailscale admin", u: "https://login.tailscale.com/admin/machines" },
    { n: "GitHub", u: "https://github.com" },
    { n: "Claude", u: "https://claude.ai" }
  ];
  function drawLinks() {
    var ul = $("links"); ul.textContent = "";
    store.get("links", DEFAULT_LINKS).forEach(function (l, i) {
      var rm = el("button", { type: "button", cls: "rm ghost", "aria-label": "Remove " + l.n, text: "×" });
      rm.addEventListener("click", function () {
        var ls = store.get("links", DEFAULT_LINKS); ls.splice(i, 1); store.set("links", ls); drawLinks();
      });
      ul.appendChild(el("li", {}, [el("a", { href: l.u }, [el("span", { cls: "fav", text: l.n.charAt(0).toUpperCase() }), el("span", { text: l.n })]), rm]));
    });
  }
  drawLinks();
  document.querySelector(".add").addEventListener("toggle", function (e) { $("links").classList.toggle("editing", e.target.open); });
  $("addLink").addEventListener("submit", function (e) {
    e.preventDefault();
    var u = toUrl($("lnUrl").value) || ("https://" + $("lnUrl").value.trim());
    var ls = store.get("links", DEFAULT_LINKS); ls.push({ n: $("lnName").value.trim(), u: u }); store.set("links", ls);
    $("lnName").value = ""; $("lnUrl").value = ""; drawLinks();
  });
  $("resetLinks").addEventListener("click", function () { store.set("links", DEFAULT_LINKS); drawLinks(); });

  // ---- Network status ----
  var LABEL = { tailscale: "Tailscale", wireguard: "WireGuard", proton: "ProtonVPN", tunnel: "VPN tunnel" };
  function chip(text, state) {
    return el("span", { cls: "chip " + (state || "") }, [el("span", { cls: "dot" }), el("span", { text: text })]);
  }
  function draw(net) {
    if (!net) {
      $("route").textContent = "Network status isn't available. Open Symbiote Orbweaver from its launcher so it can read the VPN state.";
      return;
    }
    var ifs = net.interfaces || [], ts = net.tailscale || {}, nm = net.nm || [];
    var tunnels = ifs.filter(function (i) { return i.group !== "guard" && i.up; });
    var protonNm = nm.filter(function (c) { return /proton/i.test(c.name); })[0];
    var byDev = {}; ifs.forEach(function (i) { byDev[i.name] = i; });
    if (protonNm && byDev[protonNm.device]) byDev[protonNm.device].group = "proton";

    // Where does traffic go?
    var r4 = (net.route || {}).v4 || {}, dev = r4.dev || "";
    var via = byDev[dev], line;
    if (via && via.group === "tailscale") line = ["Traffic goes out through ", "Tailscale", ts.exitNode ? " exit node " + ts.exitNode + "." : "."];
    else if (via) line = ["Traffic goes out through ", (via.group === "proton" && protonNm ? protonNm.name : LABEL[via.group] || "a VPN"), " (" + dev + ")."];
    else if (dev) line = ["Traffic goes out through your normal connection (", dev, ")" + (tunnels.length ? ". A VPN is up but isn't the default route." : ", not a VPN.")];
    else line = ["No internet route found.", "", ""];
    var p = $("route"); p.textContent = "";
    p.appendChild(document.createTextNode(line[0])); p.appendChild(el("b", { text: line[1] })); p.appendChild(document.createTextNode(line[2]));

    // Chips
    var c = $("vpnChips"); c.textContent = "";
    if (ts.installed) {
      var tsOn = ts.state === "Running";
      c.appendChild(chip("Tailscale " + (tsOn ? "on" : (ts.state || "off").toLowerCase()), tsOn ? "on" : ""));
    } else c.appendChild(chip("Tailscale not installed"));
    var wg = ifs.filter(function (i) { return i.group === "wireguard" && i.up; });
    c.appendChild(chip(wg.length ? "WireGuard " + wg.map(function (i) { return i.name; }).join(", ") : "WireGuard off", wg.length ? "on" : ""));
    var pv = ifs.filter(function (i) { return i.group === "proton" && i.up; });
    c.appendChild(chip(pv.length || protonNm ? "ProtonVPN on" + (protonNm ? " · " + protonNm.name.replace(/^Proton ?VPN ?/i, "") : "") : "ProtonVPN off", pv.length || protonNm ? "on" : ""));
    if (net.protonKillSwitch) c.appendChild(chip("Proton kill switch armed", "on"));
    ifs.filter(function (i) { return i.group === "tunnel" && i.up && !(protonNm && protonNm.device === i.name); })
      .forEach(function (i) { c.appendChild(chip("Tunnel " + i.name, "on")); });

    // Facts
    var f = $("facts"); f.textContent = "";
    function fact(k, v) { if (v) { f.appendChild(el("dt", { text: k })); f.appendChild(el("dd", { text: v })); } }
    if (ts.self && ts.state === "Running") {
      fact("This device", ts.self.dns || ts.self.name);
      fact("Tailnet IP", (ts.self.ips || []).join("  "));
      fact("MagicDNS", ts.magicDNS ? "on" + (ts.suffix ? " · " + ts.suffix : "") : "off");
    }
    tunnels.forEach(function (i) { if (i.group !== "tailscale") fact(i.name, (i.addrs || []).join("  ")); });
    fact("DNS", (net.dns || []).map(function (d) { return d.server + (d.link && d.link !== "resolv.conf" ? " (" + d.link.replace(/^Link \d+ \((.*)\)$/, "$1") + ")" : ""); }).join(", "));
    var up = new Date(net.updated);
    $("updated").textContent = "Status from " + (isNaN(up) ? net.updated : up.toLocaleTimeString()) + ", refreshes on its own.";

    // Banner
    var vpnOn = tunnels.length > 0 || !!protonNm;
    var b = $("banner"); b.hidden = vpnOn && !!via;
    $("bannerText").textContent = !vpnOn
      ? "No VPN is connected. Turn on Tailscale, WireGuard or ProtonVPN before browsing anything private."
      : "A VPN is up, but your internet traffic isn't going through it. Only tailnet or VPN addresses use the tunnel.";

    // Tailnet
    var peers = (ts.peers || []);
    $("tailnet").hidden = !(ts.state === "Running" && peers.length);
    $("tnName").textContent = ts.tailnet ? "· " + ts.tailnet : "";
    tailHosts = {};
    var box = $("peers"); box.textContent = "";
    peers.forEach(function (p) {
      tailHosts[(p.name || "").toLowerCase()] = 1;
      if (p.dns) tailHosts[p.dns.toLowerCase()] = 1;
      var host = ts.magicDNS && p.dns ? p.dns : (p.ips || [])[0] || p.name;
      var tags = [];
      if (p.exitNode) tags.push(el("span", { cls: "tag", text: "exit node" }));
      else if (p.exitOption) tags.push(el("span", { cls: "tag", text: "can be exit" }));
      box.appendChild(el("div", { cls: "peer" + (p.online ? "" : " off") }, [
        el("div", { cls: "nm" + (p.online ? " on" : "") }, [el("span", { cls: "dot" }), el("span", { text: p.name })].concat(tags)),
        el("div", { cls: "ip", text: (p.ips || [])[0] + (p.os ? " · " + p.os : "") }),
        el("div", { cls: "go" }, [
          el("a", { href: "http://" + host, text: "http" }),
          el("a", { href: "https://" + host, text: "https" })
        ])
      ]));
    });
  }

  function loadStatus() {
    var old = document.getElementById("statusJs");
    if (old) old.remove();
    var s = el("script", { id: "statusJs", src: "status.js?t=" + Date.now() });
    s.onload = function () { draw(window.SYM_NET); };
    s.onerror = function () { draw(null); };
    document.body.appendChild(s);
  }
  loadStatus(); setInterval(loadStatus, 15000);

  // ---- Public IP (on request only) ----
  $("ipBtn").addEventListener("click", function () {
    var out = $("ipOut"); out.textContent = "Checking…";
    fetch("https://ipinfo.io/json", { cache: "no-store", credentials: "omit", referrerPolicy: "no-referrer" })
      .then(function (r) { return r.json(); })
      .then(function (j) { out.textContent = j.ip + " · " + [j.city, j.country].filter(Boolean).join(", ") + (j.org ? " · " + j.org : ""); })
      .catch(function () { out.textContent = "Couldn't reach ipinfo.io (blocked, or no connection)."; });
  });
})();
