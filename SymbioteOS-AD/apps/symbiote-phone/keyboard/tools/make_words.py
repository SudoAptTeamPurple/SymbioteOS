#!/usr/bin/env python3
"""Makes assets/words.txt, the word list behind the keyboard's suggestions.

Needs: pip install wordfreq==3.1.1; sudo apt install wamerican-small wamerican-large wbritish-large
Each line is a word, a tab and how common it is (Zipf scale x 10, so 10 more means ten times as common).
Lines are sorted by lower-case spelling, which the keyboard relies on.
"""
import os
import sys
from wordfreq import top_n_list, zipf_frequency

DICTS = ["/usr/share/dict/american-english-large", "/usr/share/dict/british-english-large"]
# Decides capitals where it can: the large lists also hold rare small-letter forms such as "english".
SMALL = "/usr/share/dict/american-english-small"
SIZE = 60000
# Real words that a keyboard should not bring up by itself. They can still be typed.
BLOCK = ("fuck", "shit", "cunt", "nigg", "faggot", "bitch", "whore", "slut", "wank", "porn", "dick", "cock", "pussy",
         "rape", "rapist", "bastard", "asshole", "arsehole", "tits", "penis", "vagina", "kike", "spic", "chink", "retard")
BLOCK_OK = ("cocktail", "peacock", "cockpit", "hancock", "dickens", "dickinson", "scrape", "drape", "grape", "trapez",
            "cockroach", "hitchcock", "woodcock", "suspici", "auspici", "conspic", "hospic", "spice", "spicy",
            "titself", "cockney", "chinkapin", "swank", "dickson", "shuttlecock", "kikes", "cockatoo", "cockerel", "stopcock", "despic", "perspic", "benedick", "spick", "retardant")
# Missing from the dictionaries, but everyone types them.
EXTRA = {"okay", "ok", "app", "apps", "wifi", "email", "emails", "online", "website", "selfie", "podcast", "blog",
         "internet", "smartphone", "lol", "omg", "haha", "yeah", "gonna", "wanna", "gotta", "tbh", "idk", "hashtag"}


def main():
    spellings, small = {}, {}
    for path, into in [(d, spellings) for d in DICTS] + [(SMALL, small)]:
        with open(path, encoding="utf-8") as f:
            for w in f.read().split():
                into.setdefault(w.lower(), set()).add(w)
    out = {}
    for w in top_n_list("en", 200000):
        if len(out) >= SIZE:
            break
        if not all(c.isalpha() or c == "'" for c in w) or not w[0].isalpha():
            continue
        if len(w) == 1 and w not in ("a", "i"):
            continue
        if any(b in w for b in BLOCK) and not any(b in w for b in BLOCK_OK):
            continue
        known = small.get(w) or spellings.get(w)
        if known is None and w not in EXTRA:
            continue
        # "London" exists only with a capital; "May" and "may" both exist, and the small one wins.
        best = w if known is None or w in known else sorted(known, key=lambda s: sum(c.isupper() for c in s))[0]
        out[w] = (best, round(zipf_frequency(w, "en") * 10))
    here = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "assets", "words.txt")
    with open(here, "w", encoding="utf-8", newline="\n") as f:
        for w in sorted(out):
            f.write("%s\t%d\n" % out[w])
    print(len(out), "words", file=sys.stderr)


main()
