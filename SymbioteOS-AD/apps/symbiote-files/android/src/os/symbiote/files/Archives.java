package os.symbiote.files;

import java.io.BufferedInputStream;
import java.io.BufferedOutputStream;
import java.io.Closeable;
import java.io.File;
import java.io.FileInputStream;
import java.io.FileOutputStream;
import java.io.FilterInputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.nio.ByteBuffer;
import java.nio.channels.SeekableByteChannel;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.Collections;
import java.util.Date;
import java.util.List;
import java.util.Locale;
import java.util.regex.Matcher;
import java.util.regex.Pattern;
import java.util.zip.GZIPInputStream;
import java.util.zip.GZIPOutputStream;
import me.zhanghai.android.libarchive.Archive;
import me.zhanghai.android.libarchive.ArchiveEntry;
import me.zhanghai.android.libarchive.ArchiveException;
import net.lingala.zip4j.ZipFile;
import net.lingala.zip4j.exception.ZipException;
import net.lingala.zip4j.io.outputstream.ZipOutputStream;
import net.lingala.zip4j.model.FileHeader;
import net.lingala.zip4j.model.ZipParameters;
import net.lingala.zip4j.model.enums.CompressionLevel;
import net.lingala.zip4j.model.enums.CompressionMethod;
import net.lingala.zip4j.model.enums.EncryptionMethod;
import org.apache.commons.compress.PasswordRequiredException;
import org.apache.commons.compress.archivers.sevenz.SevenZArchiveEntry;
import org.apache.commons.compress.archivers.sevenz.SevenZFile;
import org.apache.commons.compress.archivers.sevenz.SevenZMethod;
import org.apache.commons.compress.archivers.sevenz.SevenZMethodConfiguration;
import org.apache.commons.compress.archivers.sevenz.SevenZOutputFile;
import org.apache.commons.compress.archivers.tar.TarArchiveEntry;
import org.apache.commons.compress.archivers.tar.TarArchiveInputStream;
import org.apache.commons.compress.archivers.tar.TarArchiveOutputStream;
import org.apache.commons.compress.compressors.bzip2.BZip2CompressorInputStream;
import org.apache.commons.compress.utils.MultiReadOnlySeekableByteChannel;
import org.tukaani.xz.LZMA2Options;
import org.tukaani.xz.LZMAInputStream;
import org.tukaani.xz.XZInputStream;
import org.tukaani.xz.XZOutputStream;

/**
 * Reads and makes archives. It knows nothing of vaults or places: Engine decides what may go where.
 * The usual kinds are read by libraries in Java. Only kinds without one, such as RAR, go to libarchive's native code.
 */
final class Archives {
  private Archives() {}

  /** An archive never gets more memory than this for unpacking, whatever it asks for. In KiB. */
  private static final int MEMORY = 200000;
  private static final int MAX_PARTS = 64;

  static final class Locked extends IOException { final boolean wrong; Locked(boolean wrong) { super(wrong ? "The password is wrong, or the archive is damaged" : "This archive has a password"); this.wrong = wrong; } }
  /** Something is wrong with what is in the archive, and not with the phone's storage. */
  static final class Damaged extends IOException { Damaged(String why) { super(why); } }

  static final class Item {
    /** The path inside the archive. Null when it is not safe to use. */
    String name;
    boolean dir, link, locked;
    long size = -1, time;
    Item(String raw, boolean dir) { name = clean(raw); this.dir = dir; }
  }
  interface Source { InputStream open() throws IOException; }
  interface Visit {
    /** Source is null when only looking. False ends the walk. */
    boolean at(Item item, Source data) throws IOException;
    /** How much of the archive file itself has been read, for kinds that are read from front to back. */
    void read(long bytes);
  }

  // ---------- names ----------
  /** Null for a name that points outside, "" for the top folder itself. Nothing is repaired: a name that tries is left out. */
  static String clean(String raw) {
    if (raw == null || raw.indexOf('\0') >= 0) return null;
    String n = raw.indexOf('/') < 0 ? raw.replace('\\', '/') : raw; // some Windows programs write \
    if (n.startsWith("/") || n.matches("(?s)[A-Za-z]:.*")) return null;
    StringBuilder out = new StringBuilder();
    int parts = 0;
    for (String p : n.split("/")) {
      if (p.isEmpty() || p.equals(".")) continue;
      if (p.equals("..") || ++parts > MAX_PARTS) return null;
      if (out.length() > 0) out.append('/');
      out.append(p);
    }
    return out.toString();
  }

