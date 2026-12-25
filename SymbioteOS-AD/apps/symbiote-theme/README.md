---
type: reference
created: 2026-12-24
updated: 2026-12-24
tags: [apps, desktop, theme, gnome]
---

# Symbiote Cuttlefish (GNOME on RHEL 10)

Called Symbiote Theme until 2026-12-24. The folder, the app id and the settings keep the old name, so an installed app updates in place.

One SymbioteOS look for the whole GNOME desktop, in the brand kit's colors ([[Brand-Kit]]). Version 1.0.1, 2026-12-24, for GNOME 49 as RHEL 10.3 ships it.

![Desktop, windows, overview, quick settings, calendar and Settings](preview.jpg)

## Install

```sh
sudo dnf install ./symbiote-cuttlefish-1.0.1-1.noarch.rpm
symbiote-cuttlefish apply
```

Then log out and in once. `dnf` also brings what the look needs from RHEL's own AppStream:

- **User Themes** and **Dash to Dock**, the two GNOME extensions
- **Extensions** (`gnome-extensions-app`), GNOME's app to turn extensions on, off and set them up
- the Firefox connector for extensions.gnome.org

To also browse and install new extensions in an app, add **Extension Manager** from Flathub:

```sh
sudo dnf install flatpak
flatpak remote-add --user --if-not-exists flathub https://dl.flathub.org/repo/flathub.flatpakrepo
flatpak install --user flathub com.mattjakeman.ExtensionManager
symbiote-cuttlefish apply --flatpak     # gives Flatpak apps the colors too
```

## Go back

`symbiote-cuttlefish undo` puts back the settings, extensions and style file you had. Run it before you remove the package.

If the desktop is unusable: Ctrl+Alt+F3, sign in, `symbiote-cuttlefish undo`, then `sudo reboot`.

## What it changes

| Part | How |
|---|---|
| Top bar, overview, dock, menus, notifications | GNOME Shell stylesheet. It builds on the one RHEL installs, so sizes and new parts keep coming from Red Hat |
| GNOME apps (GTK 4, libadwaita) | `~/.config/gtk-4.0/gtk.css`. Your own rules in it are kept |
| Older apps (GTK 3) | Theme `Symbiote`, made from adw-gtk3 |
| Icons | Own folders, trash and 43 app icons; the rest is Adwaita. Firefox and other brands keep their icon |
| Terminal and Text Editor | A `SymbioteOS` palette and color scheme |
| Fonts | Inter, JetBrains Mono, and Syne for the date |
| Wallpaper | Tendrils (new) and the brand kit's Emblem, both in Settings > Appearance |

Not changed: the login screen (it belongs to the system, and a fault there can lock you out), the lock screen beyond its wallpaper and font (GNOME turns extensions off there), the boot screen, and apps that draw their own colors. It is dark only, like the brand. Purple is the system's color; gold appears only in the emblem.

In Symbiote Rhizome, a window inside the Symbiote OS vault gets a stronger purple header, so it still differs from one outside the vaults.

## Build

`bash build.sh`, with Node 20 or later, Playwright's Chromium and `rpm-build`. `build.js` fetches GNOME Shell 49.5 and adw-gtk3 at fixed commits, recolors them and keeps only the properties that changed. For a newer GNOME, change the commits at its top and run the tests.

## Tests

In a RHEL 10 or AlmaLinux 10 container; `test/session.sh` starts a real GNOME Shell without a screen.

- `bash test/session.sh undo.sh`: both extensions run, and undo puts everything back
- `bash test/session.sh screens.sh`: pictures of the main places

Checked on 2026-12-24 on AlmaLinux 10.3 with GNOME Shell 49.5. Not checked: the computer itself, a real graphics card, a scaled (HiDPI) screen, Flatpak apps with the colors on, and Symbiote Rhizome 2 with the theme.

## License

GNOME Shell's stylesheet is GPL-2.0-or-later, so this package is too. The GTK 3 part comes from [adw-gtk3](https://github.com/lassekongo83/adw-gtk3) (LGPL-2.1). Fonts are under the OFL (`fonts/`). Icons and wallpaper are our own. Not made or endorsed by GNOME or Red Hat.
