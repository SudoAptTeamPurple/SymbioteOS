package os.symbiote.mail;

import android.content.ContentProvider;
import android.content.ContentValues;
import android.content.Context;
import android.database.Cursor;
import android.database.MatrixCursor;
import android.net.Uri;
import android.os.ParcelFileDescriptor;
import android.provider.OpenableColumns;
import android.webkit.MimeTypeMap;
import java.io.File;
import java.io.FileNotFoundException;
import java.io.IOException;
import java.util.List;
import java.util.Locale;

/** Lends a saved attachment to another app, to read only. Android lets that app reach just the file it was given. */
public class Lend extends ContentProvider {
  static final String HERE = "os.symbiote.mail.lend";
  static File box(Context c) { return new File(c.getCacheDir(), "in"); }
  /** The file is in a folder of its own, so its name can stay as it was. */
  static Uri link(File f) { return new Uri.Builder().scheme("content").authority(HERE).appendPath(f.getParentFile().getName()).appendPath(f.getName()).build(); }
  static String type(String name) {
    String n = name.toLowerCase(Locale.ROOT);
    if (n.endsWith(".ics")) return "text/calendar";
    String type = MimeTypeMap.getSingleton().getMimeTypeFromExtension(n.substring(n.lastIndexOf('.') + 1));
    return type == null ? "application/octet-stream" : type;
  }
  private File file(Uri uri) throws FileNotFoundException {
    List<String> p = uri.getPathSegments();
    try {
      File box = box(getContext()).getCanonicalFile();
      if (p.size() == 2) {
        File f = new File(new File(box, p.get(0)), p.get(1)).getCanonicalFile();
        if (f.isFile() && box.equals(f.getParentFile().getParentFile())) return f;
      }
    } catch (IOException e) { /* not one of ours */ }
    throw new FileNotFoundException("No such file");
  }
  @Override public boolean onCreate() { return true; }
  @Override public String getType(Uri uri) { return type(String.valueOf(uri.getLastPathSegment())); }
  @Override public ParcelFileDescriptor openFile(Uri uri, String mode) throws FileNotFoundException {
    if (!mode.equals("r")) throw new FileNotFoundException("Only for reading");
    return ParcelFileDescriptor.open(file(uri), ParcelFileDescriptor.MODE_READ_ONLY);
  }
  @Override public Cursor query(Uri uri, String[] wanted, String where, String[] args, String order) {
    String[] columns = wanted == null ? new String[] {OpenableColumns.DISPLAY_NAME, OpenableColumns.SIZE} : wanted;
    MatrixCursor out = new MatrixCursor(columns, 1);
    try {
      File f = file(uri);
      Object[] row = new Object[columns.length];
      for (int i = 0; i < columns.length; i++) row[i] = columns[i].equals(OpenableColumns.DISPLAY_NAME) ? f.getName() : columns[i].equals(OpenableColumns.SIZE) ? (Object) f.length() : null;
      out.addRow(row);
    } catch (FileNotFoundException e) { /* an empty answer */ }
    return out;
  }
  @Override public Uri insert(Uri uri, ContentValues v) { throw new UnsupportedOperationException(); }
  @Override public int delete(Uri uri, String where, String[] args) { throw new UnsupportedOperationException(); }
  @Override public int update(Uri uri, ContentValues v, String where, String[] args) { throw new UnsupportedOperationException(); }
}