  private static final Pattern PART = Pattern.compile("(?i)(.*\\.(zip|7z))\\.\\d{3}"), RAR_PART = Pattern.compile("(?i)(.*\\.part)(\\d+)(\\.rar)"), RAR_OLD = Pattern.compile("(?i)(.*)\\.r\\d\\d"), ZIP_OLD = Pattern.compile("(?i)(.*)\\.z\\d\\d");
  /** What reads this name: zip, 7z, tar, one (a single packed file), other (libarchive), or "" for no archive. */
  static String type(String name) {
    String n = name.toLowerCase(Locale.ROOT);
    Matcher m = PART.matcher(n);
    if (m.matches()) return m.group(2);
    if (RAR_OLD.matcher(n).matches()) return "other";
    if (n.matches(".+\\.(zip|cbz|jar|apk|z\\d\\d)")) return "zip";
    if (n.matches(".+\\.(7z|cb7)")) return "7z";
    if (n.matches(".+\\.(tar|tgz|tbz|tbz2|txz|tlz|tar\\.(gz|bz2|xz|lzma))")) return "tar";
    if (n.matches(".+\\.(gz|bz2|xz|lzma)")) return "one";
    if (n.matches(".+\\.(rar|cbr|zst|tzst|lz4|lz|iso|cab|lha|lzh|cpio|xar)")) return "other";
    return "";
  }
  /** The name without what makes it an archive, for the folder it is extracted to. */
  static String stem(String name) {
    String s = name.replaceFirst("(?i)(\\.tar)?\\.(gz|bz2|xz|lzma|zst|lz4|lz)$", "").replaceFirst("(?i)\\.(zip|7z)\\.\\d{3}$", "").replaceFirst("(?i)(\\.part\\d+)?\\.rar$", "").replaceFirst("(?i)\\.(zip|cbz|jar|apk|z\\d\\d|r\\d\\d|7z|cb7|tar|tgz|tbz2?|txz|tlz|tzst|cbr|iso|cab|lha|lzh|cpio|xar)$", "");
    return s.isEmpty() ? name + " files" : s;
  }
  /** An archive in several files is read from its first one, whichever was tapped. */
  static String first(String at) {
    String dir = Engine.parent(at), name = Engine.leaf(at);
    Matcher m = PART.matcher(name), r = RAR_PART.matcher(name), old = RAR_OLD.matcher(name), z = ZIP_OLD.matcher(name);
    if (m.matches()) return Engine.join(dir, m.group(1) + ".001");
    if (r.matches()) return Engine.join(dir, r.group(1) + String.format(Locale.ROOT, "%0" + r.group(2).length() + "d", 1) + r.group(3));
    if (old.matches()) return Engine.join(dir, old.group(1) + ".rar");
    if (z.matches()) return Engine.join(dir, z.group(1) + ".zip");
    return at;
  }
  private static List<String> parts(String at) {
    List<String> out = new ArrayList<String>();
    Matcher m = PART.matcher(at), r = RAR_PART.matcher(at);
    if (m.matches()) for (int i = 1; new File(m.group(1) + String.format(Locale.ROOT, ".%03d", i)).isFile(); i++) out.add(m.group(1) + String.format(Locale.ROOT, ".%03d", i));
    else if (r.matches()) for (int i = 1; new File(r.group(1) + String.format(Locale.ROOT, "%0" + r.group(2).length() + "d", i) + r.group(3)).isFile(); i++) out.add(r.group(1) + String.format(Locale.ROOT, "%0" + r.group(2).length() + "d", i) + r.group(3));
    else {
      out.add(at);
      if (at.toLowerCase(Locale.ROOT).endsWith(".rar")) for (int i = 0; i < 100 && new File(at.substring(0, at.length() - 2) + String.format(Locale.ROOT, "%02d", i)).isFile(); i++) out.add(at.substring(0, at.length() - 2) + String.format(Locale.ROOT, "%02d", i));
    }
    if (out.isEmpty()) out.add(at);
    return out;
  }
  static long size(String at) { long n = 0; for (String p : parts(at)) n += new File(p).length(); return n; }
  static boolean isSplit(String at) { return parts(at).size() > 1 || PART.matcher(at).matches() || new File(at.replaceFirst("(?i)\\.zip$", ".z01")).isFile() && at.toLowerCase(Locale.ROOT).endsWith(".zip"); }
  /** The sizes of all files are known without unpacking. */
  static boolean quick(String at) { String t = type(Engine.leaf(at)); return t.equals("zip") || t.equals("7z") || (t.equals("other") && !at.toLowerCase(Locale.ROOT).matches(".*\\.(zst|tzst|lz4|lz|cpio)")); }

