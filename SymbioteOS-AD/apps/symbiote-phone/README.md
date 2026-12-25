---
type: reference
created: 2026-12-24
tags: [apps, android, symbiote, remora]
---

# Symbiote phone apps 0.2.1

Called Symbiote Clock, Calculator, Recorder, Camera and Keyboard until 2026-12-24. The folder, the app id and the settings keep the old name, so an installed app updates in place.

The five simple phone apps from the Toxin suite, moved into the Symbiote suite: new names, `os.symbiote.*` packages, the brand kit colors and one shared phone signing key. Plain Java, dark only, no internet access, minSdk 23 (Android 6), targetSdk 29. License: GPL-3.0-or-later (`LICENSE`).

| App | Package | What it does |
|---|---|---|
| Symbiote Cicada | os.symbiote.clock | Clock, world clocks, alarms (tagged Colony or Work/Personal), timer, stopwatch |
| Symbiote Helix | os.symbiote.calculator | Exact decimals, brackets, %, scientific row, history |
| Symbiote Cochlea | os.symbiote.recorder | Voice memos (.m4a), pause/resume, saves to Recordings/Symbiote |
| Symbiote Retina | os.symbiote.camera | Photos, front/back, flash, saves to DCIM/Symbiote |
| Symbiote Palps | os.symbiote.keyboard | Private QWERTY keyboard with word suggestions, password manager autofill and offline voice typing; keeps nothing you type or say |

All five are signed with the one shared Symbiote phone key (certificate SHA-256 `dd0fcdca…a528`, the same key as the Remora launcher). The key and the APKs are not in Git: build the APKs with the steps below, or take them from a release.

## Symbiote Palps 0.3.1

