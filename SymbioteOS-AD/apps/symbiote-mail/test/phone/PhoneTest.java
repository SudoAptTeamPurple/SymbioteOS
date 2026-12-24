package os.symbiote.mail;

import static org.junit.Assert.*;

import android.app.AlarmManager;
import android.app.Notification;
import android.app.NotificationManager;
import android.content.Intent;
import android.net.Uri;
import android.os.ParcelFileDescriptor;
import java.io.File;
import java.io.FileNotFoundException;
import java.nio.file.Files;
import java.security.*;
import java.security.spec.AlgorithmParameterSpec;
import java.time.LocalDateTime;
import java.util.*;
import javax.crypto.*;
import org.json.*;
import org.junit.*;
import org.junit.runner.RunWith;
import org.robolectric.*;
import org.robolectric.android.controller.ActivityController;
import org.robolectric.annotation.Config;
import org.robolectric.shadows.ShadowAlarmManager;

/** The parts that need Android: storage, reminders, lending files and what arrives from other apps. */
@RunWith(RobolectricTestRunner.class)
@Config(sdk = 34)
public class PhoneTest {
  /** Stands in for the phone's Keystore, which Robolectric does not have. */
  public static class Vault extends KeyStoreSpi {
    static final Map<String, Key> keys = new HashMap<>();
    @Override public Key engineGetKey(String a, char[] p) { return keys.get(a); }
    @Override public void engineLoad(java.io.InputStream in, char[] p) {}
    @Override public java.security.cert.Certificate[] engineGetCertificateChain(String a) { return null; }
    @Override public java.security.cert.Certificate engineGetCertificate(String a) { return null; }
    @Override public Date engineGetCreationDate(String a) { return null; }
    @Override public void engineSetKeyEntry(String a, Key k, char[] p, java.security.cert.Certificate[] c) {}
    @Override public void engineSetKeyEntry(String a, byte[] k, java.security.cert.Certificate[] c) {}
    @Override public void engineSetCertificateEntry(String a, java.security.cert.Certificate c) {}
    @Override public void engineDeleteEntry(String a) {}
    @Override public Enumeration<String> engineAliases() { return Collections.enumeration(keys.keySet()); }
    @Override public boolean engineContainsAlias(String a) { return keys.containsKey(a); }
    @Override public int engineSize() { return keys.size(); }
    @Override public boolean engineIsKeyEntry(String a) { return true; }
    @Override public boolean engineIsCertificateEntry(String a) { return false; }
    @Override public String engineGetCertificateAlias(java.security.cert.Certificate c) { return null; }
    @Override public void engineStore(java.io.OutputStream o, char[] p) {}
  }
  public static class Maker extends KeyGeneratorSpi {
    @Override protected void engineInit(SecureRandom r) {}
    @Override protected void engineInit(int n, SecureRandom r) {}
    @Override protected void engineInit(AlgorithmParameterSpec s, SecureRandom r) {}
    @Override protected SecretKey engineGenerateKey() { byte[] b = new byte[32]; new SecureRandom().nextBytes(b); SecretKey k = new javax.crypto.spec.SecretKeySpec(b, "AES"); Vault.keys.put("symbiote-mail", k); return k; }
  }
  MainActivity app;
  @Before public void open() {
    if (Security.getProvider("AndroidKeyStore") == null) Security.addProvider(new Provider("AndroidKeyStore", "1", "test") {{ put("KeyStore.AndroidKeyStore", Vault.class.getName()); put("KeyGenerator.AES", Maker.class.getName()); }});
    app = Robolectric.buildActivity(MainActivity.class).create().get();
  }
  static JSONArray args(Object... a) throws JSONException { JSONArray out = new JSONArray(); for (Object x : a) out.put(x); return out; }
  JSONObject bell(int minutes) throws JSONException { return new JSONObject().put("key", "a").put("title", "Dive").put("place", "Pier").put("d", "2026-12-24").put("tm", "10:00").put("wall", LocalDateTime.now().plusMinutes(minutes).withNano(0).withSecond(0).toString().substring(0, 16)).put("bell", 0); }