  // ---------- reading ----------
  static void walk(String at, char[] password, boolean look, Visit visit) throws IOException {
    String type = type(Engine.leaf(at));
    try {
      if (type.equals("zip")) zip(at, password, look, visit);
      else if (type.equals("7z")) seven(at, password, look, visit);
      else if (type.equals("tar") || type.equals("one")) stream(at, type, look, visit);
      else if (type.equals("other")) other(at, look, visit);
      else throw new IOException("This kind of archive can't be opened here");
    } catch (RuntimeException e) { // the libraries say it this way when a file makes no sense
      throw new Damaged("This archive is damaged");
    } catch (OutOfMemoryError e) { throw new IOException("This archive needs more memory than Android gives an app"); }
  }

  /** Turns every fault of the archive into Damaged or Locked, so a full drive is never mistaken for one. */
  private static class Safe extends FilterInputStream {
    private final boolean secret;
    Safe(InputStream in, boolean secret) { super(in); this.secret = secret; }
    @Override public int read() throws IOException { byte[] one = new byte[1]; return read(one, 0, 1) < 1 ? -1 : one[0] & 0xff; }
    @Override public int read(byte[] b, int off, int len) throws IOException { try { return in.read(b, off, len); } catch (IOException | RuntimeException e) { throw fault(e, secret); } }
    @Override public void close() { try { in.close(); } catch (IOException | RuntimeException e) { /* it was read already, or its fault was told */ } }
  }
  private static IOException fault(Exception e, boolean secret) {
    if (e instanceof Locked || e instanceof Damaged) return (IOException) e;
    if (e instanceof PasswordRequiredException) return new Locked(false);
    if (e instanceof ZipException && ((ZipException) e).getType() == ZipException.Type.WRONG_PASSWORD) return new Locked(true);
    if (e instanceof org.tukaani.xz.MemoryLimitException || e instanceof org.apache.commons.compress.MemoryLimitException) return new Damaged("It needs more memory than Android gives an app");
    if (e instanceof ZipException && (((ZipException) e).getType() == ZipException.Type.UNKNOWN_COMPRESSION_METHOD || ((ZipException) e).getType() == ZipException.Type.UNSUPPORTED_ENCRYPTION)) return new Damaged("It is packed in a way this app can't read");
    return secret ? new Locked(true) : new Damaged("It is damaged in the archive");
  }

  private static void zip(String at, final char[] password, boolean look, Visit visit) throws IOException {
    try (final ZipFile zip = new ZipFile(new File(at), password)) {
      List<FileHeader> all;
      try { all = zip.getFileHeaders(); } catch (IOException e) { throw new Damaged("This is not a zip file, or it is damaged"); }
      for (final FileHeader h : all) {
        Item x = new Item(h.getFileName(), h.isDirectory());
        byte[] mode = h.getExternalFileAttributes();
        x.link = mode != null && mode.length == 4 && (h.getVersionMadeBy() >> 8) == 3 && (mode[3] & 0xf0) == 0xa0;
        x.locked = h.isEncrypted();
        x.size = h.getUncompressedSize();
        x.time = h.getLastModifiedTimeEpoch();
        if (!visit.at(x, look ? null : new Source() { @Override public InputStream open() throws IOException {
          if (h.isEncrypted() && password == null) throw new Locked(false);
          try { return new Safe(zip.getInputStream(h), h.isEncrypted()); } catch (IOException | RuntimeException e) { throw fault(e, h.isEncrypted()); }
        } })) return;
      }
    }
  }

