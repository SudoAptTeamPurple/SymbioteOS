# Symbiote Synapse & Circadian

Called Symbiote Mail and Symbiote Calendar until 2026-12-24. The folder, the app id and the settings keep the old name, so an installed app updates in place.

A calendar and a Proton inbox side by side, talking only to Proton Mail Bridge on this computer. On RHEL, install the package in `../desktop`; it also runs as a Claude desktop app.

## Files
- `index.html`, `calendar.js` – the SymbioteOS calendar: build sessions, ship dates, deadlines, reviews and events, saved in the collection `sos_items`. Times are this computer's own. **Import .ics** brings in items from another calendar or an older copy of this app (repeating events come in once); **Export .ics** writes them all.
- `mail.js`, `mail.css` – Mail tab. Filters: built-in All / Unread / Starred / Last 7 days, a sender-or-subject search, and saved custom filters (name, from, subject, date range, unread) stored in db collection `mail_filters`. Filters run as read-only IMAP SEARCH on Bridge; they never move or label mail.
- `bridge_helper.py` – local helper (stdlib Python). Host fixed to 127.0.0.1, IMAP 1143 / SMTP 1025, TLS cert pinned on first use, mailboxes read-only, sending refused until turned on. Config: `~/.config/symbiote-mail/config.json`. Keyring service: `symbiote-mail`. Attachments saved to `~/Downloads/Mail attachments`.
- `purify.min.js` (+ license) – DOMPurify, bundled locally for HTML cleaning

## Security guardrails
1. Bridge password lives in the system keyring, never in a plain file or the chat.
2. Mail only goes through Bridge on 127.0.0.1; any other server is refused.
3. No remote images, tracking pixels or scripts in mail; images load per message on request.
4. Read-only until sending is turned on; every send needs a preview and a confirm.
5. No outside network calls (no analytics, web fonts or CDN scripts).
6. Attachments are never opened automatically; risky types get a warning.

Not in v1: whole-mailbox search, multiple accounts.

## Setup on the desktop
1. `sudo dnf install gnome-keyring libsecret` on RHEL, or `sudo apt install gnome-keyring libsecret-tools seahorse` on Debian and Ubuntu. In Passwords and Keys, make sure a keyring named `login` exists.
2. Check the keyring:
   ```
   echo test | secret-tool store --label=test service test account test
   secret-tool lookup service test account test   # should print: test
   secret-tool clear service test account test
   ```
3. Open Proton Mail Bridge, sign in, open Mailbox details. Note the Bridge password; ports should be IMAP 1143, SMTP 1025.
4. Open Symbiote Synapse (in the Claude app: Mail, then Connect to Bridge). In Settings, enter the Proton address and the Bridge password (not the Proton login), Save.

Status: tested against a simulated Bridge only; first real connection not yet confirmed.

## Build notes

- No build step here. `../desktop` packages it; for the Claude app, publish the folder as an artifact and Install as app.
- `bridge_helper.py` is plain Python 3 (standard library only); the app runs it through the desktop capability. Set up Proton Mail Bridge and the keyring first (see Setup above).
