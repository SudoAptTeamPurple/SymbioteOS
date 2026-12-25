package os.symbiote.mail;

import com.sun.mail.imap.IMAPFolder;
import com.sun.mail.imap.IMAPSSLStore;
import com.sun.mail.imap.IMAPStore;
import com.sun.mail.smtp.SMTPSSLTransport;
import com.sun.mail.smtp.SMTPTransport;
import java.io.ByteArrayOutputStream;
import java.io.File;
import java.io.FileOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.InetAddress;
import java.net.URL;
import java.net.UnknownHostException;
import java.nio.charset.Charset;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.Base64;
import java.util.Collections;
import java.util.Date;
import java.util.HashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Properties;
import java.util.UUID;
import java.util.regex.Pattern;
import javax.activation.CommandMap;
import javax.activation.DataHandler;
import javax.activation.FileDataSource;
import javax.activation.MailcapCommandMap;
import javax.mail.Address;
import javax.mail.AuthenticationFailedException;
import javax.mail.FetchProfile;
import javax.mail.Flags;
import javax.mail.Folder;
import javax.mail.FolderNotFoundException;
import javax.mail.Message;
import javax.mail.MessagingException;
import javax.mail.Multipart;
import javax.mail.Part;
import javax.mail.SendFailedException;
import javax.mail.Session;
import javax.mail.UIDFolder;
import javax.mail.URLName;
import javax.mail.internet.ContentType;
import javax.mail.internet.InternetAddress;
import javax.mail.internet.MimeBodyPart;
import javax.mail.internet.MimeMessage;
import javax.mail.internet.MimeMultipart;
import javax.mail.internet.MimeUtility;
import javax.mail.search.AndTerm;
import javax.mail.search.ComparisonTerm;
import javax.mail.search.FlagTerm;
import javax.mail.search.FromStringTerm;
import javax.mail.search.OrTerm;
import javax.mail.search.ReceivedDateTerm;
import javax.mail.search.SearchTerm;
import javax.mail.search.SubjectTerm;
import javax.net.ssl.HttpsURLConnection;
import javax.net.ssl.SSLSocketFactory;
import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

/**
 * Reads, sorts and sends mail for one account. Plain Java, so it is tested without a phone.
 * The rules live here, not in the page: every connection is encrypted, Bridge is reached only over the tailnet
 * and only with the certificate the person approved, and mail is changed or sent only if the account allows it.
 */
public class Engine {
  /** Something to tell the person. The word before the first colon, if in capitals, is a code for the page. */
  static class Fail extends IOException { Fail(String m) { super(m); } }

  static final int PAGE = 50;
  private static final int MB = 1024 * 1024, MAX_TEXT = 2 * MB, MAX_INLINE = 2 * MB, MAX_ALL_INLINE = 10 * MB, MAX_FILE = 50 * MB, MAX_OUT = 20 * MB, MAX_PEOPLE = 20;
  private static final List<String> PICTURES = Arrays.asList("image/png", "image/jpeg", "image/gif", "image/webp");
  private static final Pattern ADDRESS = Pattern.compile("[^@\\s<>\"',;:\\\\()\\[\\]\\p{Cntrl}]+@[A-Za-z0-9-]+(\\.[A-Za-z0-9-]+)*\\.[A-Za-z][A-Za-z0-9-]+");

  private IMAPStore store;
  private String storeKey = "";
  private IMAPFolder open;

  private static final java.util.logging.Logger QUIET = java.util.logging.Logger.getLogger("javax.mail"); // kept here, or Java forgets the setting
  static {
    QUIET.setLevel(java.util.logging.Level.OFF);
    // Android has no mailcap file; these are the types this app writes and reads.
    MailcapCommandMap map = new MailcapCommandMap();
    map.addMailcap("text/plain;;x-java-content-handler=com.sun.mail.handlers.text_plain");
    map.addMailcap("text/html;;x-java-content-handler=com.sun.mail.handlers.text_html");
    map.addMailcap("multipart/*;;x-java-content-handler=com.sun.mail.handlers.multipart_mixed");
    map.addMailcap("message/rfc822;;x-java-content-handler=com.sun.mail.handlers.message_rfc822");
    CommandMap.setDefaultCommandMap(map);
    // Real mail often breaks the rules; read it anyway.
    System.setProperty("mail.mime.multipart.allowempty", "true");
    System.setProperty("mail.mime.parameters.strict", "false");
    System.setProperty("mail.mime.address.strict", "false");
    System.setProperty("mail.mime.decodetext.strict", "false");
    System.setProperty("mail.mime.base64.ignoreerrors", "true");
    System.setProperty("mail.mime.uudecode.ignoreerrors", "true");
    System.setProperty("mail.mime.quotedprintable.ignoreerrors", "true");
    System.setProperty("mail.mime.ignoreunknownencoding", "true");
    System.setProperty("mail.mime.decodefilename", "true");
  }