  private static void seven(String at, final char[] password, boolean look, Visit visit) throws IOException {
    List<Path> parts = new ArrayList<Path>();
    for (String p : parts(at)) parts.add(new File(p).toPath());
    try (SeekableByteChannel channel = parts.size() == 1 ? Files.newByteChannel(parts.get(0)) : MultiReadOnlySeekableByteChannel.forPaths(parts.toArray(new Path[0]))) {
      SevenZFile.Builder builder = SevenZFile.builder().setSeekableByteChannel(channel).setMaxMemoryLimitKiB(MEMORY).setUseDefaultNameForUnnamedEntries(false);
      if (password != null) builder.setPassword(password);
      final SevenZFile file;
      try { file = builder.get(); } catch (IOException | RuntimeException e) { throw password == null && !(e instanceof PasswordRequiredException) ? new Damaged("This is not a 7z file, or it is damaged") : fault(e, true); }
      if (look) { for (SevenZArchiveEntry e : file.getEntries()) if (!e.isAntiItem() && !visit.at(sevenItem(e), null)) return; return; }
      for (;;) {
        SevenZArchiveEntry e;
        try { e = file.getNextEntry(); } catch (IOException | RuntimeException x) { throw fault(x, password != null); }
        if (e == null) return;
        if (e.isAntiItem()) continue;
        if (!visit.at(sevenItem(e), new Source() { @Override public InputStream open() {
          return new Safe(new InputStream() {
            @Override public int read() throws IOException { return file.read(); }
            @Override public int read(byte[] b, int off, int len) throws IOException { return file.read(b, off, len); }
          }, password != null);
        } })) return;
      }
    }
  }
  private static Item sevenItem(SevenZArchiveEntry e) {
    Item x = new Item(e.getName(), e.isDirectory());
    int bits = e.getHasWindowsAttributes() ? e.getWindowsAttributes() : 0;
    x.link = (bits & 0x400) != 0 || ((bits & 0x8000) != 0 && (bits >>> 28) == 0xa);
    x.size = e.getSize();
    x.time = e.getHasLastModifiedDate() ? e.getLastModifiedDate().getTime() : 0;
    return x;
  }

  private static InputStream unpacked(InputStream in, String name) throws IOException {
    String n = name.toLowerCase(Locale.ROOT);
    if (n.endsWith("gz")) return new GZIPInputStream(in, 1 << 16);
    if (n.matches(".*\\.(bz2|tbz|tbz2)")) return new BZip2CompressorInputStream(in, true);
    if (n.endsWith("xz")) return new XZInputStream(in, MEMORY);
    if (n.matches(".*\\.(lzma|tlz)")) return new LZMAInputStream(in, MEMORY);
    return in;
  }
  private static void stream(String at, String type, boolean look, final Visit visit) throws IOException {
    InputStream count = new FilterInputStream(new FileInputStream(at)) {
      private long n;
      @Override public int read(byte[] b, int off, int len) throws IOException { int r = super.read(b, off, len); if (r > 0) visit.read(n += r); return r; }
    };
    try (InputStream file = new BufferedInputStream(count, 1 << 16)) {
      if (type.equals("one")) {
        Item x = new Item(Engine.leaf(at).replaceFirst("\\.[^.]+$", ""), false);
        x.time = new File(at).lastModified();
        visit.at(x, look ? null : new Source() { @Override public InputStream open() throws IOException { try { return new Safe(unpacked(file, at), false); } catch (IOException | RuntimeException e) { throw fault(e, false); } } });
        return;
      }
      final TarArchiveInputStream tar;
      try { tar = new TarArchiveInputStream(unpacked(file, at), "UTF-8"); } catch (IOException e) { throw new Damaged("This archive is damaged"); }
      for (;;) {
        TarArchiveEntry e;
        try { e = tar.getNextEntry(); } catch (IOException | RuntimeException x) { throw x instanceof org.tukaani.xz.MemoryLimitException ? fault((IOException) x, false) : new Damaged("This archive is damaged"); }
        if (e == null) return;
        Item x = new Item(e.getName(), e.isDirectory());
        x.link = !e.isDirectory() && !e.isFile() || e.isSymbolicLink() || e.isLink() || e.isCharacterDevice() || e.isBlockDevice() || e.isFIFO();
        x.size = e.getRealSize();
        x.time = e.getLastModifiedDate().getTime();
        if (!visit.at(x, look ? null : new Source() { @Override public InputStream open() { return new Safe(tar, false) { @Override public void close() { /* the next file is in it too */ } }; } })) return;
      }
    }
  }

