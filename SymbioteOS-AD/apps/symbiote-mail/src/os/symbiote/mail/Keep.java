package os.symbiote.mail;

import android.content.Context;
import android.security.keystore.KeyGenParameterSpec;
import android.security.keystore.KeyProperties;
import java.io.File;
import java.io.FileOutputStream;
import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.security.GeneralSecurityException;
import java.security.KeyStore;
import javax.crypto.Cipher;
import javax.crypto.KeyGenerator;
import javax.crypto.SecretKey;
import javax.crypto.spec.GCMParameterSpec;
import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

/** Accounts, passwords, the unsent draft and the new-mail marks, in one file locked with a key that never leaves the phone's Keystore. */
class Keep {
  private static final String KEY = "symbiote-mail";
  private static JSONObject state;

  static synchronized JSONObject state(Context c) throws IOException, JSONException {
    if (state != null) return state;
    File f = file(c);
    if (!f.exists()) return state = new JSONObject().put("accounts", new JSONArray());
    byte[] all = Files.readAllBytes(f.toPath());
    try {
      Cipher open = Cipher.getInstance("AES/GCM/NoPadding");
      open.init(Cipher.DECRYPT_MODE, key(), new GCMParameterSpec(128, all, 0, 12));
      return state = new JSONObject(new String(open.doFinal(all, 12, all.length - 12), StandardCharsets.UTF_8));
    } catch (GeneralSecurityException | JSONException e) { throw new Engine.Fail("The saved accounts can't be unlocked on this phone. Clear the app's storage in Android's settings, then add the accounts again."); }
  }
  static synchronized void save(Context c) throws IOException {
    File f = file(c), next = new File(f.getPath() + ".new");
    try {
      Cipher lock = Cipher.getInstance("AES/GCM/NoPadding");
      lock.init(Cipher.ENCRYPT_MODE, key());
      byte[] body = lock.doFinal(state.toString().getBytes(StandardCharsets.UTF_8));
      FileOutputStream out = new FileOutputStream(next);
      try { out.write(lock.getIV()); out.write(body); out.getFD().sync(); } finally { out.close(); }
    } catch (GeneralSecurityException e) { throw new Engine.Fail("The phone's Keystore refused to lock the settings, so they were not saved."); }
    if (!next.renameTo(f)) throw new Engine.Fail("The settings could not be saved.");
  }
  private static File file(Context c) { return new File(c.getNoBackupFilesDir(), "accounts"); }
  private static SecretKey key() throws GeneralSecurityException, IOException {
    KeyStore keys = KeyStore.getInstance("AndroidKeyStore");
    keys.load(null);
    SecretKey k = (SecretKey) keys.getKey(KEY, null);
    if (k != null) return k;
    KeyGenerator make = KeyGenerator.getInstance(KeyProperties.KEY_ALGORITHM_AES, "AndroidKeyStore");
    make.init(new KeyGenParameterSpec.Builder(KEY, KeyProperties.PURPOSE_ENCRYPT | KeyProperties.PURPOSE_DECRYPT).setBlockModes(KeyProperties.BLOCK_MODE_GCM).setEncryptionPaddings(KeyProperties.ENCRYPTION_PADDING_NONE).setKeySize(256).build());
    return make.generateKey();
  }

  // ---------- accounts: {conf, password, seen} ----------
  static synchronized JSONObject account(Context c, String id) throws IOException, JSONException {
    JSONArray all = state(c).getJSONArray("accounts");
    for (int i = 0; i < all.length(); i++) if (all.getJSONObject(i).getJSONObject("conf").getString("id").equals(id)) return all.getJSONObject(i);
    return null;
  }
  static synchronized void put(Context c, JSONObject conf, String password) throws IOException, JSONException {
    JSONObject a = account(c, conf.getString("id"));
    if (a == null) state(c).getJSONArray("accounts").put(a = new JSONObject());
    a.put("conf", conf).put("password", password);
    save(c);
  }
  static synchronized void remove(Context c, String id) throws IOException, JSONException {
    JSONArray all = state(c).getJSONArray("accounts"), rest = new JSONArray();
    for (int i = 0; i < all.length(); i++) if (!all.getJSONObject(i).getJSONObject("conf").getString("id").equals(id)) rest.put(all.get(i));
    state(c).put("accounts", rest);
    save(c);
  }
  /** The accounts as the page may see them: without passwords. */
  static synchronized JSONArray shown(Context c) throws IOException, JSONException {
    JSONArray all = state(c).getJSONArray("accounts"), out = new JSONArray();
    for (int i = 0; i < all.length(); i++) out.put(new JSONObject(all.getJSONObject(i).getJSONObject("conf").toString()));
    return out;
  }
}
