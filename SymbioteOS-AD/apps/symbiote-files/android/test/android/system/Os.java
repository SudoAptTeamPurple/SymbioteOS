package android.system;
/** Stands in for Android, so libarchive can be tested on a computer. */
public class Os { public static String getenv(String n) { return System.getenv(n); } public static void setenv(String n, String v, boolean o) throws ErrnoException {} }