  // ---------- account settings ----------
  /** The settings that are kept, checked and in one shape. Never holds the password. */
  static JSONObject clean(JSONObject in) throws JSONException, Fail {
    JSONObject c = new JSONObject();
    String kind = in.optString("kind");
    if (!kind.equals("bridge") && !kind.equals("mail")) throw new Fail("Choose what kind of account this is.");
    boolean bridge = kind.equals("bridge");
    String user = in.optString("user").trim(), host = host(in.optString("host"), bridge ? "computer" : "incoming mail server");
    if (!ADDRESS.matcher(user).matches()) throw new Fail("That does not look like an email address.");
    String login = in.optString("login").trim();
    if (login.isEmpty()) login = user;
    if (login.matches("(?s).*\\p{Cntrl}.*")) throw new Fail("That sign-in name can't be used.");
    String id = in.optString("id");
    c.put("id", id.matches("[a-z0-9-]{4,40}") ? id : UUID.randomUUID().toString());
    c.put("kind", kind).put("user", user).put("login", login).put("name", line(in.optString("name").trim(), 80)).put("host", host);
    c.put("smtpHost", bridge ? host : host(in.optString("smtpHost"), "outgoing mail server"));
    c.put("imapPort", port(in, "imapPort", bridge ? 1143 : 993)).put("smtpPort", port(in, "smtpPort", bridge ? 1025 : 465));
    c.put("imapTls", tls(in, "imapTls", bridge ? "starttls" : "ssl")).put("smtpTls", tls(in, "smtpTls", bridge ? "starttls" : "ssl"));
    String pin = in.optString("pin").toLowerCase(Locale.ROOT).replaceAll("[^0-9a-f]", "");
    c.put("pin", bridge && pin.length() == 64 ? pin : "");
    c.put("vault", in.optString("vault").equals("colony") ? "colony" : "work");
    return c.put("send", in.optBoolean("send")).put("change", in.optBoolean("change")).put("notify", in.optBoolean("notify"));
  }
  private static String host(String h, String what) throws Fail {
    h = h.trim().toLowerCase(Locale.ROOT);
    if (h.isEmpty()) throw new Fail("Fill in the name of the " + what + ".");
    if (h.length() > 253 || !h.matches("[a-z0-9]([a-z0-9.-]*[a-z0-9])?|[0-9a-f]*:[0-9a-f:]+")) throw new Fail("The name of the " + what + " can only be a server name or address, like mail.example.com.");
    return h;
  }
  private static int port(JSONObject in, String key, int usual) throws Fail {
    int p = in.optInt(key, usual);
    if (p < 1 || p > 65535) throw new Fail("A port is a number from 1 to 65535.");
    return p;
  }
  private static String tls(JSONObject in, String key, String usual) { String t = in.optString(key); return t.equals("ssl") || t.equals("starttls") ? t : usual; }
  /** Where the password goes. If any of this changes, the saved password is not reused. */
  static String target(JSONObject c) {
    return c.optString("kind") + "|" + c.optString("login") + "|" + c.optString("host") + "|" + c.optString("smtpHost") + "|" + c.optInt("imapPort") + "|" + c.optInt("smtpPort") + "|" + c.optString("pin");
  }
  private static boolean bridge(JSONObject c) { return c.optString("kind").equals("bridge"); }

  // ---------- connecting ----------
  /** Tailscale's own address ranges: 100.64.0.0/10 and fd7a:115c:a1e0::/48. */
  static boolean inTailnet(InetAddress a) {
    byte[] b = a.getAddress();
    if (b.length == 4) return (b[0] & 255) == 100 && (b[1] & 192) == 64;
    return (b[0] & 255) == 0xfd && (b[1] & 255) == 0x7a && (b[2] & 255) == 0x11 && (b[3] & 255) == 0x5c && (b[4] & 255) == 0xa1 && (b[5] & 255) == 0xe0;
  }
  protected boolean bridgeMayBeAt(InetAddress a) { return inTailnet(a); }
  protected boolean isPublic(InetAddress a) {
    byte[] b = a.getAddress();
    boolean unique = b.length == 16 && (b[0] & 0xfe) == 0xfc;
    return !(a.isAnyLocalAddress() || a.isLoopbackAddress() || a.isLinkLocalAddress() || a.isSiteLocalAddress() || a.isMulticastAddress() || unique || inTailnet(a));
  }
  protected SSLSocketFactory usualTrust() { return (SSLSocketFactory) SSLSocketFactory.getDefault(); }

  /** The address to connect to. A Bridge name that leads outside the tailnet is refused before anything is sent. */
  private String address(JSONObject c, String host) throws IOException {
    if (!bridge(c)) return host;
    InetAddress[] all;
    try { all = InetAddress.getAllByName(host); }
    catch (UnknownHostException e) { throw new Fail("REACH: This phone can't find “" + host + "”. Check that Tailscale is on, and that the name is right."); }
    for (InetAddress a : all) if (bridgeMayBeAt(a)) return a.getHostAddress();
    throw new Fail("TAILNET: “" + host + "” is not on your tailnet. Proton Mail Bridge is only used through Tailscale.");
  }
  private Session session(JSONObject c, String proto, String way, Pin pin) {
    Properties p = new Properties();
    String k = "mail." + proto + ".";
    p.setProperty(k + "connectiontimeout", "20000");
    p.setProperty(k + "timeout", "60000");
    p.setProperty(k + "writetimeout", "60000");
    if (way.equals("starttls")) { p.setProperty(k + "starttls.enable", "true"); p.setProperty(k + "starttls.required", "true"); }
    p.setProperty(k + "ssl.protocols", "TLSv1.3 TLSv1.2");
    p.setProperty(k + "ssl.checkserveridentity", pin == null ? "true" : "false"); // a pinned certificate is stronger than its name
    p.put(k + "ssl.socketFactory", pin == null ? usualTrust() : pin.factory());
    p.setProperty(k + "socketFactory.fallback", "false");
    p.setProperty(k + "ssl.socketFactory.fallback", "false");
    if (proto.startsWith("imap")) {
      p.setProperty(k + "peek", "true"); // reading never marks a message as read by itself
      p.setProperty(k + "fetchsize", "262144");
      p.setProperty(k + "connectionpoolsize", "1");
    } else {
      p.setProperty(k + "auth", "true");
      p.setProperty(k + "localhost", "[127.0.0.1]"); // the phone's own name stays private
    }
    return Session.getInstance(p);
  }

