/*
 * Symbiote Cicada
 * SPDX-License-Identifier: GPL-3.0-or-later
 */
package os.symbiote.clock;

import android.app.Notification;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.app.Service;
import android.content.Context;
import android.content.Intent;
import android.media.AudioAttributes;
import android.media.AudioManager;
import android.media.MediaPlayer;
import android.media.RingtoneManager;
import android.media.ToneGenerator;
import android.net.Uri;
import android.os.Handler;
import android.os.IBinder;
import android.os.Looper;
import android.os.Vibrator;
import java.text.DateFormat;
import java.util.Date;
import os.symbiote.base.Compat;
import os.symbiote.base.Symbiote;

/**
 * Rings an alarm or a finished timer: plays the sound on the alarm volume (starting soft if Gentle start
 * is on), vibrates, and shows a notification that opens the full-screen ring page over the lock screen.
 * Stops by itself after the "Silence after" time.
 */
public class RingService extends Service {
    static final String CH_RING = "ringing", CH_INFO = "info";
    static final int KIND_ALARM = 1, KIND_TIMER = 2;
    static final String ACT_START = "start", ACT_STOP = "stop", ACT_SNOOZE = "snooze", ACT_ADD_MINUTE = "plus1";
    static final String EXTRA_KIND = "kind";
    static final int NOTE_ID = 7;

    /** What is ringing now, for the ring page. kind 0 = nothing. */
    static volatile int ringingKind, ringingId;
    static volatile long ringingSince;

    private MediaPlayer player;
    private ToneGenerator tone;
    private Vibrator vib;
    private final Handler h = new Handler(Looper.getMainLooper());
    private float volume;

    static void start(Context c, int kind, int id) {
        Intent i = new Intent(c, RingService.class).setAction(ACT_START).putExtra(EXTRA_KIND, kind).putExtra(Scheduler.EXTRA_ID, id);
        Compat.startForeground(c, i);
    }

    static void send(Context c, String action) {
        c.startService(new Intent(c, RingService.class).setAction(action));
    }

    static void channels(Context c) {
        // The ring channel is silent: this service plays the sound itself on the alarm volume.
        Compat.channel(c, CH_RING, "Ringing alarms and timers", 4, true);
        Compat.channel(c, CH_INFO, "Missed alarms", 3, false);
    }

    @Override public IBinder onBind(Intent i) { return null; }

    @Override public int onStartCommand(Intent in, int flags, int startId) {
        String act = in == null ? null : in.getAction();
        if (ACT_START.equals(act)) {
            int kind = in.getIntExtra(EXTRA_KIND, KIND_ALARM), id = in.getIntExtra(Scheduler.EXTRA_ID, 0);
            ring(kind, id);
        } else if (ACT_SNOOZE.equals(act)) {
            if (ringingKind == KIND_ALARM) snooze(this, ringingId);
            finish();
        } else if (ACT_ADD_MINUTE.equals(act)) {
            if (ringingKind == KIND_TIMER) {
                long end = System.currentTimeMillis() + 60_000;
                new Store(this).setTimer(end, 0, 60_000);
                Scheduler.scheduleTimer(this, end);
            }
            finish();
        } else {
            finish();
        }
        return START_NOT_STICKY;
    }

    static void snooze(Context c, int id) {
        Store s = new Store(c);
        Alarm a = s.alarm(id);
        if (a == null) return;
        a.snoozeUntil = System.currentTimeMillis() + s.snoozeMinutes() * 60_000L;
        a.scheduledAt = Scheduler.schedule(c, a, System.currentTimeMillis());
        s.put(a);
    }

