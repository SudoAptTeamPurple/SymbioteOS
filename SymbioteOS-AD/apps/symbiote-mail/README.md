---
type: reference
created: 2026-12-24
tags: [apps, android, mail, calendar]
---

# Symbiote Synapse for Android

Called Mail & Calendar until 2026-12-24. The folder, the app id and the settings keep the old name, so an installed app updates in place.

One phone app with two tabs, Mail and Calendar. Version 1.0.1, 2026-12-24. For Android 11 or later (package `os.symbiote.mail`, shown as **Symbiote Synapse**). The computer's version is in `content-calendar-mail/` and in the desktop package.

Not yet run on a real phone, or with a real Proton account. See **Tests**.

## Proton Mail on the phone

Proton Mail Bridge doesn't run on Android. The app uses the Bridge on your computer instead, over Tailscale:

1. On the computer, start Proton Mail Bridge and sign in. Bridge needs a paid Proton plan.
2. Let your own tailnet devices reach it. Bridge itself stays on `127.0.0.1`, and nothing is opened to the internet:

   ```sh
   sudo tailscale serve --bg --tcp 1143 tcp://localhost:1143
   sudo tailscale serve --bg --tcp 1025 tcp://localhost:1025
   ```

   Undo with `sudo tailscale serve --tcp=1143 off` and the same for 1025.
3. On the phone, turn on Tailscale, add the account, and type the computer's Tailscale name and the password that Bridge shows.
4. The app shows the fingerprint of the Bridge certificate and the command that shows it on the computer. Compare them once. From then on the app accepts only that certificate.

The computer must be awake when you read mail. The app refuses a Bridge address outside the tailnet. Bridge carries mail only, not Proton Calendar.

## Other mail accounts

Any account with IMAP and SMTP works directly, without the computer. Gmail, iCloud, Yahoo and Fastmail need an app password, and the app shows where to make it. Outlook.com and Tuta don't let this kind of app in. A `duck.com` address only forwards, so add the account it forwards to.

## Mail

- Folders, search, filters, attachments, reply, forward, several accounts. Each account belongs to the Work/Personal or Symbiote Colony vault and shows its color. The Symbiote OS vault stays on the computer.
- A new account is **read-only**. You choose if the app may change mail and if it may send. "Trash" moves mail to Trash; nothing is deleted for good.
- Sending crosses the **Membrane**: the app shows who gets the message and what is attached, and sends only after your tap.
- Email pages run no scripts and load nothing from the web. Pictures load only when you ask. A link shows where it really goes before it opens in your browser.
- New-mail notices are off until you turn them on. The app looks about every 15 minutes.

## Calendar

- A month with the chosen day, and a list of the next 90 days. The types are those of the computer's calendar: event, build, ship, deadline and review.
- Repeats (daily, weekdays, weekly, every 2 weeks, monthly, yearly), reminders, all-day and several-day items, and a done mark. One day of a repeat can be deleted; an edit changes all of them.
- An emailed invitation, or an `.ics` file from another app, shows what it would add and asks first. It does not answer the sender.
- It does **not** sync with the computer or with Proton Calendar. Move items with **Save as .ics file** and **Bring in an .ics file**, in both directions. A repeat that is too unusual to follow comes in once, and the app says so.
- Reminders are planned for a year ahead, and each visit to the calendar moves that along.

## Where things are kept

Accounts, passwords and the unsent message are in one file, locked with a key from the phone's Keystore. The calendar is in the app's private storage. Android's backup is off for this app, so **uninstalling it deletes the calendar**: save an `.ics` file first.

## Build

```sh
npm ci
SYMBIOTE_KS_PASS=… KS=/path/to/your.keystore ./build.sh     # out/symbiote-synapse.apk
```

`build.sh` names the Debian/Ubuntu tools it needs and checks each downloaded library. An update only installs over an app signed with the **same key**. The key and its password are never committed. `NODE_PATH=$(npm root -g) node art/icons.js` redraws the icons.

| Folder | Holds |
|---|---|
| `ui/` | The page: `app.js` mail, `calendar.js` and `plan.js` calendar, `letter.js` shows an email |
| `src/` | `Engine.java` mail, `Keep.java` accounts, `Diary.java` and `Bells.java` calendar storage and reminders, `Check.java` new mail |

Libraries: Jakarta Mail for Android 1.6.8 (EPL 2.0 or GPL 2 with Classpath Exception, [source](https://github.com/jakartaee/mail-api)), DOMPurify (Apache 2.0 or MPL 2.0), and the fonts Syne, Inter and JetBrains Mono (OFL). Their licenses are in the APK under `assets/licenses`.

## Tests

- `test/run.sh`: the calendar, the reminders, the mail engine against test mail servers, and every screen by touch in a phone-sized browser. The Bridge stand-in uses Gluon, the mail library inside Proton Mail Bridge.
- `test/phone/run.sh`: storage, reminders and what other apps hand over, on Robolectric (a simulated Android 14).

Checked on 2026-12-24: all of these passed. Not checked: a real phone, a real Proton account and Bridge over Tailscale, any real mail service, and how exactly reminders ring on a phone that saves battery.