  private synchronized IMAPStore store(JSONObject c, String password) throws IOException {
    String key = c.optString("id") + "|" + target(c) + "|" + password.hashCode();
    if (store != null && key.equals(storeKey) && store.isConnected()) return store;
    close();
    boolean ssl = c.optString("imapTls").equals("ssl");
    Pin pin = bridge(c) ? new Pin(c.optString("pin")) : null;
    String at = address(c, c.optString("host"));
    Session s = session(c, ssl ? "imaps" : "imap", c.optString("imapTls"), pin);
    IMAPStore fresh = ssl ? new IMAPSSLStore(s, new URLName("imaps://")) : new IMAPStore(s, new URLName("imap://"));
    try { fresh.connect(at, c.optInt("imapPort"), c.optString("login"), password); }
    catch (MessagingException e) { quiet(fresh); throw explain(c, e, pin); }
    store = fresh;
    storeKey = key;
    return store;
  }
  synchronized void close() { open = null; storeKey = ""; if (store != null) quiet(store); store = null; }
  private static void quiet(javax.mail.Service s) { try { s.close(); } catch (MessagingException e) { /* already gone */ } }

  /** Asks Bridge for its certificate without signing in. */
  String look(JSONObject c) throws IOException {
    Pin pin = new Pin("");
    boolean ssl = c.optString("imapTls").equals("ssl");
    Session s = session(c, ssl ? "imaps" : "imap", c.optString("imapTls"), pin);
    IMAPStore probe = ssl ? new IMAPSSLStore(s, new URLName("imaps://")) : new IMAPStore(s, new URLName("imap://"));
    try { probe.connect(address(c, c.optString("host")), c.optInt("imapPort"), "nobody", "nothing"); }
    catch (MessagingException e) { if (pin.seen != null) return pin.seen; throw explain(c, e, null); }
    finally { quiet(probe); }
    throw new Fail("Bridge did not show a certificate.");
  }

  /** Signs in to read, and to send if that is on. Nothing is kept or sent. */
  synchronized void tryOut(JSONObject c, String password) throws IOException {
    close();
    store(c, password);
    if (c.optBoolean("send")) quiet(transport(c, password));
  }

  private static boolean caused(Throwable e, Class<?> kind) { for (int i = 0; e != null && i < 12; i++, e = e.getCause()) if (kind.isInstance(e)) return true; return false; }
  private static Fail explain(JSONObject c, Exception e, Pin pin) {
    if (e instanceof Fail) return (Fail) e;
    String where = bridge(c) ? "Proton Mail Bridge" : c.optString("host");
    if (pin != null && pin.wrong) return new Fail("CERT: Bridge's certificate is not the one you approved. If you reinstalled Bridge, check the new one in this account's settings. If not, don't connect.");
    if (e instanceof AuthenticationFailedException) return new Fail("LOGIN: " + (bridge(c) ? "Bridge refused the sign-in. Use the password Bridge shows for this mailbox, not your Proton password." : "The mail server refused the sign-in. Many services need an app password here, not your normal one."));
    if (caused(e, javax.net.ssl.SSLException.class) || String.valueOf(e.getMessage()).matches("(?s).*(STARTTLS|verify identity).*")) return new Fail("SECURE: No secure connection to " + where + " could be made, so nothing was sent to it.");
    if (caused(e, java.net.SocketException.class) || caused(e, java.net.SocketTimeoutException.class) || caused(e, UnknownHostException.class) || e instanceof com.sun.mail.util.MailConnectException)
      return new Fail("REACH: " + (bridge(c) ? "Can't reach Bridge. Check that the computer is awake, Bridge is running, and Tailscale is on for both." : "Can't reach " + where + ". Check the connection and the server name."));
    if (e instanceof FolderNotFoundException) return new Fail("That folder is not there any more.");
    String m = e.getMessage();
    return new Fail("The mail server had a problem" + (m == null || m.isEmpty() ? "." : ": " + line(m, 200)));
  }

  // ---------- one job at a time, with one fresh start if the line had dropped ----------
  private interface Job { Object run(IMAPStore s) throws MessagingException, IOException, JSONException; }
  private synchronized Object work(JSONObject c, String password, boolean again, Job job) throws IOException, JSONException {
    for (int turn = 0; ; turn++) {
      boolean kept = store != null;
      IMAPStore s = store(c, password);
      try { return job.run(s); }
      catch (Fail e) { throw e; }
      catch (JSONException e) { throw e; }
      catch (Exception e) {
        if (!(e instanceof MessagingException || e instanceof IOException || e instanceof IllegalStateException)) throw new Fail("This message could not be read: " + e.getClass().getSimpleName());
        boolean dropped = !s.isConnected() || caused(e, java.net.SocketException.class) || e instanceof javax.mail.StoreClosedException || e instanceof javax.mail.FolderClosedException || e instanceof IllegalStateException;
        if (dropped) close();
        if (!(dropped && kept && again && turn == 0)) throw explain(c, e, null);
      }
    }
  }
  private IMAPFolder folder(IMAPStore s, String name, boolean write, boolean fresh) throws MessagingException {
    if (open != null && open.isOpen() && !fresh && open.getFullName().equals(name) && (!write || open.getMode() == Folder.READ_WRITE)) return open;
    if (open != null && open.isOpen()) open.close(false);
    open = (IMAPFolder) s.getFolder(name);
    open.open(write ? Folder.READ_WRITE : Folder.READ_ONLY);
    return open;
  }
  private IMAPFolder same(IMAPStore s, String name, long validity, boolean write) throws MessagingException, Fail {
    IMAPFolder f = folder(s, name, write, false);
    if (f.getUIDValidity() != validity) throw new Fail("STALE: The folder changed on the server. Refresh the list.");
    return f;
  }

