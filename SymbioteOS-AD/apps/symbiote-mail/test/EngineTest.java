package os.symbiote.mail;

import java.io.File;
import java.net.InetAddress;
import java.nio.file.Files;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.Base64;
import java.util.Collections;
import java.util.List;
import org.json.JSONArray;
import org.json.JSONObject;

/** The phone's engine against real mail servers on this computer. Started by run.sh. */
public class EngineTest {
  interface Try { Object run() throws Exception; }
  static int checks;
  static long clock = System.currentTimeMillis();
  static void slow(String what) { long now = System.currentTimeMillis(); if (now - clock > 3000) System.out.println("slow, " + (now - clock) + " ms before: " + what); clock = now; }
  static void ok(boolean yes, String what) { checks++; slow(what); if (!yes) throw new AssertionError(what); }
  static void same(Object got, Object want, String what) { checks++; slow(what); if (!String.valueOf(want).equals(String.valueOf(got))) throw new AssertionError(what + "\n  want: " + want + "\n  got:  " + got); }
  static void fails(String start, String what, Try t) throws Exception {
    checks++;
    slow(what);
    try { t.run(); } catch (Engine.Fail e) { if (!e.getMessage().startsWith(start)) throw new AssertionError(what + ": " + e.getMessage()); return; }
    throw new AssertionError(what + ": nothing stopped it");
  }
  static JSONObject row(JSONObject list, String subject) { for (Object o : list.getJSONArray("items")) if (((JSONObject) o).getString("subject").contains(subject)) return (JSONObject) o; throw new AssertionError("not listed: " + subject); }
  static JSONObject set(JSONObject c, Object... kv) { JSONObject n = new JSONObject(c.toString()); for (int i = 0; i < kv.length; i += 2) n.put((String) kv[i], kv[i + 1]); return n; }
  static final JSONObject ALL = new JSONObject();

  public static void main(String[] a) {
    try { all(a); System.exit(0); } catch (Throwable e) { e.printStackTrace(); System.exit(1); } // the mail library's threads would hold it open
  }
  static void all(String[] a) throws Exception {
    JSONObject ports = new JSONObject(a[0]);
    File work = new File(ports.getString("work"));
    rules();
    String ca = work + "/ca.crt";

    // ---------- Bridge: the certificate comes first ----------
    TestEngine e = new TestEngine(ca);
    JSONObject plain = Engine.clean(TestEngine.bridge(ports));
    String shown = e.look(plain);
    java.security.cert.Certificate cert;
    try (java.io.InputStream in = Files.newInputStream(new File(work, "bridge.crt").toPath())) { cert = java.security.cert.CertificateFactory.getInstance("X.509").generateCertificate(in); }
    StringBuilder hex = new StringBuilder();
    for (byte b : java.security.MessageDigest.getInstance("SHA-256").digest(cert.getEncoded())) hex.append(String.format("%02x", b & 255));
    same(shown, hex, "the certificate that is shown is Bridge's own");
    fails("CERT:", "Bridge without an approved certificate", () -> e.folders(plain, "bridge-pass"));
    fails("CERT:", "Bridge with another certificate", () -> e.folders(set(plain, "pin", String.join("", Collections.nCopies(64, "a"))), "bridge-pass"));
    fails("TAILNET:", "Bridge outside the tailnet", () -> new Engine().look(plain));
    JSONObject bridge = set(plain, "pin", shown);
    fails("LOGIN:", "a wrong password", () -> e.folders(bridge, "nope"));
    fails("SECURE:", "an ordinary account with a certificate nobody vouches for", () -> new Engine().folders(Engine.clean(TestEngine.mail(ports)), "mail-pass"));
    fails("SECURE:", "an ordinary account with a certificate for another name", () -> e.folders(set(Engine.clean(TestEngine.mail(ports)), "host", "127.0.0.1"), "mail-pass"));
    fails("REACH:", "a server that is off", () -> e.folders(set(bridge, "imapPort", 1), "bridge-pass"));

    account(e, bridge, "bridge-pass", new File(work, "bridge-sent"), true);
    e.close();
    TestEngine m = new TestEngine(ca);
    account(m, Engine.clean(TestEngine.mail(ports)), "mail-pass", new File(work, "mail-sent"), false);
    m.close();
    System.out.println(checks + " checks passed");
  }

