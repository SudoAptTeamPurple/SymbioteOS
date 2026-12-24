/*
 * Symbiote Keyboard: turns the plain lower-case words from the speech engine into text, with spoken
 * punctuation ("comma", "question mark", "new line") and capitals.
 * SPDX-License-Identifier: GPL-3.0-or-later
 */
package os.symbiote.keyboard;

final class Dictation {
    private Dictation() {}

    /** @param before the text before the cursor; @param words the word list for names, or null while it loads */
    static String format(String heard, CharSequence before, boolean capital, Words words) {
        String[] w = heard.trim().split("\\s+");
        // The engine's usual answer to a cough or background noise.
        if (w.length == 1 && (w[0].isEmpty() || w[0].equals("huh"))) return "";
        StringBuilder out = new StringBuilder();
        char last = before == null || before.length() == 0 ? '\n' : before.charAt(before.length() - 1);
        for (int i = 0; i < w.length; i++) {
            String a = w[i], b = i + 1 < w.length ? w[i + 1] : "";
            if (a.startsWith("[") || a.startsWith("<")) continue; // a sound the engine couldn't place
            String mark = null;
            int used = 1;
            // "Period" is also an ordinary word, so it only counts at the end of a sentence.
            if (a.equals("comma")) mark = ",";
            else if (a.equals("period") && b.isEmpty()) mark = ".";
            else {
                used = 2;
                switch (a + " " + b) {
                    case "full stop": mark = "."; break;
                    case "question mark": mark = "?"; break;
                    case "exclamation mark": case "exclamation point": mark = "!"; break;
                    case "new line": mark = "\n"; break;
                    case "new paragraph": mark = "\n\n"; break;
                    default: used = 1;
                }
            }
            if (mark != null) {
                out.append(mark);
                last = mark.charAt(mark.length() - 1);
                if (last != ',') capital = true;
                i += used - 1;
                continue;
            }
            String t = words == null ? null : words.written(a);
            if (t == null) t = a;
            if (t.equals("i") || t.startsWith("i'")) t = Words.capital(t);
            if (capital) t = Words.capital(t);
            capital = false;
            if (!Character.isWhitespace(last) && "([{\"“‘/@#-".indexOf(last) < 0) out.append(' ');
            out.append(t);
            last = t.charAt(t.length() - 1);
        }
        return out.toString();
    }
}