  // ---------- folders and lists ----------
  private static String role(IMAPFolder f) throws MessagingException {
    String name = f.getFullName();
    if (name.equalsIgnoreCase("INBOX")) return "inbox";
    for (String a : f.getAttributes()) {
      String t = a.toLowerCase(Locale.ROOT);
      if (t.matches("\\\\(sent|drafts|trash|junk|archive|all|flagged)")) return t.substring(1);
    }
    String n = f.getName().toLowerCase(Locale.ROOT);
    if (n.matches("sent|sent (mail|items|messages)")) return "sent";
    if (n.matches("drafts?")) return "drafts";
    if (n.matches("trash|bin|deleted( items| messages)?")) return "trash";
    if (n.matches("spam|junk( e?-?mail)?|bulk( mail)?")) return "junk";
    if (n.equals("archive")) return "archive";
    return n.equals("all mail") ? "all" : "";
  }
  private static List<IMAPFolder> allFolders(IMAPStore s) throws MessagingException {
    List<IMAPFolder> out = new ArrayList<IMAPFolder>();
    for (Folder f : s.getDefaultFolder().list("*")) if ((f.getType() & Folder.HOLDS_MESSAGES) != 0) out.add((IMAPFolder) f);
    return out;
  }
  private static IMAPFolder withRole(IMAPStore s, String role) throws MessagingException {
    for (IMAPFolder f : allFolders(s)) if (role(f).equals(role)) return f;
    return null;
  }
  JSONArray folders(final JSONObject c, String password) throws IOException, JSONException {
    return (JSONArray) work(c, password, true, new Job() { @Override public Object run(IMAPStore s) throws MessagingException, JSONException {
      JSONArray out = new JSONArray();
      for (IMAPFolder f : allFolders(s)) out.put(new JSONObject().put("path", f.getFullName()).put("name", f.getName()).put("role", role(f)));
      return out;
    } });
  }

  private static SearchTerm terms(JSONObject f) {
    List<SearchTerm> all = new ArrayList<SearchTerm>();
    if (f.optBoolean("unread")) all.add(new FlagTerm(new Flags(Flags.Flag.SEEN), false));
    if (f.optBoolean("starred")) all.add(new FlagTerm(new Flags(Flags.Flag.FLAGGED), true));
    if (f.optInt("days") > 0) all.add(new ReceivedDateTerm(ComparisonTerm.GE, new Date(System.currentTimeMillis() - Math.min(f.optInt("days"), 3650) * 86400000L)));
    String words = line(f.optString("words").trim(), 200);
    if (!words.isEmpty()) all.add(new OrTerm(new FromStringTerm(words), new SubjectTerm(words)));
    return all.isEmpty() ? null : all.size() == 1 ? all.get(0) : new AndTerm(all.toArray(new SearchTerm[0]));
  }
  /** Newest first. “before” is the place in the folder where the last page ended. */
  JSONObject list(final JSONObject c, String password, final String path, final int before, final JSONObject filter) throws IOException, JSONException {
    return (JSONObject) work(c, password, true, new Job() { @Override public Object run(IMAPStore s) throws MessagingException, JSONException {
      IMAPFolder f = folder(s, path, false, before == 0);
      SearchTerm term = terms(filter);
      int total = f.getMessageCount(), end = before > 0 ? Math.min(before - 1, total) : total;
      Message[] found;
      boolean more;
      if (term == null) {
        int start = Math.max(1, end - PAGE + 1);
        found = end < 1 ? new Message[0] : f.getMessages(start, end);
        more = start > 1;
      } else {
        List<Message> hits = new ArrayList<Message>();
        for (Message m : f.search(term)) if (m.getMessageNumber() <= end) hits.add(m);
        if (bridge(c) && !filter.optString("words").trim().isEmpty()) alsoHere(f, filter, end, hits);
        Collections.sort(hits, new java.util.Comparator<Message>() { @Override public int compare(Message a, Message b) { return a.getMessageNumber() - b.getMessageNumber(); } });
        more = hits.size() > PAGE;
        found = hits.subList(Math.max(0, hits.size() - PAGE), hits.size()).toArray(new Message[0]);
      }
      f.fetch(found, summary());
      JSONArray items = new JSONArray();
      for (int i = found.length - 1; i >= 0; i--) if (!found[i].isExpunged()) items.put(brief(f, found[i]));
      return new JSONObject().put("items", items).put("more", more).put("before", found.length > 0 ? found[0].getMessageNumber() : 0).put("validity", f.getUIDValidity());
    } });
  }
  /** Bridge compares search words with the coded form of a header, so it misses names like Søren. The newest 2000 are compared here too. */
  private static void alsoHere(IMAPFolder f, JSONObject filter, int end, List<Message> hits) throws MessagingException, JSONException {
    if (end < 1) return;
    String words = filter.optString("words").trim().toLowerCase(Locale.ROOT);
    SearchTerm rest = terms(new JSONObject(filter.toString()).put("words", ""));
    List<Message> look = new ArrayList<Message>();
    for (Message m : rest == null ? f.getMessages(Math.max(1, end - 1999), end) : f.search(rest)) if (m.getMessageNumber() <= end && m.getMessageNumber() > end - 2000) look.add(m);
    f.fetch(look.toArray(new Message[0]), summary());
    for (Message m : look) {
      StringBuilder all = new StringBuilder(text(m.getSubject()));
      if (m.getFrom() != null) for (Address a : m.getFrom()) all.append('\n').append(text(a instanceof InternetAddress ? ((InternetAddress) a).getPersonal() + " " + ((InternetAddress) a).getAddress() : a.toString()));
      if (all.toString().toLowerCase(Locale.ROOT).contains(words) && !hits.contains(m)) hits.add(m);
    }
  }
  private static FetchProfile summary() { FetchProfile p = new FetchProfile(); p.add(FetchProfile.Item.ENVELOPE); p.add(FetchProfile.Item.FLAGS); p.add(UIDFolder.FetchProfileItem.UID); return p; }
  private static JSONObject brief(IMAPFolder f, Message m) throws MessagingException, JSONException {
    JSONArray from = people(m.getFrom()), to = people(m.getRecipients(Message.RecipientType.TO));
    Date when = m.getSentDate();
    return new JSONObject().put("uid", f.getUID(m)).put("from", from).put("to", to).put("subject", text(m.getSubject())).put("date", when == null ? 0 : when.getTime())
        .put("seen", m.isSet(Flags.Flag.SEEN)).put("starred", m.isSet(Flags.Flag.FLAGGED)).put("answered", m.isSet(Flags.Flag.ANSWERED));
  }
  private static JSONArray people(Address[] all) throws JSONException {
    JSONArray out = new JSONArray();
    if (all != null) for (Address a : all) if (a instanceof InternetAddress) {
      InternetAddress i = (InternetAddress) a;
      out.put(new JSONObject().put("name", text(i.getPersonal())).put("addr", i.getAddress() == null ? "" : text(i.getAddress())));
    }
    return out;
  }
  /** Names and subjects can carry characters that reorder text to deceive; those are dropped. */
  static String text(String s) { return s == null ? "" : plain(s).replaceAll("[\\s\\p{Cntrl}\\u200e\\u200f\\u202a-\\u202e\\u2066-\\u2069]+", " ").trim(); }

