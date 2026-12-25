---
type: reference
created: 2026-12-24
updated: 2026-12-24
tags: [apps, desktop, theme, gnome]
---

# Symbiote Cuttlefish Orange (GNOME on RHEL 10)

The orange version of Symbiote Cuttlefish (`../symbiote-theme/`), in the Work/Personal colors of the brand kit ([[Brand-Kit]]). On a computer with two accounts, one can be purple and the other orange. Version 1.0.0, 2026-12-24.

![Desktop, files, quick settings, calendar, text editor and Settings in orange](preview.jpg)

## Install

Once for the computer, from an account with sudo:

```sh
sudo dnf install ./symbiote-cuttlefish-orange-1.0.0-1.noarch.rpm
```

Then, signed in as the account that should be orange, without sudo:

```sh
symbiote-cuttlefish-orange apply
```

Log out and in once.

## Go back

`symbiote-cuttlefish-orange undo` puts back what that account had, the purple look included. Run it before you remove the package, and before you apply the purple look in the same account.

If the desktop is unusable: Ctrl+Alt+F3, sign in, run the same command, then reboot.

## Good to know

- It shares no file or saved setting with the purple theme, so each account keeps its own color.
- The accent is `#F08A24`. Text on it is `#1A1006` (7.5:1), because white would be 2.5:1.
- The emblem keeps its three vault colors, since it is the brand's mark. The terminal's own purple stays purple too.
- In Symbiote Rhizome, the Symbiote OS vault keeps its purple header and Work/Personal gets a stronger orange one.
- Not changed: the login screen, and apps that draw their own colors.

## Build

`bash build.sh <purple .rpm>`. It recolors the finished purple package, so a new purple version turns orange the same way. `recolor.py` stops if a color it should change is missing or any purple is left.

## Tests

In a container, with both packages installed, using the purple theme's `session.sh`:

`cp test/undo.sh ../symbiote-theme/test/undo-orange.sh && bash ../symbiote-theme/test/session.sh undo-orange.sh`

Checked on 2026-12-24 with GNOME Shell 49.0 on Ubuntu 25.10 and Ubuntu's build of Dash to Dock: all 14 checks pass, and with one account in each color, apply and undo in one left the other alone. The package installs, verifies and uninstalls with AlmaLinux 10.3's rpm, without its dependencies.

In that test system the dock did not show after a fresh start, in purple too, until the extension was turned off and on.

Not checked: the computer itself, RHEL's own GNOME 49.5, a scaled screen, the terminal's colors in use, and Symbiote Rhizome with these colors.

## License

As the purple theme: GPL-2.0-or-later (shell), LGPL-2.1 (GTK 3, from adw-gtk3) and OFL (fonts). Not made or endorsed by GNOME or Red Hat.
