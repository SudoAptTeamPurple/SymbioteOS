package os.symbiote.mail;

import java.security.GeneralSecurityException;
import java.security.MessageDigest;
import java.security.cert.CertificateException;
import java.security.cert.X509Certificate;
import javax.net.ssl.SSLContext;
import javax.net.ssl.SSLSocketFactory;
import javax.net.ssl.TrustManager;
import javax.net.ssl.X509TrustManager;

/** Trusts exactly one certificate. Bridge makes its own, so no authority can vouch for it; the person does, once. */
class Pin implements X509TrustManager {
  private final String wanted;
  String seen;
  boolean wrong;
  Pin(String wanted) { this.wanted = wanted; }

  SSLSocketFactory factory() {
    try {
      SSLContext ctx = SSLContext.getInstance("TLS");
      ctx.init(null, new TrustManager[] {this}, null);
      return ctx.getSocketFactory();
    } catch (GeneralSecurityException e) { throw new IllegalStateException(e); }
  }
  @Override public void checkServerTrusted(X509Certificate[] chain, String type) throws CertificateException {
    try {
      StringBuilder hex = new StringBuilder();
      for (byte b : MessageDigest.getInstance("SHA-256").digest(chain[0].getEncoded())) hex.append(String.format("%02x", b & 255));
      seen = hex.toString();
    } catch (GeneralSecurityException e) { throw new CertificateException(e); }
    // An empty pin trusts nothing, so a first look always ends here, before any sign-in.
    if (wanted.length() != 64 || !wanted.equals(seen)) { wrong = true; throw new CertificateException("Not the approved certificate"); }
  }
  @Override public void checkClientTrusted(X509Certificate[] chain, String type) throws CertificateException { throw new CertificateException("Not a server"); }
  @Override public X509Certificate[] getAcceptedIssuers() { return new X509Certificate[0]; }
}
