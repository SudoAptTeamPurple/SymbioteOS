---
type: reference
created: 2026-12-24
tags: [apps, android, licenses]
---

# Other people's work in Symbiote Keyboard

| Part | Made by | License |
|---|---|---|
| Vosk speech engine 0.3.75 (`com.alphacephei:vosk-android`) | Alpha Cephei Inc. | Apache-2.0 |
| Vosk English model `vosk-model-small-en-us-0.15` | Alpha Cephei Inc. | Apache-2.0 |
| JNA 5.18.1 (`net.java.dev.jna:jna`) | Timothy Wall and others | Apache-2.0 or LGPL-2.1-or-later |
| Word frequencies in `assets/words.txt`, from wordfreq 3.1.1 | Robyn Speer and the sources listed in wordfreq | CC BY-SA 4.0 |
| Spelling and capitals in `assets/words.txt`, from SCOWL (Debian's wamerican and wbritish lists) | Kevin Atkinson and others | SCOWL license (free to use and change with its notice) |

`assets/words.txt` was made by `tools/make_words.py`: wordfreq's most common English words, kept only where the SCOWL lists
know them, with a short block list applied. wordfreq's counts draw on many public sources, including Google Books Ngrams.
The list is a plain file inside the app; nothing contacts Google.

- Apache-2.0: https://www.apache.org/licenses/LICENSE-2.0
- LGPL-2.1: https://www.gnu.org/licenses/old-licenses/lgpl-2.1.html
- CC BY-SA 4.0: https://creativecommons.org/licenses/by-sa/4.0/

SCOWL notice: Copyright 2000-2011 by Kevin Atkinson. Permission to use, copy, modify, distribute and sell these word lists,
the associated scripts, the output created from the scripts, and its documentation for any purpose is hereby granted without
fee, provided that the above copyright notice appears in all copies and that both that copyright notice and this permission
notice appear in supporting documentation. Kevin Atkinson makes no representations about the suitability of this array for any
purpose. It is provided "as is" without express or implied warranty.
