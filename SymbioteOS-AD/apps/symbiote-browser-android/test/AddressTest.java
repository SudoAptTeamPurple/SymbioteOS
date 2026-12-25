package os.symbiote.browser;

import java.util.Objects;

public class AddressTest {
  private static int bad = 0, all = 0;
  private static void is(String what, Object got, Object want) { all++; if (!Objects.equals(got, want)) { bad++; System.out.println("FAIL " + what + ": got " + got + ", want " + want); } }

  public static void main(String[] args) {
    String[][] typed = {
        {"example.com", "https://example.com"}, {" example.com/a?b=c d", null}, {"example.com/a?b=c", "https://example.com/a?b=c"}, {"http://example.com", "http://example.com"},
        {"HTTPS://Example.com", "HTTPS://Example.com"}, {"example.com:8443/x", "https://example.com:8443/x"}, {"nas", null}, {"nas/", "http://nas/"}, {"nas:8096", "http://nas:8096"},
        {"nas.tail1234.ts.net", "http://nas.tail1234.ts.net"}, {"100.64.0.9:8096", "http://100.64.0.9:8096"}, {"192.168.1.1", "http://192.168.1.1"}, {"8.8.8.8", "https://8.8.8.8"},
        {"[::1]:80", "http://[::1]:80"}, {"localhost:3000", "http://localhost:3000"}, {"3.14", null}, {"what is 3.14", null}, {"10:30", null}, {"a@b.com", null}, {"user:pass@evil.com", null},
        {"javascript:alert(1)", null}, {"file:///sdcard/x", null}, {"content://x/y", null}, {"data:text/html,x", null}, {"about:blank", null}, {"intent://x#Intent;end", null}, {"", null}, {"  ", null},
        {"http://", null}, {"münchen.de", "https://xn--mnchen-3ya.de"}, {"why?", null}, {"c++", null}, {"example.com.", null}, {"-bad.com", null}, {"256.1.1.1", null}, {"line\nbreak.com", null}};
    for (String[] t : typed) is("url(" + t[0] + ")", Address.url(t[0]), t[1]);
    is("search", Address.search("Mojeek", " a b&c "), "https://www.mojeek.com/search?q=a+b%26c");
    is("search with an unknown engine", Address.search("x", "a"), "https://duckduckgo.com/?q=a");

    is("host", Address.host("https://User:pw@WWW.Example.com:8443/a@b"), "www.example.com");
    is("host stops at a backslash", Address.host("https://good.com\\@evil.com/"), "good.com");
    is("host of a query", Address.host("https://a.com?x=@b.com"), "a.com");
    is("host of about", Address.host("about:blank"), "");
    is("host of null", Address.host(null), "");

    for (String h : new String[] {"10.0.0.1", "172.16.0.1", "172.31.255.1", "192.168.0.1", "100.64.0.1", "100.127.1.1", "127.0.0.1", "nas.lan", "a.b.ts.net", "pi.local", "[fd7a:115c::1]", "[fe80::1]"}) is("home " + h, Address.home(h), true);
    for (String h : new String[] {"172.32.0.1", "100.128.0.1", "100.63.0.1", "11.0.0.1", "ts.net.evil.com", "notlocal", "lan.com", "[2001:db8::1]", "10.0.0.1.evil.com"}) is("home " + h, Address.home(h), false);

    is("upgradable", Address.upgradable("http://example.com/"), true);
    is("https already", Address.upgradable("https://example.com/"), false);
    is("tailnet stays http", Address.upgradable("http://nas.x.ts.net/"), false);
    is("one word stays http", Address.upgradable("http://nas:8096/"), false);
    is("upgrade", Address.upgrade("http://example.com:80/a?b"), "https://example.com/a?b");
    is("upgrade keeps other ports", Address.upgrade("http://example.com:8080"), "https://example.com:8080");

    is("name", Address.fileName("../../etc/passwd"), "_.._etc_passwd");
    is("name with hidden direction mark", Address.fileName("a\u202Egpj.apk"), "a_gpj.apk");
    is("empty name", Address.fileName("..."), "download");
    is("long name keeps its ending", Address.fileName("x".repeat(300) + ".pdf").endsWith("x.pdf"), true);
    is("long name length", Address.fileName("x".repeat(300) + ".pdf").length(), 120);
    System.out.println(all - bad + " of " + all + " address checks passed");
    if (bad > 0) System.exit(1);
  }
}