  /** Some senders put bare UTF-8 in a header, which arrives as one letter per byte. */
  private static String plain(String s) {
    if (!s.matches("(?s)[\\x00-\\xff]*[\\x80-\\xff][\\x00-\\xff]*")) return s;
    try { return Charset.forName("UTF-8").newDecoder().decode(java.nio.ByteBuffer.wrap(s.getBytes("ISO-8859-1"))).toString(); } catch (IOException e) { return s; }
  }

  // ---------- one message ----------
  private static class Block { String text, html; }
  private static class Found { final List<Block> blocks = new ArrayList<Block>(); final Map<String, Part> pictures = new HashMap<String, Part>(), files = new java.util.LinkedHashMap<String, Part>(); final Map<String, String> cidPath = new HashMap<String, String>(); }

  private static String type(Part p) throws MessagingException {
    try { return new ContentType(p.getContentType()).getBaseType().toLowerCase(Locale.ROOT); } catch (javax.mail.internet.ParseException e) { return "application/octet-stream"; }
  }
  private static String fileName(Part p) throws MessagingException { try { return p.getFileName(); } catch (MessagingException e) { return null; } }
  private static void walk(Part p, String path, Block into, Found out, int depth) throws MessagingException, IOException {
    String type = type(p), name = fileName(p);
    boolean attached = Part.ATTACHMENT.equalsIgnoreCase(disposition(p));
    if (type.startsWith("multipart/") && depth < 20) {
      Object content;
      try { content = p.getContent(); } catch (MessagingException | IOException e) { if (caused(e, java.net.SocketException.class)) throw e; content = null; }
      if (content instanceof Multipart) {
        Multipart m = (Multipart) content;
        Block shared = into;
        if (type.equals("multipart/alternative") && into == null) { shared = new Block(); out.blocks.add(shared); }
        for (int i = 0; i < m.getCount(); i++) walk(m.getBodyPart(i), path.isEmpty() ? "" + i : path + "." + i, shared, out, depth + 1);
        return;
      }
    }
    if ((type.equals("text/plain") || type.equals("text/html")) && !attached && (name == null || name.isEmpty())) {
      Block b = into;
      if (b == null) { b = new Block(); out.blocks.add(b); }
      String body = words(p);
      if (type.equals("text/html")) b.html = b.html == null ? body : b.html + body; else b.text = b.text == null ? body : b.text + "\n" + body;
      return;
    }
    String[] ids = p.getHeader("Content-ID");
    if (ids != null && ids.length > 0 && PICTURES.contains(type) && !attached) {
      String id = ids[0].trim().replaceAll("^<|>$", "");
      out.pictures.put(id, p);
      out.cidPath.put(id, path);
      return;
    }
    out.files.put(path, p);
  }
  private static String disposition(Part p) { try { return p.getDisposition(); } catch (MessagingException e) { return null; } }
  private static String words(Part p) throws MessagingException, IOException {
    byte[] raw = bytes(p.getInputStream(), MAX_TEXT, true);
    String name = null;
    try { name = new ContentType(p.getContentType()).getParameter("charset"); } catch (javax.mail.internet.ParseException e) { /* guess below */ }
    if (name != null) try { return new String(raw, Charset.forName(MimeUtility.javaCharset(name.trim()))); } catch (IllegalArgumentException e) { /* guess below */ }
    try { return Charset.forName("UTF-8").newDecoder().decode(java.nio.ByteBuffer.wrap(raw)).toString(); } catch (java.nio.charset.CharacterCodingException e) { return new String(raw, "windows-1252"); }
  }
  private static byte[] bytes(InputStream in, int most, boolean cut) throws IOException {
    try {
      ByteArrayOutputStream out = new ByteArrayOutputStream();
      byte[] b = new byte[65536];
      for (int n; (n = in.read(b)) > 0; ) {
        if (out.size() + n > most) { if (!cut) throw new Fail("That is larger than " + most / MB + " MB."); out.write(b, 0, most - out.size()); break; }
        out.write(b, 0, n);
      }
      return out.toByteArray();
    } finally { in.close(); }
  }
  static String escape(String s) { return s.replace("&", "&amp;").replace("<", "&lt;").replace(">", "&gt;").replace("\"", "&quot;"); }

