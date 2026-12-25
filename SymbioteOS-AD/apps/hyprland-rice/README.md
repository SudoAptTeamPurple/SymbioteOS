# SymbioteOS Orchid rice for Hyprland

A complete Hyprland desktop in the SymbioteOS orchid look: berry, wine, plum and indigo with orchid violet and a red accent, the orchid wallpapers, and shortcuts for the Symbiote apps. Built for Debian 13 (trixie) on the desktop, 16 Dec 2026.

![preview](preview/symbiote-orchid-desktop.png)

## Install

```sh
cd ~/Downloads
tar xzf symbiote-hyprland.tar.gz
cd symbiote-hyprland
bash install.sh --deps      # first time: installs Hyprland and the tools it uses
```

Then log out, choose **Hyprland** on the login screen and log in. Next time you change something here, plain `bash install.sh` is enough (it reloads a running session).

Hyprland comes from **trixie-backports** (0.55 at the time of writing). If that isn't enabled yet, `--deps` stops and prints the two lines that enable it.

`bash install.sh --dry-run` shows what it would do. Everything it replaces in `~/.config` is copied to `~/.config/symbiote-backup/<date>/` first, and `bash install.sh --restore` puts the latest backup back. Your own tweaks go in `~/.config/hypr/user.conf` and `~/.config/kitty/user.conf`, which are never overwritten.

## What's in it

| Part | Tool | Files |
|---|---|---|
| Window manager | Hyprland 0.53+ | `hypr/hyprland.conf`, `hypr/symbiote/` (palette, keybinds, rules) |
| Lock screen | hyprlock | `hypr/hyprlock.conf` (blurred wallpaper, big clock, "grow together") |
| Idle | hypridle | dim at 5 min, lock at 10, screen off at 12, suspend at 30 |
| Bar | Waybar | `waybar/` with a VPN pill (Tailscale, ProtonVPN, WireGuard) |
| Launcher, menus | fuzzel | `fuzzel/fuzzel.ini`; also power menu, clipboard, shortcut list |
| Notifications | mako | `mako/config` |
| Terminal | kitty | `kitty/` with a 16 colour orchid scheme |
| GTK apps | Adwaita-dark + tint | `gtk-3.0/`, `gtk-4.0/`, Papirus-Dark icons, Inter and JetBrains Mono |
| Wallpaper | swaybg | three 4K orchid wallpapers, Super + W cycles them |
| System info | fastfetch | `fastfetch/` |

Window rules use the new 0.53+ syntax. If the installer finds an older Hyprland it uses `rules-legacy.conf` instead.

## Shortcuts (Super + / shows them all)

| Keys | Does |
|---|---|
| Super + Return | Terminal |
| Super + Space | App launcher |
| Super + B / N / E | Symbiote Orbweaver / Symbiote Hypha / Files |
| Super + Q | Close window |
| Super + F, Super + V | Fullscreen, float |
| Super + arrows (Shift moves, Ctrl resizes) | Focus |
| Super + 1…9 (Shift sends the window) | Workspaces |
| Super + S | The burrow (scratch workspace) |
| Super + C | Clipboard history |
| Super + W | Next wallpaper |
| Print, Shift + Print | Screenshot area / screen (saved and copied) |
| Super + L, Super + Escape | Lock, power menu |

Symbiote Hypha opens through its installed desktop entry (install it from the Claude desktop app first). Symbiote Orbweaver uses `symbiote-browser`, falling back to Firefox ESR.

## Palette

| Name | Hex | Used for |
|---|---|---|
| bg0 | `#0f0918` | deepest background |
| bg | `#150c1d` | windows, terminal |
| indigo | `#1F1330` | bar, launcher, notifications |
| plum | `#3A0033` | pills |
| wine | `#5E0035` | brand gradient |
| berry | `#85004F` | selection |
| magenta | `#c41f80` | borders, main accent |
| pink | `#ff7ab8` | highlights, "OS" |
| orchid violet | `#b98af0` | links, VPN on |
| red | `#ff3b5c` | warnings, the meeting node |
| ink / muted | `#f3e6f3` / `#b9a2bd` | text |

## Build notes

- No build step. The release file `symbiote-hyprland.tar.gz` adds the `wallpapers/` folder, which is too large for Git.
- `bash install.sh --deps` the first time, `bash install.sh --dry-run` to preview, `bash install.sh --restore` to undo.