  static void rules() throws Exception {
    JSONObject base = new JSONObject().put("kind", "mail").put("user", "a@example.com").put("host", "imap.example.com").put("smtpHost", "smtp.example.com");
    JSONObject c = Engine.clean(set(base, "password", "secret", "send", true, "vault", "os"));
    ok(!c.has("password") && !c.toString().contains("secret"), "the password is not part of the settings");
    same(c.getInt("imapPort") + c.getString("imapTls") + c.getInt("smtpPort") + c.getString("smtpTls") + c.getString("vault"), "993ssl465sslwork", "usual settings");
    same(Engine.clean(set(base, "imapTls", "none")).getString("imapTls"), "ssl", "there is no unencrypted choice");
    ok(!Engine.clean(base).getBoolean("send") && !Engine.clean(base).getBoolean("change"), "read-only until the person says so");
    for (String bad : new String[] {"", "a@b", "a b@example.com", "a@example.com\r\nBcc: x@example.com", "A <a@example.com>"}) fails("That does not look", "address " + bad, () -> Engine.clean(set(base, "user", bad)));
    for (String bad : new String[] {"http://example.com", "example.com:99", "a b", "-x"}) fails("The name of the", "server " + bad, () -> Engine.clean(set(base, "host", bad)));
    for (String in : new String[] {"100.64.0.1", "100.127.255.254", "fd7a:115c:a1e0::1"}) ok(Engine.inTailnet(InetAddress.getByName(in)), in);
    for (String out : new String[] {"100.63.0.1", "100.128.0.1", "10.0.0.1", "192.168.1.5", "127.0.0.1", "8.8.8.8", "fd7a:115c:a1e1::1"}) ok(!Engine.inTailnet(InetAddress.getByName(out)), out);
    Engine e = new Engine();
    for (String inside : new String[] {"127.0.0.1", "10.1.1.1", "192.168.1.1", "169.254.1.1", "100.100.1.1", "0.0.0.0", "::1", "fd00::1", "fe80::1"}) ok(!e.isPublic(InetAddress.getByName(inside)), inside);
    ok(e.isPublic(InetAddress.getByName("93.184.216.34")), "a public address");
    fails("That picture is not on", "a picture inside the home network", () -> e.picture("https://127.0.0.1/x.png"));
    fails("Only pictures from secure", "a picture without encryption", () -> e.picture("http://example.com/x.png"));
    same(Engine.safeName("../../etc/passwd", ""), "passwd", "a path as a name");
    same(Engine.safeName("..\\evil\u202egpj.exe", ""), "evil gpj.exe", "a name that reorders itself");
    same(Engine.safeName("...", "text/calendar"), "invite.ics", "a name of dots");
    ok(Engine.safeName(String.join("", Collections.nCopies(400, "x")) + ".pdf", "").matches("x{116}\\.pdf"), "a long name keeps its ending");
  }