  private static Message find(IMAPFolder f, long uid) throws MessagingException, Fail {
    Message m = f.getMessageByUID(uid);
    if (m == null || m.isExpunged()) throw new Fail("STALE: This message is not in the folder any more.");
    return m;
  }
  /** The message to take apart. If the server can't describe its parts, the whole of it is read and described here. */
  private static Part parts(Message m) throws MessagingException, IOException {
    try { m.getContentType(); return m; }
    catch (MessagingException e) {
      if (!String.valueOf(e.getMessage()).contains("BODYSTRUCTURE")) throw e;
      if (m.getSize() > MAX_FILE) throw new Fail("This message is too large to open here.");
      return new MimeMessage((MimeMessage) m);
    }
  }
  JSONObject get(JSONObject c, String password, final String path, final long validity, final long uid) throws IOException, JSONException {
    return (JSONObject) work(c, password, true, new Job() { @Override public Object run(IMAPStore s) throws MessagingException, IOException, JSONException {
      IMAPFolder f = same(s, path, validity, false);
      Message m = find(f, uid);
      f.fetch(new Message[] {m}, summary());
      Found found = new Found();
      walk(parts(m), "", null, found, 0);
      boolean anyHtml = false;
      for (Block b : found.blocks) anyHtml |= b.html != null;
      StringBuilder text = new StringBuilder(), html = new StringBuilder();
      for (Block b : found.blocks) {
        if (b.text != null) text.append(text.length() > 0 ? "\n\n" : "").append(b.text);
        if (anyHtml) html.append(b.html != null ? b.html : "<div style=\"white-space:pre-wrap\">" + escape(b.text == null ? "" : b.text) + "</div>");
      }
      JSONObject cid = new JSONObject();
      int room = MAX_ALL_INLINE;
      for (Map.Entry<String, Part> e : found.pictures.entrySet()) {
        Part p = e.getValue();
        if (anyHtml && html.indexOf(e.getKey()) >= 0 && p.getSize() < MAX_INLINE * 4 / 3) {
          byte[] data = bytes(p.getInputStream(), MAX_INLINE * 2, true);
          if (data.length <= MAX_INLINE && data.length <= room) { room -= data.length; cid.put(e.getKey(), "data:" + type(p) + ";base64," + Base64.getEncoder().encodeToString(data)); continue; }
        }
        found.files.put(found.cidPath.get(e.getKey()), p);
      }
      JSONArray files = new JSONArray();
      for (Map.Entry<String, Part> e : found.files.entrySet()) {
        Part p = e.getValue();
        String type = type(p), name = safeName(fileName(p), type);
        int size = p.getSize();
        String[] coding = p.getHeader("Content-Transfer-Encoding");
        if (size > 0 && coding != null && coding.length > 0 && coding[0].trim().equalsIgnoreCase("base64")) size = (int) (size / 78.0 * 57);
        files.put(new JSONObject().put("at", e.getKey()).put("name", name).put("type", type).put("size", size).put("invite", isInvite(name, type)));
      }
      String[] id = m.getHeader("Message-ID"), refs = m.getHeader("References");
      return brief(f, m).put("cc", people(m.getRecipients(Message.RecipientType.CC))).put("reply", people(m.getReplyTo()))
          .put("messageId", id == null ? "" : line(id[0], 900)).put("references", refs == null ? "" : line(refs[0], 5000))
          .put("text", found.blocks.isEmpty() ? "" : text.toString()).put("html", anyHtml ? html.toString() : "").put("cid", cid).put("files", files);
    } });
  }
  static boolean isInvite(String name, String type) { return type.equals("text/calendar") || type.equals("application/ics") || name.toLowerCase(Locale.ROOT).endsWith(".ics"); }
  static String safeName(String name, String type) {
    String n = name == null ? "" : text(name).replaceAll(".*[/\\\\]", "").replaceAll("[<>:\"|?*]", "_").replaceAll("^[. ]+|[. ]+$", "");
    if (n.isEmpty()) n = type.equals("text/calendar") ? "invite.ics" : type.equals("message/rfc822") ? "message.eml" : type.startsWith("image/") ? "picture." + type.substring(6).replaceAll("[^a-z0-9]", "") : "attachment";
    if (n.length() > 120) { int dot = n.lastIndexOf('.'); String end = dot > 0 && n.length() - dot <= 12 ? n.substring(dot) : ""; n = n.substring(0, 120 - end.length()) + end; }
    return n;
  }
  /** Saves one attachment into a folder of its own. It is written as data and never run. */
  File attachment(JSONObject c, String password, final String path, final long validity, final long uid, final String at, final File into) throws IOException, JSONException {
    return (File) work(c, password, true, new Job() { @Override public Object run(IMAPStore s) throws MessagingException, IOException {
      Part p = parts(find(same(s, path, validity, false), uid));
      if (!at.isEmpty()) for (String step : at.split("\\.")) {
        Object content = p.getContent();
        int i = Integer.parseInt(step);
        if (!(content instanceof Multipart) || i >= ((Multipart) content).getCount()) throw new Fail("That attachment is not there.");
        p = ((Multipart) content).getBodyPart(i);
      }
      byte[] data = bytes(p.getInputStream(), MAX_FILE, false);
      File dir = new File(into, UUID.randomUUID().toString());
      if (!dir.mkdirs()) throw new Fail("There is no room to save the attachment.");
      File file = new File(dir, safeName(fileName(p), type(p)));
      OutputStream out = new FileOutputStream(file);
      try { out.write(data); } finally { out.close(); }
      return file;
    } });
  }

