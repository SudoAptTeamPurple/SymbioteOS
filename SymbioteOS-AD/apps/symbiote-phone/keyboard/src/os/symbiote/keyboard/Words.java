/*
 * Symbiote Keyboard: the word list and the suggestions made from it. It only reads the list that ships
 * with the app: nothing typed is added to it or saved.
 * SPDX-License-Identifier: GPL-3.0-or-later
 */
package os.symbiote.keyboard;

import java.io.BufferedReader;
import java.io.IOException;
import java.io.InputStream;
import java.io.InputStreamReader;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.Collections;
import java.util.HashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;

final class Words {
    /** Lower-case spellings in order, how each is really written, and how common it is (10 more = ten times as common). */
    private final String[] keys, shown;
    private final byte[] freq;

    private static final String[] ROWS = {"qwertyuiop", "asdfghjkl", "zxcvbnm"};
    private static final String LETTERS = "abcdefghijklmnopqrstuvwxyz'";

    private Words(String[] keys, String[] shown, byte[] freq) {
        this.keys = keys;
        this.shown = shown;
        this.freq = freq;
    }

    static Words read(InputStream in) throws IOException {
        List<String> k = new ArrayList<>(61000), s = new ArrayList<>(61000);
        byte[] f = new byte[1024];
        try (BufferedReader r = new BufferedReader(new InputStreamReader(in, "UTF-8"), 1 << 16)) {
            for (String line; (line = r.readLine()) != null; ) {
                int tab = line.indexOf('\t');
                if (tab < 1) continue;
                String w = line.substring(0, tab), low = w.toLowerCase(Locale.ROOT);
                if (f.length == k.size()) f = Arrays.copyOf(f, f.length * 2);
                f[k.size()] = Byte.parseByte(line.substring(tab + 1));
                s.add(w);
                k.add(low.equals(w) ? w : low);
            }
        }
        return new Words(k.toArray(new String[0]), s.toArray(new String[0]), Arrays.copyOf(f, k.size()));
    }

    /** How a word is normally written ("london" gives "London"), or null if it isn't in the list. */
    String written(String word) {
        int i = Arrays.binarySearch(keys, plain(word));
        return i < 0 ? null : shown[i];
    }

    /** Up to max words for what has been typed so far, best first. Never returns the typed text itself. */
    List<String> suggest(String typed, int max) {
        List<String> out = new ArrayList<>();
        String t = plain(typed);
        if (t.isEmpty() || t.length() > 30) return out;
        final Map<Integer, Integer> score = new HashMap<>();
        int at = Arrays.binarySearch(keys, t);
        boolean known = at >= 0;
        if (known && !matchCase(typed, shown[at]).equals(typed.replace('’', '\''))) score.put(at, 1000); // i -> I, london -> London
        for (int i = known ? at + 1 : -at - 1; i < keys.length && keys[i].startsWith(t); i++)
            offer(score, i, freq[i] - Math.min(12, 2 * (keys[i].length() - t.length())));
        if (!known && t.length() > 1) corrections(t, score);
        // "cant" and "ill" are words, but "can't" and "I'll" are far more likely.
        if (known) for (int i = 1; i < t.length(); i++) {
            int j = Arrays.binarySearch(keys, t.substring(0, i) + "'" + t.substring(i));
            if (j >= 0 && freq[j] > freq[at]) offer(score, j, 100 + freq[j]);
        }

        List<Integer> best = new ArrayList<>(score.keySet());
        Collections.sort(best, (a, b) -> {
            int d = score.get(b) - score.get(a);
            return d != 0 ? d : a - b;
        });
        for (int i : best) {
            if (out.size() == max) break;
            String w = matchCase(typed, shown[i]);
            if (!w.equals(typed) && !out.contains(w)) out.add(w);
        }
        return out;
    }

    /** Words one slip away: a missed apostrophe or letter, two letters swapped, a neighbouring key, an extra letter. */
    private void corrections(String t, Map<Integer, Integer> score) {
        int n = t.length();
        for (int i = 0; i <= n; i++) {
            int first = i == 0 ? 8 : 0; // people rarely get the first letter wrong
            String a = t.substring(0, i), b = t.substring(i);
            for (int c = 0; c < LETTERS.length(); c++) {
                char ch = LETTERS.charAt(c);
                look(score, a + ch + b, ch == '\'' ? 0 : 14 + first);
                if (i < n && ch != t.charAt(i)) look(score, a + ch + t.substring(i + 1), (near(ch, t.charAt(i)) ? 12 : 20) + first);
            }
            if (i < n && n > 2) look(score, a + t.substring(i + 1), 14 + first);
            if (i < n - 1) look(score, a + t.charAt(i + 1) + t.charAt(i) + t.substring(i + 2), 8 + first);
        }
    }

    private void look(Map<Integer, Integer> score, String w, int penalty) {
        int i = Arrays.binarySearch(keys, w);
        if (i >= 0) offer(score, i, freq[i] - penalty);
    }

    private static void offer(Map<Integer, Integer> score, int i, int s) {
        Integer old = score.get(i);
        if (old == null || old < s) score.put(i, s);
    }

    private static boolean near(char a, char b) {
        for (int r = 0; r < ROWS.length; r++) {
            int x = ROWS[r].indexOf(a);
            if (x < 0) continue;
            for (int q = Math.max(0, r - 1); q <= Math.min(2, r + 1); q++) {
                int y = ROWS[q].indexOf(b);
                if (y >= 0 && Math.abs(x - y) <= 1) return true;
            }
        }
        return false;
    }

    private static String plain(String s) { return s.replace('’', '\'').toLowerCase(Locale.ROOT); }

    /** Gives a suggestion the capitals of the typed text: "Lon" keeps its capital, "LON" gives "LONDON". */
    static String matchCase(String typed, String w) {
        int letters = 0, caps = 0;
        for (int i = 0; i < typed.length(); i++) {
            if (Character.isLetter(typed.charAt(i))) letters++;
            if (Character.isUpperCase(typed.charAt(i))) caps++;
        }
        if (letters > 1 && caps == letters) return w.toUpperCase(Locale.ROOT);
        return caps > 0 && Character.isUpperCase(typed.charAt(0)) ? capital(w) : w;
    }

    static String capital(String w) { return w.isEmpty() ? w : w.substring(0, 1).toUpperCase(Locale.ROOT) + w.substring(1); }

    /** The unfinished word at the end of the text before the cursor, or "". Parts of addresses and codes don't count. */
    static String tail(CharSequence before) {
        int i = before.length();
        while (i > 0 && (Character.isLetter(before.charAt(i - 1)) || before.charAt(i - 1) == '\'' || before.charAt(i - 1) == '’')) i--;
        if (i > 0 && (Character.isDigit(before.charAt(i - 1)) || "@#/_\\&.".indexOf(before.charAt(i - 1)) >= 0)) return "";
        while (i < before.length() && !Character.isLetter(before.charAt(i))) i++; // an opening quote isn't part of the word
        return before.subSequence(i, before.length()).toString();
    }
}
