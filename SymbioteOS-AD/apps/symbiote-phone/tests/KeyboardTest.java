// Checks Symbiote Keyboard's suggestions and dictated text on a computer (no phone needed).
package os.symbiote.keyboard;

import java.io.FileInputStream;
import java.util.List;

public class KeyboardTest {
    static int bad, all;

    static void eq(String what, Object want, Object got) {
        all++;
        if (!want.equals(got)) { bad++; System.out.println("FAIL " + what + ": wanted [" + want + "], got [" + got + "]"); }
    }

    static Words words;

    static void first(String typed, String want) {
        List<String> s = words.suggest(typed, 3);
        eq(typed + " " + s, want, s.isEmpty() ? "" : s.get(0));
    }

    static void has(String typed, String want) {
        List<String> s = words.suggest(typed, 3);
        eq(typed + " " + s + " has " + want, true, s.contains(want));
    }

    public static void main(String[] a) throws Exception {
        words = Words.read(new FileInputStream(a[0]));
        first("teh", "the"); first("dont", "don't"); first("Dont", "Don't"); first("im", "I'm"); first("i", "I");
        first("london", "London"); first("recieve", "receive"); has("helo", "hello"); first("ill", "I'll"); first("cant", "can't"); first("becuase", "because");
        first("tomorow", "tomorrow"); first("wprld", "world");
        has("wor", "work"); has("tomor", "tomorrow"); has("Tomor", "Tomorrow"); has("TOMOR", "TOMORROW"); has("keyb", "keyboard");
        has("mond", "Monday"); has("don’", "don't");
        eq("nonsense", 0, words.suggest("xqzvkw", 3).size());
        eq("empty", 0, words.suggest("", 3).size());
        eq("never offers what is typed", false, words.suggest("hello", 3).contains("hello"));
        for (String w : new String[] {"fuc", "shi", "cun", "nig", "bitc"}) for (String s : words.suggest(w, 3))
            eq("clean " + s, false, s.matches("(fuck|shit|cunt|nigg|bitch).*"));

        eq("tail", "hel", Words.tail("say hel")); eq("tail quote", "hel", Words.tail("say 'hel")); eq("tail inner", "don't", Words.tail("I don't"));
        eq("tail space", "", Words.tail("hello ")); eq("tail digits", "", Words.tail("abc123de")); eq("tail mail", "", Words.tail("me@exam")); eq("tail site", "", Words.tail("example.com")); eq("tail none", "", Words.tail(""));

        eq("start", "Hello world", Dictation.format("hello world", "", true, words));
        eq("space", " and then", Dictation.format("and then", "Hello", false, words));
        eq("no double space", "and then", Dictation.format("and then", "Hello ", false, words));
        eq("marks", "Hello, are you there? Yes", Dictation.format("hello comma are you there question mark yes", "", true, words));
        eq("names", " I'm in London on Monday", Dictation.format("i'm in london on monday", "ok", false, words));
        eq("lines", " done.\nNext\n\nLast", Dictation.format("done full stop new line next new paragraph last", "all", false, words));
        eq("period word", " a period of time.", Dictation.format("a period of time period", "x", false, words));
        eq("noise", "", Dictation.format("huh", "", true, words)); eq("silence", "", Dictation.format("", "", true, words));
        eq("unknown", " well", Dictation.format("[unk] well", "x", false, words));
        eq("no list yet", "I think so", Dictation.format("i think so", "", false, null));
        eq("bracket", "yes", Dictation.format("yes", "(", false, words));
        long t = System.nanoTime();
        for (int i = 0; i < 200; i++) { words.suggest("s", 3); words.suggest("recieve", 3); }
        System.out.println((System.nanoTime() - t) / 400000 + " us per suggestion");
        System.out.println(all - bad + " of " + all + " checks passed");
        if (bad > 0) System.exit(1);
    }
}
