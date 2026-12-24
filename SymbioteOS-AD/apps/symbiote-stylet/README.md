---
type: reference
created: 2026-12-24
tags: [apps, desktop, video]
---

# Symbiote Stylet (desktop)

Watch YouTube without a Google account. Version 1.1.0, 2026-12-24, an RPM for RHEL 10. It was called Symbiote Tube until 1.0.1; a stylet is the thin feeding tube of some parasites and insects. Version 1.0.0 opened on the computer, but YouTube refused it as a bot. Later versions have not been confirmed there yet. See **Tests**.

## What it does

- Search, or paste a YouTube link. Open videos, channels and playlists.
- Subscribe to channels. **New** shows their latest videos, and can leave out Shorts.
- Bring in subscriptions from Google Takeout, FreeTube, NewPipe or OPML, and save them to a file that FreeTube and NewPipe read.
- History with the place where you stopped, Watch later, and your own lists.
- Quality up to 4K, speed, captions, picture in picture, and comments when you ask for them.
- Keys: space or `k` play, `j` and `l` 10 seconds, arrows 5 seconds and volume, `f` full screen, `m` mute, `c` captions, `<` and `>` speed, `0` to `9` jump, `/` search.

It has no downloads, no live chat, no SponsorBlock and no proxy setting.

## Privacy

- It never signs in, drops YouTube's cookies, and starts a new made-up session for each action.
- Subscriptions, history and lists are in `~/.local/share/symbiote-stylet/stylet.json`, readable only by you. History can be turned off.
- The window can only reach YouTube's own hosts. YouTube still sees the computer's internet address and what is asked for.
- Before it sends video, YouTube makes a browser run a script from Google (`www.google.com/js`) to show it is not a bot. The app runs it as YouTube's site does, in a hidden page with no files, no cookies and no other hosts, and throws the page away after each video. Google sees the internet address and what such a script can read about the browser and screen.
- **Use YouTube's own player** is the fallback when a video won't play. It can show ads, talks to three more Google hosts, and its cookies are dropped when the page closes.
- Electron, which draws the window, is built on Chromium, the open source base of Chrome. Chrome itself is not used.

## When videos stop playing

YouTube changes often, and that breaks apps like this one. Use YouTube's own player until there is an update. To update, raise `youtubei.js` and `googlevideo` in `package.json`, run the tests, and build a new RPM. If YouTube calls the connection a bot, the app has already answered its check (`src/proof.js`) and was refused anyway. That often means a VPN is on. "Details for a bug report" shows what each way of asking got back.

## Install

`sudo dnf install ./symbiote-stylet-1.1.0-1.x86_64.rpm`, then open **Symbiote Stylet** from the app menu. It replaces Symbiote Tube, and on the first start it takes over its subscriptions, history and lists. Close Symbiote Tube before you install.

## Build

```sh
npm ci && npm run rpm      # release/*.rpm; needs rpm-build
```

`src/` is the main process, `ui/` the page, `build/stage.sh` bundles both. `node icons.js` redraws the icon.

## Tests

- `NODE_PATH=$(npm root -g) xvfb-run -a npm test`: the data code, and the real window against `test/fake-youtube.js`, a stand-in that speaks YouTube's streaming protocol. Needs Playwright, ffmpeg and openssl. `REAL_SCRIPT=1` also runs YouTube's real player script.
- `npm run test:live`: search, channels, playlists, feeds, video pages and comments from the real YouTube.

Checked on 2026-12-24: all of these, YouTube's own player starting up in the app, and the RPM in an AlmaLinux 10 container (installed and opened).

Version 1.0.1, same day: all of these passed, and the app played a real YouTube video at 1080p from the data center, 4 of 4 times with the final code. Live streams are found, but their video was not played. The computer itself is still not checked.

Version 1.1.0, same day, is 1.0.1 with the new name. The data and window tests passed, with data left by the old name, and so did replacing the 1.0.1 RPM in an AlmaLinux 10 container.

## Credit

Our own code. [FreeTube](https://github.com/FreeTubeApp/FreeTube) (AGPL-3.0) was studied as a reference; none of its code, artwork or text is included. YouTube's protocol comes from [YouTube.js](https://github.com/LuanRT/YouTube.js), [googlevideo](https://github.com/LuanRT/googlevideo) and [bgutils-js](https://github.com/LuanRT/BgUtils) (MIT), which FreeTube uses too, and `ui/player.js` follows a googlevideo example. Playback is [Shaka Player](https://github.com/shaka-project/shaka-player) (Apache-2.0). Their licenses are in the package.
