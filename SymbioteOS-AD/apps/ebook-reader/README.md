# Symbiote Reader

Built 16 Dec 2026. A small ebook reader that does three things: imports a book, shows it as a clean reading page, and reads it aloud with the current sentence and word lit up. It lives in **Symbiote Notes → Apps → Reader** (Notes version 1797394531-0b15), because standalone installs cancel on the desktop. The look and the idea of a read-along player were inspired by ElevenReader; nothing is copied from it and nothing goes to a cloud voice.

## Use it
1. Notes → Apps → **Reader**. A short "Welcome to Reader" book is there to try.
2. **Import a book** (or drop files): EPUB, PDF (with a text layer), TXT, Markdown, HTML. Books are stored in the app's own browser storage on this computer; the original file is never changed.
3. **Voice settings** → **Install Piper** (about 25 MB, one time) → **Download** a voice (about 60 MB) → it is used straight away. Or pick a system voice if the computer has local ones.
4. Open a book and press play. Click any sentence to read from there.

## Player
Play/pause, back/forward one sentence, previous/next chapter, a position slider, speed 0.75×–2.5×, sleep timer (10/20/30/60 min or end of chapter), Contents list, text size, Paper/Sepia/Night page. Keys: Space play/pause, ←/→ sentence, Shift+←/→ chapter. Your place and % read are saved as you go.

## How the voice works
- **Piper** (natural voices): the official 2023.11.14-2 Linux build from github.com/rhasspy/piper, put in `~/.local/share/symbiote-reader/piper/`; voices from huggingface.co/rhasspy/piper-voices in `.../voices/`. One `piper -m <voice> --output_dir .../tmp` process stays open; each sentence is one line on its stdin, Piper writes a WAV and prints its path, the app plays it and deletes it. The next 3 sentences are made ahead of time, so there is no gap. About 0.1 s per sentence on an ordinary CPU (checked with the real binary). Any `<name>.onnx` + `<name>.onnx.json` you drop in the voices folder shows up too.
- **System voices**: the browser's speech engine, local voices only (online voices are hidden because they send text away).
- The only network use is those two one-time downloads, run with curl (or wget) only when you press Install or Download.

## Files
- `src/`: parse.js (EPUB via own zip reader, PDF via bundled pdf.js 5.7.284, TXT/MD/HTML), voice.js (Piper + system voices + speaker), app.js, app.css, body.html, core.css, icons.js (adds the `reader` icon). `python3 src/build.py` writes `src/out/` (index.html + pdf.js files), copied to Notes as `apps/reader/`.
- `test/test.js`: Playwright test (imports EPUB/PDF/TXT, fake desktop + fake Piper, plays and checks highlighting). `test/emb-test.js`: embedded in a parent page like Notes.

Status: tested in a browser and against a fake desktop with a fake Piper; real Piper binary's line-per-WAV mode checked separately. Not yet tried on the desktop.

## Build notes

- `python3 src/build.py` writes `src/out/` (index.html plus pdf.js files); copy that folder to `symbiote-notes/apps/reader/`.
- Piper and voices are downloaded by the app on first use, not bundled. `fortune-en-multi.onnx.json` is a voice config sample.