  // ---------- changing mail ----------
  boolean change(final JSONObject c, String password, final String path, final long validity, final JSONArray uids, final String what) throws IOException, JSONException {
    if (!c.optBoolean("change")) throw new Fail("CHANGEOFF: This account is read-only. You can allow changes in its settings.");
    final long[] ids = new long[uids.length()];
    for (int i = 0; i < ids.length; i++) ids[i] = uids.getLong(i);
    // Not repeated by itself: if the line drops halfway, a second move could hit other mail.
    work(c, password, false, new Job() { @Override public Object run(IMAPStore s) throws MessagingException, Fail {
      IMAPFolder to = null;
      if (what.equals("archive") || what.equals("trash") || what.equals("inbox")) {
        to = withRole(s, what);
        if (to == null && what.equals("archive")) to = withRole(s, "all");
        if (to == null) throw new Fail("This account has no " + (what.equals("trash") ? "Trash" : "Archive") + " folder.");
        if (to.getFullName().equals(path)) throw new Fail("It is already there.");
      }
      IMAPFolder f = same(s, path, validity, true);
      List<Message> list = new ArrayList<Message>();
      for (Message m : f.getMessagesByUID(ids)) if (m != null) list.add(m);
      if (list.isEmpty()) throw new Fail("STALE: This message is not in the folder any more.");
      Message[] all = list.toArray(new Message[0]);
      if (what.equals("read") || what.equals("unread")) f.setFlags(all, new Flags(Flags.Flag.SEEN), what.equals("read"));
      else if (what.equals("star") || what.equals("unstar")) f.setFlags(all, new Flags(Flags.Flag.FLAGGED), what.equals("star"));
      else if (to == null) throw new Fail("Unknown change.");
      else if (s.hasCapability("MOVE")) f.moveMessages(all, to);
      else if (s.hasCapability("UIDPLUS")) { f.copyMessages(all, to); f.setFlags(all, new Flags(Flags.Flag.DELETED), true); f.expunge(all); } // takes out only these
      else throw new Fail("This mail server can't move single messages safely, so nothing was changed.");
      return null;
    } });
    return true;
  }

  // ---------- sending ----------
  private static String line(String s, int most) { s = s.replaceAll("\\p{Cntrl}+", " "); return s.length() > most ? s.substring(0, most) : s; }
  private static InternetAddress[] recipients(JSONArray in) throws JSONException, IOException, MessagingException {
    List<InternetAddress> out = new ArrayList<InternetAddress>();
    if (in != null) for (int i = 0; i < in.length(); i++) {
      String a = in.getString(i).trim();
      if (!ADDRESS.matcher(a).matches()) throw new Fail("“" + line(a, 80) + "” is not a full email address.");
      out.add(new InternetAddress(a, true));
    }
    return out.toArray(new InternetAddress[0]);
  }
  /** A message whose id does not give away the phone's name. */
  private static class Letter extends MimeMessage {
    private final String domain;
    Letter(Session s, String domain) { super(s); this.domain = domain; }
    @Override protected void updateMessageID() throws MessagingException { if (getHeader("Message-ID") == null) setHeader("Message-ID", "<" + UUID.randomUUID() + "@" + domain + ">"); }
  }
  static MimeMessage build(JSONObject c, JSONObject d, List<File> files) throws IOException, JSONException, MessagingException {
    InternetAddress[] to = recipients(d.optJSONArray("to")), cc = recipients(d.optJSONArray("cc")), bcc = recipients(d.optJSONArray("bcc"));
    int n = to.length + cc.length + bcc.length;
    if (n == 0) throw new Fail("Add at least one person to send it to.");
    if (n > MAX_PEOPLE) throw new Fail("That is more than " + MAX_PEOPLE + " people. Send it from your mail service instead.");
    String user = c.getString("user"), name = c.optString("name");
    MimeMessage m = new Letter(Session.getInstance(new Properties()), user.substring(user.lastIndexOf('@') + 1));
    m.setFrom(name.isEmpty() ? new InternetAddress(user) : new InternetAddress(user, name, "UTF-8"));
    m.setRecipients(Message.RecipientType.TO, to);
    if (cc.length > 0) m.setRecipients(Message.RecipientType.CC, cc);
    m.setSubject(line(d.optString("subject"), 900), "UTF-8");
    m.setSentDate(new Date());
    String reply = line(d.optString("inReplyTo"), 900).trim();
    if (!reply.isEmpty()) {
      m.setHeader("In-Reply-To", reply);
      m.setHeader("References", MimeUtility.fold(12, (line(d.optString("references"), 5000).trim() + " " + reply).trim()));
    }
    String body = d.optString("body").replace("\r\n", "\n").replace("\n", "\r\n");
    if (files.isEmpty()) m.setText(body, "UTF-8");
    else {
      long size = 0;
      MimeMultipart all = new MimeMultipart();
      MimeBodyPart words = new MimeBodyPart();
      words.setText(body, "UTF-8");
      all.addBodyPart(words);
      for (final File f : files) {
        size += f.length();
        MimeBodyPart p = new MimeBodyPart();
        p.setDataHandler(new DataHandler(new FileDataSource(f) { @Override public String getContentType() { return "application/octet-stream"; } }));
        p.setFileName(MimeUtility.encodeText(f.getName(), "UTF-8", null));
        p.setDisposition(Part.ATTACHMENT);
        all.addBodyPart(p);
      }
      if (size > MAX_OUT) throw new Fail("The attachments are larger than " + MAX_OUT / MB + " MB together.");
      m.setContent(all);
    }
    m.saveChanges();
    return m;
  }
  private SMTPTransport transport(JSONObject c, String password) throws IOException {
    boolean ssl = c.optString("smtpTls").equals("ssl");
    Pin pin = bridge(c) ? new Pin(c.optString("pin")) : null;
    String at = address(c, c.optString("smtpHost"));
    Session s = session(c, ssl ? "smtps" : "smtp", c.optString("smtpTls"), pin);
    SMTPTransport t = ssl ? new SMTPSSLTransport(s, new URLName("smtps://")) : new SMTPTransport(s, new URLName("smtp://"));
    try { t.connect(at, c.optInt("smtpPort"), c.optString("login"), password); }
    catch (MessagingException e) { quiet(t); throw explain(c, e, pin); }
    return t;
  }
  /** Sends once. It is never tried again by itself, so nobody gets a message twice. */
  JSONObject send(final JSONObject c, String password, JSONObject d, List<File> files) throws IOException, JSONException {
    if (!c.optBoolean("send")) throw new Fail("SENDOFF: Sending is off for this account. You can turn it on in its settings.");
    if (!d.optBoolean("confirmed")) throw new Fail("Sending needs your approval first.");
    final MimeMessage m;
    List<Address> all = new ArrayList<Address>();
    try {
      m = build(c, d, files);
      Collections.addAll(all, m.getAllRecipients());
      Collections.addAll(all, recipients(d.optJSONArray("bcc"))); // only the server is told about these
    } catch (MessagingException e) { throw new Fail("The message could not be put together: " + e.getMessage()); }
    SMTPTransport t = transport(c, password);
    try { t.sendMessage(m, all.toArray(new Address[0])); }
    catch (SendFailedException e) {
      if (caused(e, java.net.SocketException.class) || caused(e, java.net.SocketTimeoutException.class) || String.valueOf(e.getMessage()).contains("[EOF]")) throw unsure();
      Address[] bad = e.getInvalidAddresses();
      throw new Fail("Not sent. The mail server refused " + (bad != null && bad.length > 0 ? bad[0].toString() + ": " : "it: ") + line(String.valueOf(e.getNextException() == null ? e.getMessage() : e.getNextException().getMessage()), 200));
    } catch (MessagingException e) { throw unsure(); }
    finally { quiet(t); }
    JSONObject out = new JSONObject().put("sent", true).put("note", "");
    // Bridge and Gmail keep a copy by themselves; others expect the app to do it.
    if (bridge(c) || c.optString("smtpHost").endsWith(".gmail.com")) return out;
    try {
      work(c, password, false, new Job() { @Override public Object run(IMAPStore s) throws MessagingException, Fail {
        IMAPFolder sent = withRole(s, "sent");
        if (sent == null) throw new Fail("There is no Sent folder.");
        m.setFlag(Flags.Flag.SEEN, true);
        sent.appendMessages(new Message[] {m});
        return null;
      } });
    } catch (IOException e) { out.put("note", "It was sent, but no copy could be put in your Sent folder."); }
    return out;
  }
  private static Fail unsure() { return new Fail("UNSURE: The connection stopped while sending, so it may or may not have gone out. Look in your Sent folder before you try again."); }

