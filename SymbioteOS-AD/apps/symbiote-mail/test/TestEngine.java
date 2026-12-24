package os.symbiote.mail;

import java.io.FileInputStream;
import java.io.InputStream;
import java.net.InetAddress;
import java.security.KeyStore;
import java.security.cert.CertificateFactory;
import javax.net.ssl.SSLContext;
import javax.net.ssl.SSLSocketFactory;
import javax.net.ssl.TrustManagerFactory;
import org.json.JSONObject;

/** The real engine, except that this computer counts as the tailnet and the test authority is trusted. */
class TestEngine extends Engine {
  private final SSLSocketFactory trust;
  TestEngine(String ca) throws Exception {
    KeyStore keys = KeyStore.getInstance(KeyStore.getDefaultType());
    keys.load(null, null);
    try (InputStream in = new FileInputStream(ca)) { keys.setCertificateEntry("ca", CertificateFactory.getInstance("X.509").generateCertificate(in)); }
    TrustManagerFactory t = TrustManagerFactory.getInstance(TrustManagerFactory.getDefaultAlgorithm());
    t.init(keys);
    SSLContext ctx = SSLContext.getInstance("TLS");
    ctx.init(null, t.getTrustManagers(), null);
    trust = ctx.getSocketFactory();
  }
  @Override protected boolean bridgeMayBeAt(InetAddress a) { return a.isLoopbackAddress() || super.bridgeMayBeAt(a); }
  @Override protected SSLSocketFactory usualTrust() { return trust; }

  static JSONObject bridge(JSONObject ports) { return new JSONObject().put("kind", "bridge").put("user", "remora@example.com").put("name", "Remora").put("host", "localhost").put("imapPort", ports.getInt("bridgeImap")).put("smtpPort", ports.getInt("bridgeSmtp")); }
  static JSONObject mail(JSONObject ports) { return new JSONObject().put("kind", "mail").put("user", "remora@example.com").put("host", "localhost").put("smtpHost", "localhost").put("imapPort", ports.getInt("mailImap")).put("smtpPort", ports.getInt("mailSmtp")); }
}
