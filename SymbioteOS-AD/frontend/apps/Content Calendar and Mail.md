---
type: reference
created: 2026-12-15
updated: 2026-12-16
status: installed
tags: [apps, symbioteos-ad, mail, calendar, proton]
---

# Content Calendar and Mail

Desktop app for the admin desktop: calendars and the Proton inbox side by side. Mail goes only through Proton Mail Bridge on
this computer. Part of [[Apps Index]].

## What it does
- **Three calendars**, each with its own `.ics` export:
  - **Content**: the content calendar (posting plan; the weekly-plan email uses this one).
  - **SymbioteOS**: project work (Build, Ship, Deadline, Review). Read by the Project Tracker in [[Vault Apps]].
  - **LifeOS**: everyday life (Appointments, Health, Home & errands, Money, Self-care).
- **Mail tab**: built-in filters (All, Unread, Starred, Last 7 days), sender/subject search, and saved custom filters
  (name, from, subject, date range, unread). Filters run as read-only IMAP SEARCH on Bridge; they never move or label mail.
  Rules that move or label mail belong in Proton web Settings > Filters.

## Security guardrails
1. The Bridge password lives in the system keyring, never in a plain file or a chat.
2. Mail only goes through Bridge on `127.0.0.1` (IMAP 1143, SMTP 1025); any other server is refused. TLS cert pinned on first use.
3. No remote images, tracking pixels or scripts in mail; images load per message on request.
4. Read-only until sending is turned on; every send needs a preview and a confirm.
5. No outside network calls (no analytics, web fonts or CDN scripts).
6. Attachments are never opened automatically; risky types get a warning.

## Setup on the admin desktop
1. `sudo apt install gnome-keyring libsecret-tools seahorse`. In Passwords and Keys, make sure a keyring named `login` exists.
2. Check the keyring:
   ```
   echo test | secret-tool store --label=test service test account test
   secret-tool lookup service test account test   # should print: test
   secret-tool clear service test account test
   ```
3. Open Proton Mail Bridge, sign in, open Mailbox details. Note the Bridge password; ports should be IMAP 1143, SMTP 1025.
4. Open the app > Mail > Connect to Bridge (allow access). In Settings, enter the Proton address and the **Bridge** password (not the Proton login), then Save.

## Source layout (in the artifact)
`index.html` (calendars) · `mail.js`, `mail.css` (Mail tab) · `bridge_helper.py` (local stdlib-Python helper:
localhost only, read-only mailboxes, sending off until enabled; config under `~/.config/`) · `purify.min.js` (DOMPurify, bundled).

## Change log
- **Before 2026-12-15**: Built in an earlier project as a content calendar with a Proton inbox; six guardrails agreed.
- **2026-12-15**: Rebuilt after the original artifact was deleted by accident; saved calendar entries did not carry over.
- **2026-12-15**: Brought into the SymbioteOS project.
- **2026-12-15**: Added the SymbioteOS calendar (own collection and `.ics` export); first calendar renamed for the content brand.
- **2026-12-15**: Added the LifeOS calendar.
- **2026-12-15**: Added Mail filters (built-ins, search, saved custom filters), read-only.
- **2026-12-16**: Orchid restyle and new icon (see [[Apps Index]]).

## Known gaps
- `index.html` still loads web fonts from the internet, which breaks guardrail 5. Not fixed yet.
- Tested only against a simulated Bridge; the first real connection on the admin desktop is not confirmed.
- Not in v1: whole-mailbox search, multiple accounts.
