/*
 * Symbiote Keyboard: voice typing. The open-source Vosk engine turns speech into words on the phone itself.
 * Sound goes from the microphone to the engine in memory; it is never saved, and the app can't go online.
 * SPDX-License-Identifier: GPL-3.0-or-later
 */
package os.symbiote.keyboard;

import android.content.Context;
import android.content.res.AssetManager;
import android.media.AudioFormat;
import android.media.AudioRecord;
import android.media.MediaRecorder;
import android.os.Handler;
import android.os.HandlerThread;
import android.os.Looper;
import android.util.Log;
import java.io.File;
import java.io.FileOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import org.json.JSONException;
import org.json.JSONObject;
import org.vosk.Model;
import org.vosk.Recognizer;

final class Voice {
    interface Listener {
        void ready();
        void partial(String text);
        void heard(String text);
        /** Always the last call. problem is null after a normal stop. */
        void stopped(String problem);
    }

    /** Where the sound comes from: the microphone, or a recording in tests. */
    interface Source {
        void open() throws IOException;
        /** Samples read, or a negative number at the end or on an error. */
        int read(short[] into);
        void close();
    }

    static final int RATE = 16000;
    private static final String ASSET = "voice", TAG = "SymbioteVoice";
    private static final long UNLOAD_MS = 60000;
    private static final int QUIET = 12 * RATE; // samples, not clock time, so a slow phone isn't cut off while it catches up

    // One thread does all speech work, so the engine is never used twice at once.
    private static Handler worker;
    private static Model model;
    private static final Runnable UNLOAD = () -> {
        if (model != null) model.close();
        model = null;
    };

    private final Context context;
    private final Source source;
    private final Handler main = new Handler(Looper.getMainLooper());
    private volatile boolean stop, cancelled;

    Voice(Context c) { this(c, new Mic()); }

    Voice(Context c, Source s) {
        context = c.getApplicationContext();
        source = s;
    }

    void start(final Listener l) {
        synchronized (Voice.class) {
            if (worker == null) {
                HandlerThread t = new HandlerThread("voice");
                t.start();
                worker = new Handler(t.getLooper());
            }
        }
        worker.post(() -> {
            worker.removeCallbacks(UNLOAD);
            String problem = null;
            try {
                problem = run(l);
            } catch (IOException | RuntimeException | LinkageError e) {
                Log.w(TAG, "voice typing stopped", e); // never what was said
                problem = "Voice typing couldn't start on this phone.";
            }
            worker.postDelayed(UNLOAD, UNLOAD_MS); // gives the memory back when it isn't used
            final String p = problem;
            if (!cancelled) main.post(() -> l.stopped(p));
        });
    }

    /** Ends listening; words already spoken are still delivered. */
    void stop() { stop = true; }

    /** Ends listening and delivers nothing more. */
    void cancel() { cancelled = true; stop = true; }

    private String run(final Listener l) throws IOException {
        if (stop) return null;
        if (model == null) {
            File dir = unpack(context);
            if (dir == null) return "This copy of the keyboard was built without the voice files.";
            model = new Model(dir.getPath());
        }
        if (stop) return null;
        try (Recognizer rec = new Recognizer(model, RATE)) {
            source.open();
            try {
                send(l::ready);
                short[] buf = new short[RATE / 10];
                String last = "";
                int quiet = 0;
                while (!stop) {
                    int n = source.read(buf);
                    if (n < 0) break;
                    if (n == 0) continue;
                    quiet += n;
                    if (rec.acceptWaveForm(buf, n)) {
                        final String t = field(rec.getResult(), "text");
                        last = "";
                        if (!t.isEmpty()) {
                            quiet = 0;
                            send(() -> l.heard(t));
                        }
                        send(() -> l.partial(""));
                    } else {
                        final String t = field(rec.getPartialResult(), "partial");
                        if (!t.equals(last)) {
                            last = t;
                            quiet = 0;
                            send(() -> l.partial(t));
                        }
                    }
                    if (last.isEmpty() && quiet > QUIET) break;
                }
            } finally {
                source.close();
            }
            final String t = field(rec.getFinalResult(), "text");
            if (!t.isEmpty()) send(() -> l.heard(t));
        }
        return null;
    }

    private void send(final Runnable r) {
        main.post(() -> { if (!cancelled) r.run(); });
    }

    private static String field(String json, String name) {
        try { return new JSONObject(json).optString(name).trim(); } catch (JSONException e) { return ""; }
    }

    /** The engine reads its model from real files, so the first use copies it out of the app. Null if there is none. */
    private static File unpack(Context c) throws IOException {
        AssetManager am = c.getAssets();
        String[] versions = am.list(ASSET);
        if (versions == null || versions.length == 0) return null;
        File home = new File(c.getNoBackupFilesDir(), ASSET), dir = new File(home, versions[0]);
        if (dir.isDirectory()) return dir;
        delete(home); // an older model or a copy that didn't finish
        File part = new File(home, "part");
        copy(am, ASSET + "/" + versions[0], part);
        if (!part.renameTo(dir)) throw new IOException("can't finish the voice files");
        return dir;
    }

    private static void copy(AssetManager am, String from, File to) throws IOException {
        String[] kids = am.list(from);
        if (kids != null && kids.length > 0) {
            if (!to.isDirectory() && !to.mkdirs()) throw new IOException("can't make " + to);
            for (String k : kids) copy(am, from + "/" + k, new File(to, k));
            return;
        }
        try (InputStream in = am.open(from); OutputStream out = new FileOutputStream(to)) {
            byte[] b = new byte[1 << 16];
            for (int n; (n = in.read(b)) > 0; ) out.write(b, 0, n);
        }
    }

    private static void delete(File f) {
        File[] kids = f.listFiles();
        if (kids != null) for (File k : kids) delete(k);
        f.delete();
    }

    private static final class Mic implements Source {
        private AudioRecord rec;

        @Override public void open() throws IOException {
            int min = AudioRecord.getMinBufferSize(RATE, AudioFormat.CHANNEL_IN_MONO, AudioFormat.ENCODING_PCM_16BIT);
            rec = new AudioRecord(MediaRecorder.AudioSource.VOICE_RECOGNITION, RATE, AudioFormat.CHANNEL_IN_MONO,
                    AudioFormat.ENCODING_PCM_16BIT, Math.max(min, RATE * 2)); // one second, in case the engine falls behind
            if (rec.getState() != AudioRecord.STATE_INITIALIZED) {
                rec.release();
                throw new IOException("microphone not available");
            }
            rec.startRecording();
        }

        @Override public int read(short[] into) { return rec.read(into, 0, into.length); }

        @Override public void close() {
            try { rec.stop(); } catch (IllegalStateException ignored) {}
            rec.release();
        }
    }
}