  @Test public void onlyThePackedPageLoads() {
    for (String ok : new String[] {"index.html", "app.js", "plan.js", "calendar.js", "purify.js", "app.css", "fonts/inter.woff2"}) assertEquals(ok, 200, app.page(MainActivity.PAGE + ok).getStatusCode() == 0 ? 200 : app.page(MainActivity.PAGE + ok).getStatusCode());
    for (String no : new String[] {"https://track.example/a.js", MainActivity.PAGE + "../accounts", MainActivity.PAGE + "nothing.js", "file:///data/data/x"}) assertEquals(no, 404, app.page(no).getStatusCode());
  }
  @Test public void accountsAreLockedAndPasswordsStayInside() throws Exception {
    JSONObject conf = Engine.clean(new JSONObject().put("kind", "mail").put("user", "remora@example.com").put("host", "imap.example.com").put("smtpHost", "smtp.example.com"));
    Keep.put(app, conf, "secret-word");
    assertFalse(new String(Files.readAllBytes(new File(app.getNoBackupFilesDir(), "accounts").toPath()), "ISO-8859-1").contains("secret-word"));
    java.lang.reflect.Field f = Keep.class.getDeclaredField("state"); f.setAccessible(true); f.set(null, null); // as after a restart
    assertEquals("secret-word", Keep.account(app, conf.getString("id")).getString("password"));
    assertFalse(app.answer("info", args()).toString().contains("secret-word"));
    JSONObject moved = new JSONObject(conf.toString()).put("host", "imap.evil.example");
    try { app.answer("save", args(moved, "")); fail(); } catch (Engine.Fail e) { assertTrue(e.getMessage(), e.getMessage().contains("type the password again")); }
    Keep.remove(app, conf.getString("id"));
    assertEquals(0, Keep.shown(app).length());
  }
  @Test public void remindersRingOnce() throws Exception {
    NotificationManager bar = app.getSystemService(NotificationManager.class);
    app.answer("keepDiary", args(new JSONArray("[{\"id\":\"a\"}]"), new JSONArray().put(bell(5)).put(bell(60).put("key", "b"))));
    assertEquals("a", ((JSONArray) app.answer("diary", args())).getJSONObject(0).getString("id"));
    ShadowAlarmManager clock = Shadows.shadowOf(app.getSystemService(AlarmManager.class));
    assertEquals(1, clock.getScheduledAlarms().size());
    long first = clock.getScheduledAlarms().get(0).getTriggerAtMs();
    assertTrue(first > System.currentTimeMillis() && first <= System.currentTimeMillis() + 5 * 60000);
    assertEquals(0, Shadows.shadowOf(bar).size());
    // As if the phone was off when it was due: it rings on the next start.
    File f = new File(app.getFilesDir(), "bells.json");
    Files.write(f.toPath(), new JSONObject().put("last", System.currentTimeMillis() - 3600000).put("bells", new JSONArray().put(bell(-10)).put(bell(60).put("key", "b"))).toString().getBytes("UTF-8"));
    Diary.ring(app);
    Diary.ring(app);
    assertEquals(1, Shadows.shadowOf(bar).size());
    Notification n = Shadows.shadowOf(bar).getAllNotifications().get(0);
    assertEquals("Dive", n.extras.getString(Notification.EXTRA_TITLE));
    assertTrue(n.extras.getString(Notification.EXTRA_TEXT).contains("Pier"));
    assertEquals("Calendar reminder", n.publicVersion.extras.getString(Notification.EXTRA_TITLE));
    assertTrue(clock.getScheduledAlarms().get(0).getTriggerAtMs() > first);
    app.answer("keepDiary", args(new JSONArray(), new JSONArray()));
    assertEquals(0, clock.getScheduledAlarms().size());
  }
  @Test public void filesAreLentOnlyFromTheirBox() throws Exception {
    app.answer("shareText", args("symbioteos-calendar.ics", "BEGIN:VCALENDAR", "share"));
    Intent chooser = Shadows.shadowOf(app).getNextStartedActivity();
    Intent send = chooser.getParcelableExtra(Intent.EXTRA_INTENT);
    assertEquals("text/calendar", send.getType());
    Uri link = send.getParcelableExtra(Intent.EXTRA_STREAM);
    Lend lend = Robolectric.buildContentProvider(Lend.class).create("os.symbiote.mail.lend").get();
    ParcelFileDescriptor p = lend.openFile(link, "r"); assertEquals(15, p.getStatSize()); p.close();
    for (String bad : new String[] {"content://os.symbiote.mail.lend/..%2F..%2Ffiles/calendar.json", "content://os.symbiote.mail.lend/a/..%2F..%2F..%2Ffiles%2Fcalendar.json"}) try { lend.openFile(Uri.parse(bad), "r"); fail(bad); } catch (FileNotFoundException e) { /* right */ }
    try { lend.openFile(link, "rw"); fail(); } catch (FileNotFoundException e) { /* right */ }
  }
  @Test public void otherAppsOnlyFillThingsIn() throws Exception {
    MainActivity m = Robolectric.buildActivity(MainActivity.class, new Intent(Intent.ACTION_SENDTO, Uri.parse("mailto:a@b.example?subject=Hi"))).create().get();
    assertEquals("mailto:a@b.example?subject=Hi", ((JSONObject) m.answer("info", args())).getJSONObject("start").getString("mailto"));
    m = Robolectric.buildActivity(MainActivity.class, new Intent(app, MainActivity.class).putExtra("day", "2026-12-24")).create().get();
    assertEquals("2026-12-24", ((JSONObject) m.answer("info", args())).getJSONObject("start").getString("day"));
    Uri ics = Uri.parse("content://files.example/plan.ics");
    Shadows.shadowOf(app.getContentResolver()).registerInputStream(ics, new java.io.ByteArrayInputStream("BEGIN:VCALENDAR".getBytes()));
    m = Robolectric.buildActivity(MainActivity.class, new Intent(Intent.ACTION_VIEW).setDataAndType(ics, "text/calendar")).create().get();
    JSONObject start = null;
    for (int i = 0; i < 40 && start == null; i++) { Thread.sleep(50); start = ((JSONObject) m.answer("info", args())).optJSONObject("start"); }
    assertEquals("BEGIN:VCALENDAR", start.getString("ics"));
    try { app.answer("link", args("intent://x")); fail(); } catch (Engine.Fail e) { /* right */ }
    app.answer("link", args("https://example.com/"));
    assertEquals("https://example.com/", Shadows.shadowOf(app).getNextStartedActivity().getDataString());
  }
}