  static void account(TestEngine e, JSONObject c, String pw, File sent, boolean bridge) throws Exception {
    String who = c.getString("kind") + ": ";
    List<String> roles = new ArrayList<String>();
    for (Object o : e.folders(c, pw)) roles.add(((JSONObject) o).getString("path") + "=" + ((JSONObject) o).getString("role"));
    ok(roles.containsAll(Arrays.asList("INBOX=inbox", "Sent=sent", "Trash=trash", "Archive=archive", "Folders/Reef log=")), who + "folders " + roles);

    // ---------- lists ----------
    JSONObject first = e.list(c, pw, "INBOX", 0, ALL);
    int total = 63;
    same(first.getJSONArray("items").length(), 50, who + "first page");
    ok(first.getBoolean("more"), who + "there is more");
    same(first.getJSONArray("items").getJSONObject(0).getString("subject"), "not broken end", who + "newest first, and the reordering mark is gone");
    JSONObject second = e.list(c, pw, "INBOX", first.getInt("before"), ALL);
    same(second.getJSONArray("items").length(), total - 50, who + "second page");
    ok(!second.getBoolean("more"), who + "no third page");
    JSONObject danish = row(first, "Færgen");
    same(danish.getJSONArray("from").getJSONObject(0).getString("name"), "Søren Ærø", who + "names in other alphabets");
    same(e.list(c, pw, "INBOX", 0, new JSONObject().put("unread", true)).getJSONArray("items").length(), 5, who + "unread");
    same(e.list(c, pw, "INBOX", 0, new JSONObject().put("starred", true)).getJSONArray("items").length(), 1, who + "starred");
    same(e.list(c, pw, "INBOX", 0, new JSONObject().put("words", "maya@reef")).getJSONArray("items").length(), 1, who + "search a sender");
    same(e.list(c, pw, "INBOX", 0, new JSONObject().put("words", "Færgen")).getJSONArray("items").length(), 1, who + "search with other letters");
    JSONObject tide = e.list(c, pw, "INBOX", 0, new JSONObject().put("words", "tide table"));
    same(tide.getJSONArray("items").length() + " " + tide.getBoolean("more"), "50 true", who + "a long search has pages");
    same(e.list(c, pw, "INBOX", tide.getInt("before"), new JSONObject().put("words", "tide table")).getJSONArray("items").length(), 7, who + "the rest of a long search");
    same(e.list(c, pw, "INBOX", 0, new JSONObject().put("words", "x\" OR ALL\r\nA1 DELETE INBOX")).getJSONArray("items").length(), 0, who + "search words can't be commands");
    long v = first.getLong("validity");

    // ---------- reading ----------
    JSONObject dive = e.get(c, pw, "INBOX", v, row(first, "Saturday dive").getLong("uid"));
    ok(dive.getString("text").contains("north pier") && dive.getString("html").isEmpty(), who + "plain text");
    ok(!row(e.list(c, pw, "INBOX", 0, ALL), "Saturday dive").getBoolean("seen"), who + "reading alone does not mark as read");
    same(e.get(c, pw, "INBOX", v, danish.getLong("uid")).getJSONArray("cc").length(), 2, who + "copies");
    same(e.get(c, pw, "INBOX", v, row(first, "not broken").getLong("uid")).getString("text").trim(), "café", who + "an unknown character set");
    JSONObject market = e.get(c, pw, "INBOX", v, row(first, "Fresh this week").getLong("uid"));
    ok(market.getString("html").contains("Mussels") && market.getJSONObject("cid").getString("logo@market").startsWith("data:image/png;base64,"), who + "a web page with its own picture");
    same(market.getJSONArray("files").length(), 0, who + "a picture in the text is not an attachment");
    JSONObject invite = e.get(c, pw, "INBOX", v, row(first, "Invitation").getLong("uid"));
    JSONObject ics = invite.getJSONArray("files").getJSONObject(0);
    ok(ics.getBoolean("invite") && ics.getString("name").equals("invite.ics"), who + "an invitation " + ics);
    File box = Files.createTempDirectory("mail").toFile();
    ok(new String(Files.readAllBytes(e.attachment(c, pw, "INBOX", v, invite.getLong("uid"), ics.getString("at"), box).toPath()), "UTF-8").contains("SUMMARY:Reef survey planning"), who + "the invitation's file");
    JSONObject proof = e.get(c, pw, "INBOX", v, row(first, "sticker proof").getLong("uid"));
    JSONObject pdf = proof.getJSONArray("files").getJSONObject(0), exe = proof.getJSONArray("files").getJSONObject(1);
    same(pdf.getString("name") + " " + exe.getString("name"), "Sticker proof ✓.pdf viewer.exe", who + "attachment names");
    File saved = e.attachment(c, pw, "INBOX", v, proof.getLong("uid"), pdf.getString("at"), box);
    same(saved.length() + " " + Math.abs(pdf.getInt("size") - saved.length()) / 1000, "60022 0", who + "an attachment, and its size within 1 kB");
    ok(saved.getCanonicalPath().startsWith(box.getCanonicalPath()), who + "attachments stay in their folder");
    fails("STALE:", who + "a folder that was made again", () -> e.get(c, pw, "INBOX", v + 1, dive.getLong("uid")));
    fails("STALE:", who + "a message that is gone", () -> e.get(c, pw, "INBOX", v, 99999));

    // ---------- changing ----------
    JSONArray one = new JSONArray().put(dive.getLong("uid"));
    fails("CHANGEOFF:", who + "changes while read-only", () -> e.change(c, pw, "INBOX", v, one, "read"));
    JSONObject may = set(c, "change", true, "send", true);
    e.change(may, pw, "INBOX", v, one, "read");
    ok(row(e.list(c, pw, "INBOX", 0, ALL), "Saturday dive").getBoolean("seen"), who + "mark as read");
    e.change(may, pw, "INBOX", v, one, "star");
    ok(row(e.list(c, pw, "INBOX", 0, ALL), "Saturday dive").getBoolean("starred"), who + "star");
    e.change(may, pw, "INBOX", v, new JSONArray().put(danish.getLong("uid")), "trash");
    JSONObject trash = e.list(c, pw, "Trash", 0, ALL);
    same(trash.getJSONArray("items").length() + " " + e.list(c, pw, "INBOX", 0, ALL).getJSONArray("items").getJSONObject(0).getString("subject"), "1 not broken end", who + "to the bin, and nothing else moved");
    fails("It is already there", who + "nothing is deleted for good", () -> e.change(may, pw, "Trash", trash.getLong("validity"), new JSONArray().put(row(trash, "Færgen").getLong("uid")), "trash"));
    e.change(may, pw, "Trash", trash.getLong("validity"), new JSONArray().put(row(trash, "Færgen").getLong("uid")), "inbox");
    same(e.list(c, pw, "INBOX", 0, ALL).getJSONArray("items").getJSONObject(0).getString("subject"), "Færgen er forsinket ⛴", who + "and back again");

    // ---------- sending ----------
    JSONObject d = new JSONObject().put("to", new JSONArray().put("ada@tidepool.example")).put("cc", new JSONArray().put("maya@reef.example")).put("bcc", new JSONArray().put("quiet@reef.example"))
        .put("subject", "Re: Dykker\r\nBcc: evil@example.com").put("body", "Vi ses på lørdag 🐟\n.\nSøren").put("inReplyTo", dive.getString("messageId")).put("references", "<1@x> <2@x>").put("confirmed", true);
    List<File> none = new ArrayList<File>(), files = new ArrayList<File>(none);
    files.add(saved);
    fails("SENDOFF:", who + "sending while it is off", () -> e.send(c, pw, d, none));
    fails("Sending needs your approval", who + "sending without approval", () -> e.send(may, pw, set(d, "confirmed", false), none));
    fails("Add at least one", who + "sending to nobody", () -> e.send(may, pw, new JSONObject().put("confirmed", true), none));
    fails("“ada”", who + "half an address", () -> e.send(may, pw, set(d, "to", new JSONArray().put("ada")), none));
    same(sent.list().length, 0, who + "nothing went out so far");
    e.tryOut(may, pw);
    JSONObject done = e.send(may, pw, d, files);
    same(done.getBoolean("sent") + done.getString("note"), "true", who + "sent");
    JSONObject got = new JSONObject(new String(Files.readAllBytes(new File(sent, "1.json").toPath()), "UTF-8"));
    same(got.getJSONArray("to"), "[\"ada@tidepool.example\",\"maya@reef.example\",\"quiet@reef.example\"]", who + "everyone gets it");
    same(got.getString("helo"), "[127.0.0.1]", who + "the phone's name stays private");
    String raw = got.getString("raw");
    ok(!raw.contains("quiet@") && !raw.contains("\nBcc:"), who + "hidden copies stay hidden, and a subject can't add a line");
    ok(raw.contains("In-Reply-To: " + dive.getString("messageId")) && raw.contains("@example.com>") && raw.contains("From: Remora <remora@example.com>") == bridge, who + "reply lines");
    javax.mail.internet.MimeMultipart parts = (javax.mail.internet.MimeMultipart) new javax.mail.internet.MimeMessage(null, new java.io.ByteArrayInputStream(raw.getBytes("ISO-8859-1"))).getContent();
    same(parts.getBodyPart(0).getContent(), d.getString("body").replace("\n", "\r\n"), who + "the words arrive as written");
    same(parts.getBodyPart(1).getFileName(), "Sticker proof ✓.pdf", who + "the attachment's name");
    ok(Arrays.equals(parts.getBodyPart(1).getInputStream().readAllBytes(), Files.readAllBytes(saved.toPath())), who + "the attachment is whole");
    fails("Not sent.", who + "one refused address stops the whole message", () -> e.send(may, pw, set(d, "to", new JSONArray().put("refused@x.example")), none));
    same(sent.list().length, 1, who + "so nobody got that one");
    fails("UNSURE:", who + "a line that drops while sending", () -> e.send(may, pw, set(d, "to", new JSONArray().put("drop@x.example")), none));
    same(sent.list().length, 2, who + "and it is not sent twice");
    JSONObject copies = e.list(c, pw, "Sent", 0, ALL);
    same(copies.getJSONArray("items").length(), bridge ? 0 : 1, who + "a copy in Sent, unless Bridge does that");
    if (!bridge) ok(e.get(c, pw, "Sent", copies.getLong("validity"), copies.getJSONArray("items").getJSONObject(0).getLong("uid")).getString("text").contains("Vi ses på lørdag 🐟"), who + "the copy reads back");

    // ---------- new mail ----------
    JSONObject look = e.fresh(c, pw, 0, 0);
    same(look.getJSONArray("items").length(), 0, who + "a first look tells nothing");
    same(e.fresh(c, pw, look.getLong("validity"), look.getLong("last")).getJSONArray("items").length(), 0, who + "nothing new");
    JSONObject news = e.fresh(c, pw, look.getLong("validity"), look.getLong("last") - 1);
    same(news.getJSONArray("items").length() + " " + (news.getLong("last") == look.getLong("last")), "1 true", who + "one new message");
    e.change(may, pw, "INBOX", v, one, "archive");
    same(e.list(c, pw, "Archive", 0, ALL).getJSONArray("items").length(), 1, who + "archive");
  }
}