  // ---------- new mail ----------
  /** Unread mail that came after “last”. A first look only remembers where the inbox ends. */
  JSONObject fresh(JSONObject c, String password, final long validity, final long last) throws IOException, JSONException {
    return (JSONObject) work(c, password, true, new Job() { @Override public Object run(IMAPStore s) throws MessagingException, JSONException {
      IMAPFolder f = folder(s, "INBOX", false, true);
      long now = f.getUIDValidity(), newest = last;
      JSONArray items = new JSONArray();
      if (now != validity) newest = f.getMessageCount() == 0 ? 0 : f.getUID(f.getMessage(f.getMessageCount()));
      else {
        Message[] got = f.getMessagesByUID(last + 1, UIDFolder.LASTUID);
        f.fetch(got, summary());
        for (Message m : got) if (f.getUID(m) > last) { newest = Math.max(newest, f.getUID(m)); if (!m.isSet(Flags.Flag.SEEN)) items.put(brief(f, m)); }
      }
      return new JSONObject().put("validity", now).put("last", newest).put("items", items);
    } });
  }

  // ---------- pictures from the web, only when the person asks ----------
  String picture(String address) throws IOException {
    for (int hop = 0; hop < 4; hop++) {
      URL url = new URL(address);
      if (!url.getProtocol().equals("https")) throw new Fail("Only pictures from secure addresses are loaded.");
      for (InetAddress a : InetAddress.getAllByName(url.getHost())) if (!isPublic(a)) throw new Fail("That picture is not on the public web.");
      HttpsURLConnection web = (HttpsURLConnection) url.openConnection();
      web.setSSLSocketFactory(usualTrust());
      web.setInstanceFollowRedirects(false);
      web.setUseCaches(false);
      web.setConnectTimeout(10000);
      web.setReadTimeout(15000);
      web.setRequestProperty("User-Agent", "Mozilla/5.0");
      web.setRequestProperty("Accept", "image/png,image/jpeg,image/webp,image/gif");
      try {
        int code = web.getResponseCode();
        if (code >= 301 && code <= 308 && web.getHeaderField("Location") != null) { address = new URL(url, web.getHeaderField("Location")).toString(); continue; }
        String type = String.valueOf(web.getContentType()).replaceAll(";.*", "").trim().toLowerCase(Locale.ROOT);
        if (code != 200 || !PICTURES.contains(type)) throw new Fail("There is no picture there.");
        return "data:" + type + ";base64," + Base64.getEncoder().encodeToString(bytes(web.getInputStream(), 5 * MB, false));
      } finally { web.disconnect(); }
    }
    throw new Fail("That picture could not be found.");
  }
}
