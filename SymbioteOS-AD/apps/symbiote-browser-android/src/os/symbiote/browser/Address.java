package os.symbiote.browser;

import java.io.UnsupportedEncodingException;
import java.net.IDN;
import java.net.URLEncoder;
import java.util.LinkedHashMap;
import java.util.Locale;
import java.util.Map;
import java.util.regex.Pattern;

/** What an address means. No Android classes here, so plain Java can test it. */
final class Address {
  static final Map<String, String> SEARCH = new LinkedHashMap<>();
  static {
    SEARCH.put("DuckDuckGo", "https://duckduckgo.com/?q=");
    SEARCH.put("Startpage", "https://www.startpage.com/do/search?query=");
    SEARCH.put("Brave Search", "https://search.brave.com/search?q=");
    SEARCH.put("Mojeek", "https://www.mojeek.com/search?q=");
  }
  private static final Pattern IP4 = Pattern.compile("(25[0-5]|2[0-4]\\d|1?\\d?\\d)(\\.(25[0-5]|2[0-4]\\d|1?\\d?\\d)){3}");
  private static final Pattern NAME = Pattern.compile("([a-z0-9_]([a-z0-9_-]*[a-z0-9])?\\.)+[a-z]([a-z0-9-]*[a-z0-9])");
  private static final Pattern WORD = Pattern.compile("[a-z0-9]([a-z0-9-]*[a-z0-9])?");

  private Address() {}

  /** The address to open, or null when the text is something to search for. */
  static String url(String typed) {
    String s = typed.trim();
    if (s.isEmpty() || s.matches("(?s).*\\s.*")) return null;
    if (s.regionMatches(true, 0, "https://", 0, 8) || s.regionMatches(true, 0, "http://", 0, 7)) return host(s).isEmpty() ? null : s;
    if (s.contains("://")) return null;
    int end = end(s, 0);
    String place = s.substring(0, end), rest = s.substring(end);
    if (place.indexOf('@') >= 0) return null;
    int colon = place.startsWith("[") ? place.indexOf(':', Math.max(0, place.indexOf(']'))) : place.indexOf(':');
    boolean port = colon >= 0;
    if (port && !place.substring(colon + 1).matches("\\d{1,5}")) return null;
    String name = ascii(port ? place.substring(0, colon) : place);
    String full = name + (port ? place.substring(colon) : "") + rest;
    if (home(name)) return "http://" + full;
    // A single word is a tailnet name when it has a port or a slash: nas/ or nas:8096.
    if (WORD.matcher(name).matches()) return port && !name.matches("\\d+") || rest.startsWith("/") ? "http://" + full : null;
    return NAME.matcher(name).matches() || IP4.matcher(name).matches() ? "https://" + full : null;
  }

  static String search(String engine, String words) {
    String base = SEARCH.containsKey(engine) ? SEARCH.get(engine) : SEARCH.get("DuckDuckGo");
    try { return base + URLEncoder.encode(words.trim(), "UTF-8"); } catch (UnsupportedEncodingException e) { throw new IllegalStateException(e); }
  }

  private static int end(String s, int from) {
    for (int i = from; i < s.length(); i++) if ("/?#\\".indexOf(s.charAt(i)) >= 0) return i;
    return s.length();
  }
  private static String ascii(String name) {
    if (name.startsWith("[")) return name.toLowerCase(Locale.ROOT);
    try { return IDN.toASCII(name).toLowerCase(Locale.ROOT); } catch (IllegalArgumentException e) { return ""; }
  }

  /** The host of a web address in lower case, without port or sign-in part. Empty when it is not a web address. */
  static String host(String url) {
    if (url == null) return "";
    int from = url.regionMatches(true, 0, "https://", 0, 8) ? 8 : url.regionMatches(true, 0, "http://", 0, 7) ? 7 : -1;
    if (from < 0) return "";
    String place = url.substring(from, end(url, from));
    place = place.substring(place.lastIndexOf('@') + 1);
    int colon = place.startsWith("[") ? place.indexOf(':', Math.max(0, place.indexOf(']'))) : place.indexOf(':');
    return ascii(colon < 0 ? place : place.substring(0, colon));
  }
  static boolean secure(String url) { return url != null && url.regionMatches(true, 0, "https://", 0, 8); }
  static boolean web(String url) { return !host(url).isEmpty(); }

  /** Addresses that only exist at home or on the tailnet, where plain http is normal. */
  static boolean home(String host) {
    if (host.equals("localhost") || host.matches(".+\\.(ts\\.net|local|lan|home|internal|localhost|home\\.arpa)")) return true;
    if (host.startsWith("[")) return host.equals("[::1]") || host.matches("\\[(f[cd][0-9a-f]{2}|fe[89ab][0-9a-f]):.*\\]");
    if (!IP4.matcher(host).matches()) return false;
    String[] p = host.split("\\.");
    int a = Integer.parseInt(p[0]), b = Integer.parseInt(p[1]);
    return a == 10 || a == 127 || a == 192 && b == 168 || a == 169 && b == 254 || a == 172 && b >= 16 && b <= 31 || a == 100 && b >= 64 && b <= 127;
  }
  /** http to a public site: worth trying https instead. A one-word host is a tailnet name. */
  static boolean upgradable(String url) {
    String host = host(url);
    return !host.isEmpty() && !secure(url) && !home(host) && host.indexOf('.') >= 0;
  }
  /** The same page over https. A port stays only if it is not http's own. */
  static String upgrade(String url) {
    int end = end(url, 7);
    String place = url.substring(7, end);
    return "https://" + (place.endsWith(":80") ? place.substring(0, place.length() - 3) : place) + url.substring(end);
  }

  /** A file name that is safe to write: no folders, control characters or leading dots. */
  static String fileName(String name) {
    String s = name == null ? "" : name.replaceAll("[\\p{Cntrl}\\p{Cf}/\\\\:*?\"<>|]", "_").replaceAll("^[. ]+|[. ]+$", "");
    if (s.length() > 120) { int dot = s.lastIndexOf('.'); String end = dot > 0 && s.length() - dot <= 12 ? s.substring(dot) : ""; s = s.substring(0, 120 - end.length()) + end; }
    return s.isEmpty() ? "download" : s;
  }
}