  private static byte[] raw(String s) { return s.getBytes(StandardCharsets.UTF_8); }
  private static IOException nativeFault(ArchiveException e, long a) {
    String m = String.valueOf(e.getMessage()).toLowerCase(Locale.ROOT);
    if (m.contains("encrypt") || m.contains("passphrase") || Archive.readHasEncryptedEntries(a) > 0) return new Damaged("It has a password, and this app can't open that kind with one");
    return new Damaged("This archive is damaged, or not of a kind this app can read");
  }
  /** Everything else, through libarchive. Only its readers of file formats are turned on, none that start another program. */
  private static void other(String at, boolean look, Visit visit) throws IOException {
    final long a;
    try { a = Archive.readNew(); } catch (ArchiveException | LinkageError e) { throw new IOException("This kind of archive can't be opened on this phone"); }
    try {
      Archive.setCharset(a, raw("UTF-8"));
      for (int f : new int[] {Archive.FILTER_GZIP, Archive.FILTER_BZIP2, Archive.FILTER_XZ, Archive.FILTER_ZSTD, Archive.FILTER_LZ4, Archive.FILTER_LZIP}) Archive.readSupportFilterByCode(a, f);
      for (int f : new int[] {Archive.FORMAT_RAR, Archive.FORMAT_RAR_V5, Archive.FORMAT_ISO9660, Archive.FORMAT_CAB, Archive.FORMAT_LHA, Archive.FORMAT_CPIO, Archive.FORMAT_XAR, Archive.FORMAT_TAR}) try { Archive.readSupportFormatByCode(a, f); } catch (ArchiveException e) { /* left out of this build */ }
      boolean one = at.toLowerCase(Locale.ROOT).matches(".*\\.(zst|lz4|lz)");
      if (one) Archive.readSupportFormatRaw(a);
      List<String> parts = parts(at);
      byte[][] files = new byte[parts.size()][];
      for (int i = 0; i < files.length; i++) files[i] = Arrays.copyOf(raw(parts.get(i)), raw(parts.get(i)).length);
      Archive.readOpenFileNames(a, files, 1 << 16);
      final ByteBuffer buffer = ByteBuffer.allocateDirect(1 << 16);
      for (long e; (e = Archive.readNextHeader(a)) != 0;) {
        String name = ArchiveEntry.pathnameUtf8(e);
        if (name == null && ArchiveEntry.pathname(e) != null) name = new String(ArchiveEntry.pathname(e), StandardCharsets.UTF_8);
        int kind = ArchiveEntry.filetype(e);
        Item x = new Item(one && Archive.format(a) == Archive.FORMAT_RAW ? Engine.leaf(at).replaceFirst("\\.[^.]+$", "") : name, kind == ArchiveEntry.AE_IFDIR);
        x.link = (kind != ArchiveEntry.AE_IFDIR && kind != ArchiveEntry.AE_IFREG && kind != 0) || ArchiveEntry.hardlinkIsSet(e);
        if (ArchiveEntry.sizeIsSet(e)) x.size = ArchiveEntry.size(e);
        x.time = ArchiveEntry.mtimeIsSet(e) ? ArchiveEntry.mtime(e) * 1000 : new File(at).lastModified();
        if (!visit.at(x, look ? null : new Source() { @Override public InputStream open() {
          return new InputStream() {
            { buffer.clear().limit(0); }
            @Override public int read() throws IOException { byte[] b = new byte[1]; return read(b, 0, 1) < 1 ? -1 : b[0] & 0xff; }
            @Override public int read(byte[] b, int off, int len) throws IOException {
              if (!buffer.hasRemaining()) {
                buffer.clear();
                try { Archive.readData(a, buffer); } catch (ArchiveException x) { buffer.limit(0); throw nativeFault(x, a); }
                buffer.flip();
                if (!buffer.hasRemaining()) return -1;
              }
              int n = Math.min(len, buffer.remaining());
              buffer.get(b, off, n);
              return n;
            }
          };
        } })) return;
      }
    } catch (ArchiveException e) { throw nativeFault(e, a); } finally { try { Archive.readFree(a); } catch (ArchiveException e) { /* nothing left to free */ } }
  }