- **Word suggestions.** Up to three words above the keys: the rest of the word, or the likely word after a typo ("teh", "dont", "i"). Tap to use one; nothing is changed by itself. They come from a fixed list of 60,000 English words in the app. It doesn't learn, so your own names and words are not suggested, and it doesn't guess the next word.
- **Autofill** (Android 11 or later). Logins from the phone's password manager show up above the keys. Android draws and fills them, so the keyboard never sees the password. The manager must support keyboard ("inline") suggestions and be chosen as Android's autofill service.
- **Voice typing.** The microphone key turns speech into text on the phone with the open-source [Vosk](https://alphacephei.com/vosk/) engine and its small US English model, both inside the app. No Google service, no download, no internet permission. Sound is never saved. Say "comma", "full stop" (or "period" at the end), "question mark", "exclamation mark", "new line" or "new paragraph". It stops after 12 seconds of quiet, when you tap the key again, or when you type.
- **Number pad.** Phone boxes open a dial pad (letters under the digits, `*`, `#`, hold 0 for `+`). Number, PIN, date and time boxes open the same pad with `-`, `.`, `/` and `:`. Anywhere else: `?123`, then the `12 34` key.
- **Permission:** the microphone, asked for the first time the key is tapped. Everything else works without it.
- **Passwords:** password boxes get no word suggestions and no microphone key. Boxes for addresses, or whose app asks for none, get no word suggestions.
- **Space:** the first use of voice typing unpacks the model, about 70 MB, into the app's own storage.
- Credits and licenses: [[Symbiote Palps credits]].

## What changed from Toxin 0.1

- **Names:** Toxin X is now Symbiote X; packages `os.toxin.*` are now `os.symbiote.*`; the shared base is `symbiote-base/` (`os.symbiote.base.Symbiote`, `SymbioteViews`).
- **Colors** (brand kit, Dec 24): phone green is now Symbiote Colony red `#E24A4A` (black `#1A0909`), pink is now Work/Personal orange `#F08A24` (black `#1A1006`). Gold, Void and type are unchanged. The old error red is gone; the alarm delete button is gold.
- **Vault names:** Clock alarms are tagged "Colony" or "Work/Personal", never "Mobile".
- **Folders:** photos go to DCIM/Symbiote, recordings to Recordings/Symbiote (Android 12+) or Music/Symbiote Recordings.
- **Icons** redrawn in the new colors (`make_icon.py` in each app).
- **Version** 0.2.1 (code 3); Palps 0.3.1 (code 4).

## Bugs fixed in 0.2

Clock
- Gentle start never got louder, and the fallback beep played only once (the ramp was cancelled right after it started).
- A second alarm, or a timer ending, while an alarm rang replaced it silently; the first alarm is now snoozed.
- Reopening the app from Recents could create the same alarm or timer again.
- Other apps could set alarms without the SET_ALARM permission by opening the main screen directly.
- The phone could fall asleep between the alarm firing and the ringing starting (now holds a short wake lock).
- An alarm due less than a minute before a restart finished was neither rung nor shown as missed.
- Stopwatch laps now say "fastest" and "slowest" in words, not only in color.

Keyboard
- One tap on Delete could keep deleting by itself when the caps state changed.
- Delete did nothing in terminals and other raw-key boxes.
- Accents for e, i, o, u and y never showed (long-press now shows the digit first, then the accents).
- Delete didn't work with TalkBack.

Camera
- After "Don't ask again" on the camera permission, the app asked over and over; it now shows a note that opens the app's settings.
- Flipping or leaving while the camera was opening could leave a camera open.
- Leaving right after tapping the shutter could lose the photo.
- A tap while the camera was closing could crash the app.

Calculator
- Very small answers (like 10^−14) showed 0; only sin, cos and tan snap tiny values to 0 now.
- "." right after "=" added to the old answer.
- Changing an operator after a minus (5×− then ÷) made "5×÷".

Recorder
- A stray Stop with nothing recording showed "Saved null".

## Known limits (not fixed)

- Clock isn't "direct boot" aware: after an overnight restart, alarms come back only once the phone is first unlocked. Fixing it needs a newer Android SDK than Ubuntu ships.
- Recorder: if Android kills the app mid-recording (low memory, battery dies), that recording isn't playable.
- Remora groups only the packages in its own list under "Remora"; `os.symbiote.` isn't on it yet, so these apps show in the general app list. That's a one-line change in the Remora launcher.
- The keyboard has run on an Android 11 emulator, not on a real phone. The other four have run on neither. Built and checked with aapt/apksigner, the Clock time-math checks and 31 calculator checks.

## Install

1. Uninstall any Toxin 0.1 apps first (Toxin Clock, Calculator, Recorder, Camera, Keyboard). The package names changed, so the new apps install beside them, not over them. Alarms need setting again.
2. Sideload the five APKs.
3. Clock: allow notifications; on Android 14+ check that full-screen notifications are allowed (the Alarms tab shows a gold card if not).
4. Keyboard: open Symbiote Palps and follow its two steps.

## Build

```sh
sudo apt install aapt apksigner zipalign dalvik-exchange android-sdk-platform-23
SYMBIOTE_KS=/path/to/symbiote-phone.keystore SYMBIOTE_KS_PASS=<password> bash build.sh clock   # or calculator, recorder, camera
```

The keyboard has its own script, because autofill needs a newer Android SDK and voice typing needs the Vosk engine and model (downloaded once and checked):

```sh
sdkmanager "platforms;android-35" "build-tools;35.0.0"
ANDROID_HOME=/path/to/sdk SYMBIOTE_KS=/path/to/keystore SYMBIOTE_KS_PASS=<password> bash keyboard/build.sh
```

The APK lands in `out/<app>/os.symbiote.<app>-<version>.apk`. Except in the keyboard, Java is `-source 8` with no lambdas, because dx can't read them. Keep the keystore out of Git.

## Tests

```sh
J=/usr/lib/android-sdk/platforms/android-23/android.jar
javac -source 8 -target 8 -cp out/clock/classes:$J -d /tmp/t tests/LogicTest.java && java -cp /tmp/t:out/clock/classes:$J LogicTest
javac -source 8 -target 8 -cp out/calculator/classes:$J -d /tmp/t tests/CalcTest.java && java -cp /tmp/t:out/calculator/classes:$J CalcTest
K=keyboard/src/os/symbiote/keyboard
javac --release 8 -d /tmp/t $K/Words.java $K/Dictation.java tests/KeyboardTest.java && java -cp /tmp/t os.symbiote.keyboard.KeyboardTest keyboard/assets/words.txt
```

## Layout

```
symbiote-phone/
  build.sh          builds one app folder with symbiote-base and signs it with the shared key
  LICENSE           GPL-3.0
  symbiote-base/    colors, theme, views, icons and Android-version helpers shared by every app
  clock/ calculator/ recorder/ camera/ keyboard/
  tests/            LogicTest (clock time math), CalcTest (calculator), KeyboardTest (suggestions, dictated text)
```

Phone, Contacts and Messages come next in their own folders, then Remora (Toxin).