    private void ring(int kind, int id) {
        // A second alarm, or a timer ending, while an alarm rings: snooze the first one instead of losing it.
        if (ringingKind == KIND_ALARM && (kind != KIND_ALARM || ringingId != id)) snooze(this, ringingId);
        stopSound();
        ringingKind = kind;
        ringingId = id;
        ringingSince = System.currentTimeMillis();
        channels(this);
        Store s = new Store(this);
        Alarm a = kind == KIND_ALARM ? s.alarm(id) : null;
        startForeground(NOTE_ID, notification(kind, a));
        AlarmReceiver.releaseWake();
        Intent page = new Intent(this, RingActivity.class).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_NO_USER_ACTION);
        try { startActivity(page); } catch (Throwable ignored) {} // the full-screen notification covers newer phones
        playSound(a == null || a.sound.isEmpty() ? null : Uri.parse(a.sound), s.gentleStart());
        if (a == null || a.vibrate) {
            vib = (Vibrator) getSystemService(VIBRATOR_SERVICE);
            if (vib != null && vib.hasVibrator()) {
                AudioAttributes aa = new AudioAttributes.Builder().setUsage(AudioAttributes.USAGE_ALARM).build();
                vib.vibrate(new long[]{0, 600, 500}, 0, aa);
            }
        }
        // stopSound() above already cleared old callbacks; clearing here again would cancel the gentle-start ramp and the beep loop.
        h.postDelayed(new Runnable() {
            @Override public void run() { timedOut(); }
        }, s.silenceMinutes() * 60_000L);
        RingActivity.refresh();
    }

    private Notification notification(int kind, Alarm a) {
        Intent page = new Intent(this, RingActivity.class).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_NO_USER_ACTION);
        PendingIntent full = PendingIntent.getActivity(this, 3, page, Scheduler.flags());
        String title, text;
        int color;
        if (kind == KIND_TIMER) {
            title = "Time's up";
            text = "Timer";
            color = Symbiote.GOLD;
        } else {
            title = a == null || a.label.isEmpty() ? "Alarm" : a.label;
            text = DateFormat.getTimeInstance(DateFormat.SHORT).format(new Date());
            color = a == null ? Symbiote.COLONY : Symbiote.vaultColor(a.vault);
        }
        Notification.Builder b = Compat.builder(this, CH_RING)
                .setSmallIcon(R.drawable.ic_stat_symbiote)
                .setColor(color)
                .setContentTitle(title)
                .setContentText(text)
                .setCategory(Notification.CATEGORY_ALARM)
                .setPriority(Notification.PRIORITY_MAX)
                .setVisibility(Notification.VISIBILITY_PUBLIC)
                .setOngoing(true)
                .setContentIntent(full)
                .setFullScreenIntent(full, true);
        if (kind == KIND_ALARM) {
            b.addAction(0, "Snooze", PendingIntent.getService(this, 11, new Intent(this, RingService.class).setAction(ACT_SNOOZE), Scheduler.flags()));
            b.addAction(0, "Stop", PendingIntent.getService(this, 12, new Intent(this, RingService.class).setAction(ACT_STOP), Scheduler.flags()));
        } else {
            b.addAction(0, "Add 1 min", PendingIntent.getService(this, 13, new Intent(this, RingService.class).setAction(ACT_ADD_MINUTE), Scheduler.flags()));
            b.addAction(0, "Stop", PendingIntent.getService(this, 12, new Intent(this, RingService.class).setAction(ACT_STOP), Scheduler.flags()));
        }
        return b.build();
    }

    private void playSound(Uri uri, boolean gentle) {
        Uri[] tries = {uri, RingtoneManager.getDefaultUri(RingtoneManager.TYPE_ALARM),
                RingtoneManager.getDefaultUri(RingtoneManager.TYPE_RINGTONE),
                RingtoneManager.getDefaultUri(RingtoneManager.TYPE_NOTIFICATION)};
        for (Uri u : tries) {
            if (u == null) continue;
            try {
                MediaPlayer mp = new MediaPlayer();
                mp.setAudioAttributes(new AudioAttributes.Builder().setUsage(AudioAttributes.USAGE_ALARM)
                        .setContentType(AudioAttributes.CONTENT_TYPE_SONIFICATION).build());
                mp.setDataSource(this, u);
                mp.setLooping(true);
                mp.setWakeMode(this, android.os.PowerManager.PARTIAL_WAKE_LOCK);
                mp.prepare();
                volume = gentle ? 0.1f : 1f;
                mp.setVolume(volume, volume);
                mp.start();
                player = mp;
                if (gentle) rampVolume();
                return;
            } catch (Throwable t) {
                // try the next sound
            }
        }
        // No sound file could be played (for example the chosen file was removed): beep instead.
        try {
            tone = new ToneGenerator(AudioManager.STREAM_ALARM, 100);
            beep();
        } catch (Throwable ignored) {}
    }

    private void rampVolume() {
        h.postDelayed(new Runnable() {
            @Override public void run() {
                if (player == null) return;
                volume = Math.min(1f, volume + 0.05f); // full volume after about 30 seconds
                try { player.setVolume(volume, volume); } catch (Throwable ignored) {}
                if (volume < 1f) h.postDelayed(this, 1500);
            }
        }, 1500);
    }

    private void beep() {
        if (tone == null) return;
        tone.startTone(ToneGenerator.TONE_CDMA_ALERT_CALL_GUARD, 800);
        h.postDelayed(new Runnable() { @Override public void run() { beep(); } }, 1600);
    }

    private void timedOut() {
        if (ringingKind == KIND_ALARM) {
            Alarm a = new Store(this).alarm(ringingId);
            if (a != null) AlarmReceiver.missed(this, a, ringingSince);
        }
        finish();
    }

    private void stopSound() {
        h.removeCallbacksAndMessages(null);
        if (player != null) { try { player.stop(); } catch (Throwable ignored) {} player.release(); player = null; }
        if (tone != null) { tone.release(); tone = null; }
        if (vib != null) { vib.cancel(); vib = null; }
    }

    private void finish() {
        stopSound();
        ringingKind = 0;
        ringingId = 0;
        stopForeground(true);
        ((NotificationManager) getSystemService(NOTIFICATION_SERVICE)).cancel(NOTE_ID);
        RingActivity.refresh();
        stopSelf();
    }

    @Override public void onDestroy() {
        stopSound();
        ringingKind = 0;
        super.onDestroy();
    }
}
