# SymbioteOS media: Jellyfin + Immich

One script sets up both on the desktop (RHEL 10 with Podman, or Debian 13), with orchid launchers in the app menu.

| App | What for | Address | Your files |
|---|---|---|---|
| Jellyfin | movies, shows, music, home videos | http://localhost:8096 (tailnet: http://desktop:8096) | `~/Media/Movies`, `Shows`, `Music`, `Home Videos` |
| Immich | photo and video library, phone backup | http://localhost:2283 (tailnet: http://desktop:2283) | `~/Pictures/Immich` |

## Install

```bash
tar xzf media-server.tar.gz      # or use the media-server folder as is
bash media-server/setup.sh       # both; or: setup.sh jellyfin / setup.sh immich
```

Run it as your normal user; it asks for your sudo password. The first Immich run downloads about 2 GB.
Running it again updates and keeps your settings, database and files.

Then open **Jellyfin** and **Immich** from the app menu. Each asks you to create an admin account on first visit.
In Jellyfin add libraries from `~/Media/...`. For Immich, install its phone app and use `http://desktop:2283` as the server (works anywhere on your tailnet).

## What it does

- **Jellyfin**: adds Jellyfin's official apt repository (falls back to the bookworm build if there is no trixie one yet), installs `jellyfin` plus the newest `libicu` (Debian 13 crash-loops without it), and starts the service.
  Applies the orchid theme by writing `/etc/jellyfin/branding.xml` (Custom CSS from `jellyfin/orchid.css`); an earlier branding file is kept as `branding.xml.before-orchid`.
  Gives the `jellyfin` user read access to `~/Media` only (ACLs), without opening the rest of your home.
- **Immich**: installs Docker Engine + Compose v2 from Docker's repository if missing (stops and explains if Debian's `docker.io` is installed, since Immich doesn't support it well),
  downloads Immich's official `docker-compose.yml` and `.env` to `~/.local/share/symbiote-media/immich/`, sets a random database password, your time zone and the photo folder, and starts it.
  Immich has no custom CSS option, so the orchid touch is its launcher icon only.

## On RHEL

The same commands run both apps with **Podman**, which RHEL ships, instead of packages and Docker (`podman.sh`):

- They run as your own user, without root, as systemd user services (`symbiote-jellyfin`, `symbiote-immich-*` in `~/.config/containers/systemd/`), and start with the computer.
- They listen on `127.0.0.1` and, if Tailscale is up during setup, on this computer's tailnet address. Never on every address. Run setup again after connecting Tailscale.
- RHEL's firewall still blocks other devices. Setup prints the command that lets in your tailnet only, and leaves running it to you.
- Jellyfin sees your media as `/media` (read-only). Immich uses the images named in its current official release; its database is in the Podman volume `symbiote-immich-db`.
- SELinux stays on. Setup labels `~/Media` and the photo folder so the containers can read them.

## Other commands

```bash
bash setup.sh --status                      # what's running
bash setup.sh --uninstall jellyfin [--purge] # --purge also deletes Jellyfin's library database
bash setup.sh --uninstall immich [--purge]   # --purge also deletes Immich's database
```
Uninstall never deletes `~/Media` or `~/Pictures/Immich`.

Change the folders before the first run with `SYMBIOTE_MEDIA_DIR=/path` or `SYMBIOTE_PHOTOS_DIR=/path` in front of the command.

## Test

`bash test/run-test.sh` runs the script against fake apt, docker and curl in a throwaway folder (copy it off `/mnt/project-files` first; that mount is noexec).

## Build notes

- No build step. `bash setup.sh` (as your normal user) installs Docker, Jellyfin and Immich; `bash setup.sh --status` shows what is running.
- `icons/make.py` regenerates the two app icons. Test: `bash test/run-test.sh` (fake system commands, changes nothing).
