---
type: reference
created: 2026-12-16
updated: 2026-12-16
status: inside-symbiote-notes
tags: [apps, symbioteos-ad, reader]
---

# Symbiote Reader

A small ebook reader that reads books aloud. It does three things only: import a book, show it as a clean
reading page, and play it with the current sentence and word lit up. Runs as the **Reader** tab inside
[[Symbiote Notes]] (Apps). Part of [[Apps Index]].

## What it does
- **Import**: EPUB, PDF (with a text layer), TXT, Markdown and HTML, by button or drag and drop. Books are kept in the
  app's own storage on this computer; the original file is never changed.
- **Reading view**: contents list, text size, Paper / Sepia / Night page. Click any sentence to read from there.
- **Player**: play/pause, back/forward one sentence, previous/next chapter, position slider, speed 0.75×–2.5×,
  sleep timer (10/20/30/60 min or end of chapter). Keys: Space, ←/→, Shift+←/→. Place and % read are saved.
- **Voices**, both on this computer, no cloud voice:
  - **Piper** natural voices: the 2023.11.14-2 Linux build from the Piper project and voices from its voice library,
    stored in `~/.local/share/symbiote-reader/`. One Piper process stays open and makes one WAV per sentence; the next
    three sentences are made ahead. Voices with several speakers get a speaking-style menu (for example "storytelling").
  - **System voices**: local speech voices only; online voices are hidden because they send text away.
  - A Piper voice downloaded by hand into `~/Downloads` is listed under "Found in your Downloads folder"; **Add** copies it in.

## Privacy
The only network use is the one-time engine and voice downloads, started by pressing Install or Download.
PDF reading uses bundled pdf.js 5.7.284; fonts are system fonts.

## Change log
- **2026-12-16**: Built on request ("ebook reader, only need the voice, import file and read display player"), with
  ElevenReader as a reference for the idea only. Added to Notes' Apps panel.
- **2026-12-16**: Added voices found in Downloads, and a speaking-style menu for multi-speaker voices.
- **2026-12-16**: Voices made with the newer Piper 1.5 (for example `en_GB-cori-medium`) use multi-character phonemes
  that the installed engine rejects ("Phonemes must be one codepoint"). Reader now labels them as unsupported.

## Known limits
- Voices trained with Piper 1.5+ need the newer Python Piper; not supported yet.
- A voice settings file saved from the browser with Print or Save Page becomes a PDF, which Piper can't read.
- Scanned PDFs without a text layer need OCR first.
