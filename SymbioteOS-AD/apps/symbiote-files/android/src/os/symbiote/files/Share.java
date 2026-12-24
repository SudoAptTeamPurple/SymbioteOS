package os.symbiote.files;

import android.content.ContentProvider;
import android.content.ContentValues;
import android.database.Cursor;
import android.database.MatrixCursor;
import android.net.Uri;
import android.os.ParcelFileDescriptor;
import android.provider.OpenableColumns;
import android.webkit.MimeTypeMap;
import java.io.File;
import java.io.FileNotFoundException;
import java.io.IOException;
import org.json.JSONException;

/** Lends a file to another app. Android lets that app reach only the exact file it was given. */
public class Share extends ContentProvider {
  static Uri link(String path) { return new Uri.Builder().scheme("content").authority("os.symbiote.files.share").path(path).build(); }
  static String type(String path) {
    String type = MimeTypeMap.getSingleton().getMimeTypeFromExtension(Engine.extension(Engine.leaf(path)));
    return type == null ? "application/octet-stream" : type;
  }
  private File file(Uri uri) throws FileNotFoundException {
    try {
      File f = new File(Engine.real(Phone.engine(getContext()).viewable(String.valueOf(uri.getPath()))));
      if (f.isFile()) return f;
    } catch (IOException | JSONException e) { /* not one of ours */ }
    throw new FileNotFoundException("No such file");
  }
  @Override public boolean onCreate() { return true; }
  @Override public String getType(Uri uri) { return type(String.valueOf(uri.getPath())); }
  @Override public ParcelFileDescriptor openFile(Uri uri, String mode) throws FileNotFoundException { return ParcelFileDescriptor.open(file(uri), ParcelFileDescriptor.parseMode(mode)); }
  @Override public Cursor query(Uri uri, String[] wanted, String where, String[] args, String order) {
    String[] columns = wanted == null ? new String[] {OpenableColumns.DISPLAY_NAME, OpenableColumns.SIZE} : wanted;
    MatrixCursor out = new MatrixCursor(columns, 1);
    try {
      File f = file(uri);
      Object[] row = new Object[columns.length];
      for (int i = 0; i < columns.length; i++) row[i] = columns[i].equals(OpenableColumns.DISPLAY_NAME) ? Engine.leaf(String.valueOf(uri.getPath())) : columns[i].equals(OpenableColumns.SIZE) ? (Object) f.length() : null;
      out.addRow(row);
    } catch (FileNotFoundException e) { /* an empty answer */ }
    return out;
  }
  @Override public Uri insert(Uri uri, ContentValues v) { throw new UnsupportedOperationException(); }
  @Override public int delete(Uri uri, String where, String[] args) { throw new UnsupportedOperationException(); }
  @Override public int update(Uri uri, ContentValues v, String where, String[] args) { throw new UnsupportedOperationException(); }
}
