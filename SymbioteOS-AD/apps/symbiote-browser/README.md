# Symbiote Orbweaver

The SymbioteOS web browser. It runs on the Firefox ESR engine that your system ships (RHEL 10, Debian 13, or Ubuntu with Mozilla's repository), with its own profile, the SymbioteOS brand kit look, a SymbioteOS start page and settings tuned for Tailscale, WireGuard and ProtonVPN. It sits next to any regular Firefox you have and doesn't touch it. Nothing needs root except installing the engine.

Called Symbiote Browser until 24 Dec 2026. The folder, the `symbiote-browser` command and the profile keep that name, so an update keeps your bookmarks, sign-ins and settings.

Built 16 Dec 2026. Window chrome, start page and icon are original SymbioteOS work; no Mozilla logos or names are used in them.

## Inside Symbiote Notes

Notes has a **Browser** button (sidebar, beside Code and Apps) and a Browser tab in the Apps panel. From there you can install the engine, install or update Symbiote Orbweaver (the package is embedded in the tab, no download folder needed), enable the SymbioteOS look (password prompt), open the browser or any address or tailnet device, see VPN status, change the two settings and run the check. Source: `notes-tab/` (`python3 build.py` writes `out/browser.html`, published as `apps/browser.html` in the Notes artifact).

## Install on the desktop (by hand)

From this folder:

```sh
bash install.sh --full
```

This installs the engine if it is missing, the browser for your user, and the system hook that gives the full SymbioteOS look (it only acts on the Symbiote profile, never on a regular Firefox). It asks for your password when one of those needs it.

**On Ubuntu**, `firefox` is a snap, which can't read the Symbiote profile, and there is no `firefox-esr` package. `--full` therefore adds [Mozilla's own package repository](https://support.mozilla.org/kb/manually-install-firefox-linux), after checking its signing key, and installs Firefox ESR from there. Your regular Firefox stays as it is.

**On RHEL 10**, Firefox comes as a Flatpak since 10.2, which can't take the Symbiote look. `--full` installs the `firefox` package (also an ESR) with `dnf` next to it.

To do the steps separately: install `firefox-esr` (`firefox` on RHEL), run `bash install.sh` (add `--default` to make it the default browser), then `sudo bash install.sh --system-hook` (undo with `--remove-system-hook`). After one launch, `symbiote-browser --doctor` shows whether the hook loaded.

Then open **Symbiote Orbweaver** from the app menu, or run `symbiote-browser`.
Update: run `bash install.sh --full` again. Remove: `bash install.sh --uninstall` (keeps your profile; add `--purge` to delete it too).

## What it does for VPNs

| Setting | Why |
|---|---|
| Browser DNS over HTTPS is off; the system resolver is used | Tailscale MagicDNS (`100.100.100.100`, `*.ts.net`, short names), WireGuard `DNS =` and ProtonVPN DNS and leak protection all work through it |
| Single word names are looked up first | `nas` opens your tailnet device instead of a web search |
| WebRTC only uses the default route address | Calls can't see your LAN or ISP address behind the VPN |
| No captive portal or connectivity pings, no DNS or link prefetching | No traffic before you ask for it |
| HTTPS first, with a one click fallback | Plain `http://` tailnet services still open |
| Optional SOCKS mode | `SYMBIOTE_SOCKS=localhost:1055` for Tailscale userspace networking |
| Optional VPN check | `SYMBIOTE_REQUIRE_VPN=1` asks before opening when no tunnel is up |

Settings live in `~/.config/symbiote-browser/config`. Your own `user_pref(...)` lines go in `~/.config/symbiote-browser/user-overrides.js`.

## Start page

Shows which interface your traffic leaves through (Tailscale exit node, ProtonVPN server, WireGuard or your normal connection), on/off chips for each VPN and Proton's kill switch, tailnet IP and MagicDNS, DNS servers, and your tailnet devices with http/https buttons. A warning bar appears when no VPN is up, or when one is up but isn't the default route. Search uses DuckDuckGo, Startpage, Brave Search or Mojeek. Shortcuts are editable. "Check public IP" calls ipinfo.io only when you press it.

The launcher refreshes the status every 15 seconds while the browser runs, using `ip`, `nmcli`, `resolvectl` and `tailscale status --json` locally (`bin/symbiote-netstatus`, Python 3).

## Files

- `install.sh`: installs to `~/.local/share/symbiote-browser`, `~/.local/bin`, the app menu and icon theme
- `bin/symbiote-browser`: launcher (refreshes prefs and theme on every start, then runs the engine with `--profile … --name SymbioteBrowser`)
- `bin/symbiote-netstatus`: writes `start/status.js`
- `profile/user.js`, `profile/chrome/userChrome.css`, `userContent.css`: preferences and theme
- `start/`: start page with the brand fonts (Syne, Inter and JetBrains Mono, SIL Open Font License, included so nothing is downloaded); `icons/`: app icon in 48 to 512 px
- `test/run-test.sh`: installs into a throwaway home with fake engine and VPN tools and checks everything

## The system hook

The ESR engine can load a small startup script (autoconfig). `--system-hook` writes `hook/symbiote.cfg` with `hook/symbiote-hook.js` inside it, because current engines refuse to run privileged scripts from the home folder. It acts only when the running profile path contains `/symbiote-browser/profile`. The hook:

- renames the window title, menus and panels to "Symbiote Orbweaver"
- replaces Help > About with SymbioteOS's own About page (with the engine's licence credit)
- makes New Tab open the SymbioteOS start page
- adds a shield **VPN button** to the toolbar (tick: traffic goes through a VPN, dash: VPN up but not the default route, slash: no VPN); click opens the start page
- every step is wrapped, so one failing never breaks the browser; results are written to `~/.local/share/symbiote-browser/hook.log`

`userChrome.css` follows the [[Brand-Kit]]: Void black, Symbiote purple, and no gold, which only marks walls. It gives pill tabs, a wide rounded address bar, a flat single toolbar, and hides Firefox View, Pocket, Sync/account, sidebar and feedback buttons.

The only thing root installs is two small files in the engine's folder (`symbiote.cfg` and `defaults/pref/symbiote-autoconfig.js`). Package updates may remove them; run `bash install.sh --full` again if the name goes back to Firefox.

## Limits

- Renaming is done at runtime on screen text, not in the engine's files. Rare strings (some about: pages, error pages, Settings text) can still say Firefox. Changing every one needs a source build (hours, about 40 GB, rebuilt for every security update).
- The hook, theme and start page were checked on a live Firefox 162 engine on 2026-12-23. If something looks wrong, run `symbiote-browser --doctor` and send the output.
- Default search engine in the address bar can't be set without a system-wide policy file, so the start page has its own search box.
- Tailscale and ProtonVPN running together fight over routes and DNS. See "VPN tips" on the start page.

## Build notes

- `bash install.sh` installs for the current user; `sudo bash install.sh --system-hook` adds the optional system hook.
- `python3 notes-tab/build.py` rebuilds `notes-tab/out/browser.html` (the Browser tab for Notes, with this package embedded); copy it to `symbiote-notes/apps/browser.html`.
- Test: `bash test/run-test.sh` (uses fake `tailscale`, `ip`, `nmcli`, `resolvectl`).