  // ---------- making ----------
  static final List<String> FORMATS = Arrays.asList("zip", "7z", "tar.gz", "tar.xz", "tar");
  static boolean takesPassword(String format) { return format.equals("zip") || format.equals("7z"); }

  /** One archive being written. A folder needs only begin(). */
  abstract static class Maker implements Closeable {
    abstract OutputStream begin(String name, boolean dir, long size, long time) throws IOException;
    abstract void end() throws IOException;
  }
  static ZipParameters zipParameters(String level, boolean secret) {
    ZipParameters p = new ZipParameters();
    p.setCompressionLevel(level.equals("fast") ? CompressionLevel.FASTEST : level.equals("best") ? CompressionLevel.MAXIMUM : CompressionLevel.NORMAL);
    if (secret) { p.setEncryptFiles(true); p.setEncryptionMethod(EncryptionMethod.AES); }
    return p;
  }
  /** Level is fast, normal or best. The presets keep xz below 100 MB of memory. */
  static Maker make(File to, String format, final String level, final char[] password) throws IOException {
    final int hard = level.equals("fast") ? 1 : level.equals("best") ? 9 : 5;
    LZMA2Options xz = new LZMA2Options(level.equals("fast") ? 1 : level.equals("best") ? 6 : 4);
    if (format.equals("7z")) {
      final SevenZOutputFile out = password == null ? new SevenZOutputFile(to) : new SevenZOutputFile(to, password);
      out.setContentMethods(Collections.singletonList(new SevenZMethodConfiguration(SevenZMethod.LZMA2, xz)));
      return new Maker() {
        @Override OutputStream begin(String name, boolean dir, long size, long time) {
          SevenZArchiveEntry e = new SevenZArchiveEntry();
          e.setName(name);
          e.setDirectory(dir);
          e.setLastModifiedDate(new Date(time));
          out.putArchiveEntry(e);
          return new OutputStream() {
            @Override public void write(int b) throws IOException { out.write(b); }
            @Override public void write(byte[] b, int off, int len) throws IOException { out.write(b, off, len); }
          };
        }
        @Override void end() throws IOException { out.closeArchiveEntry(); }
        @Override public void close() throws IOException { out.close(); }
      };
    }
    OutputStream file = new BufferedOutputStream(new FileOutputStream(to), 1 << 16);
    try {
      if (format.equals("zip")) {
        final ZipOutputStream out = password == null ? new ZipOutputStream(file) : new ZipOutputStream(file, password);
        return new Maker() {
          @Override OutputStream begin(String name, boolean dir, long size, long time) throws IOException {
            ZipParameters p = zipParameters(level, password != null && !dir);
            p.setFileNameInZip(dir ? name + "/" : name);
            p.setLastModifiedFileTime(time);
            p.setEntrySize(size);
            if (dir) p.setCompressionMethod(CompressionMethod.STORE);
            out.putNextEntry(p);
            return out;
          }
          @Override void end() throws IOException { out.closeEntry(); }
          @Override public void close() throws IOException { out.close(); }
        };
      }
      OutputStream packed = format.equals("tar.gz") ? new GZIPOutputStream(file, 1 << 16) { { def.setLevel(hard); } } : format.equals("tar.xz") ? new XZOutputStream(file, xz) : file;
      final TarArchiveOutputStream out = new TarArchiveOutputStream(packed, "UTF-8");
      out.setLongFileMode(TarArchiveOutputStream.LONGFILE_POSIX);
      out.setBigNumberMode(TarArchiveOutputStream.BIGNUMBER_POSIX);
      out.setAddPaxHeadersForNonAsciiNames(true);
      return new Maker() {
        @Override OutputStream begin(String name, boolean dir, long size, long time) throws IOException {
          TarArchiveEntry e = new TarArchiveEntry(dir ? name + "/" : name);
          e.setSize(size);
          e.setModTime(time);
          out.putArchiveEntry(e);
          return out;
        }
        @Override void end() throws IOException { out.closeArchiveEntry(); }
        @Override public void close() throws IOException { out.close(); }
      };
    } catch (IOException | RuntimeException e) { file.close(); throw e; }
  }
}
