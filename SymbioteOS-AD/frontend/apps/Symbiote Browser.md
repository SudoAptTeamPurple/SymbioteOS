---
type: reference
created: 2026-12-16
updated: 2026-12-16
status: removed
tags: [apps, symbioteos-ad, browser, network]
---

# Symbiote Browser

A SymbioteOS browser built as a configuration layer on Debian's Firefox ESR (own profile, settings, orchid theme,
start page, launcher and icon), not a source build. Tuned for Tailscale, WireGuard and Proton VPN. Part of [[Apps Index]].

## What it did
- DNS over HTTPS off so MagicDNS, WireGuard DNS and Proton DNS work; single-word tailnet names resolve first;
  WebRTC limited to the default route; optional SOCKS proxy for Tailscale userspace; optional "require VPN".
- Start page with the default-route interface, VPN status and tailnet peers (local only).
- v1.1: deeper restyle plus an optional system hook (own window title, About page, new-tab page and a VPN button).
- Installer with no root (`bash install.sh`); the system hook needs `sudo bash install.sh --system-hook`.

## Change log
- **2026-12-16**: v1.0 built; v1.1 deep restyle and system hook after feedback that it "looked like Firefox with a different icon".
- **2026-12-16**: Added as a Browser tab in Symbiote Notes, then removed on request together with the desktop app.
  Uninstall: `bash ~/.local/share/symbiote-browser/pkg/install.sh --uninstall --purge`, and
  `sudo bash ~/.local/share/symbiote-browser/pkg/install.sh --remove-system-hook` if the hook was installed.

## Known limits
- Tested only in a sandbox with fake engine and VPN tools; never run on the admin desktop.
