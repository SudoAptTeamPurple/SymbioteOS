/*
 * Symbiote Phone
 * SPDX-License-Identifier: GPL-3.0-or-later
 */
package os.symbiote.phone;

import android.app.Notification;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.content.Intent;
import android.os.PowerManager;
import android.telecom.Call;
import android.telecom.CallAudioState;
import android.telecom.InCallService;
import android.telecom.VideoProfile;
import os.symbiote.base.Compat;
import os.symbiote.base.Symbiote;

/**
 * Android binds this while Symbiote Phone is the default phone app and a call exists. It keeps the
 * call list, shows the call screen, and posts the incoming-call notification (Android itself plays
 * the ringtone). Only the system can bind it (BIND_INCALL_SERVICE).
 */
public class CallService extends InCallService {
    static volatile CallService instance;
    static final String CH_INCOMING = "incoming", CH_ONGOING = "ongoing";
    static final int NOTE = 21;
    private PowerManager.WakeLock proximity;
    private Call alerted; // the ringing call the notification already popped up for

    private final Call.Callback cb = new Call.Callback() {
        @Override public void onStateChanged(Call call, int state) { refresh(); }
        @Override public void onDetailsChanged(Call call, Call.Details d) { refresh(); }
    };

    @Override public void onCreate() {
        super.onCreate();
        instance = this;
        Compat.channel(this, CH_INCOMING, "Incoming calls", 4, true);
        Compat.channel(this, CH_ONGOING, "Current call", 2, true);
    }

    @Override public void onDestroy() {
        instance = null;
        // Android let go of us: drop the calls it handed over so no stale call or notification stays behind.
        for (Call c : Calls.live) c.unregisterCallback(cb);
        Calls.live.clear();
        alerted = null;
        Calls.audio = null;
        ((NotificationManager) getSystemService(NOTIFICATION_SERVICE)).cancel(NOTE);
        updateProximity();
        Calls.changed();
        super.onDestroy();
    }

    @Override public void onCallAdded(Call call) {
        Calls.live.add(call);
        call.registerCallback(cb);
        refresh();
        // A ringing call opens the screen through the full-screen notification; Android 14 lets people
        // turn that off, so then open the call screen directly.
        if (call.getState() != Call.STATE_RINGING || !Compat.canFullScreen(this)) openScreen();
    }

    @Override public void onCallRemoved(Call call) {
        call.unregisterCallback(cb);
        Calls.live.remove(call);
        if (alerted == call) alerted = null;
        refresh();
    }

    @Override public void onCallAudioStateChanged(CallAudioState s) {
        Calls.audio = s;
        Calls.changed();
        updateProximity();
    }

    /** Turns the screen off while the phone is held to the ear, so a cheek can't tap End call or Mute. */
    private void updateProximity() {
        Call c = instance == null ? null : Calls.main();
        int st = c == null ? Call.STATE_DISCONNECTED : c.getState();
        boolean talking = st == Call.STATE_DIALING || st == Call.STATE_CONNECTING || st == Call.STATE_ACTIVE || st == Call.STATE_HOLDING;
        boolean earpiece = Calls.audio == null || Calls.audio.getRoute() == CallAudioState.ROUTE_EARPIECE;
        try {
            if (talking && earpiece) {
                if (proximity == null) {
                    PowerManager pm = (PowerManager) getSystemService(POWER_SERVICE);
                    if (!pm.isWakeLockLevelSupported(PowerManager.PROXIMITY_SCREEN_OFF_WAKE_LOCK)) return;
                    proximity = pm.newWakeLock(PowerManager.PROXIMITY_SCREEN_OFF_WAKE_LOCK, "symbiote:incall");
                    proximity.setReferenceCounted(false);
                }
                if (!proximity.isHeld()) proximity.acquire();
            } else if (proximity != null && proximity.isHeld()) {
                proximity.release(PowerManager.RELEASE_FLAG_WAIT_FOR_NO_PROXIMITY);
            }
        } catch (Throwable ignored) {}
    }

    private void openScreen() {
        try {
            startActivity(new Intent(this, CallActivity.class).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK));
        } catch (Throwable ignored) {}
    }

    void refresh() {
        Calls.changed();
        updateProximity();
        NotificationManager nm = (NotificationManager) getSystemService(NOTIFICATION_SERVICE);
        Call c = Calls.main();
        if (c == null || c.getState() == Call.STATE_DISCONNECTED) { nm.cancel(NOTE); return; }
        String who = Calls.title(this, c);
        boolean ringing = c.getState() == Call.STATE_RINGING;
        Intent screen = new Intent(this, CallActivity.class).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
        PendingIntent open = PendingIntent.getActivity(this, 1, screen, PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
        Notification.Builder b = Compat.builder(this, ringing ? CH_INCOMING : CH_ONGOING)
                .setSmallIcon(R.drawable.ic_stat_call)
                .setColor(ringing ? Symbiote.COLONY : Symbiote.GOLD)
                .setContentTitle(who)
                .setContentText(ringing ? "Incoming call" : c.getState() == Call.STATE_HOLDING ? "On hold"
                        : c.getState() == Call.STATE_SELECT_PHONE_ACCOUNT ? "Choose a SIM" : "Current call")
                .setOngoing(true)
                // Pop up once per ringing call, not again on every update, but do pop up for a second call.
                .setOnlyAlertOnce(!ringing || c == alerted)
                .setCategory(Notification.CATEGORY_CALL)
                .setVisibility(Notification.VISIBILITY_PUBLIC)
                .setPriority(ringing ? Notification.PRIORITY_MAX : Notification.PRIORITY_DEFAULT)
                .setContentIntent(open);
        if (ringing) {
            alerted = c;
            b.setFullScreenIntent(open, true);
            b.addAction(0, "Decline", action(ActionReceiver.DECLINE, 2));
            b.addAction(0, "Answer", action(ActionReceiver.ANSWER, 3));
        } else {
            b.setUsesChronometer(c.getDetails() != null && c.getDetails().getConnectTimeMillis() > 0);
            if (c.getDetails() != null && c.getDetails().getConnectTimeMillis() > 0) b.setWhen(c.getDetails().getConnectTimeMillis());
            b.addAction(0, "Hang up", action(ActionReceiver.HANG_UP, 4));
        }
        nm.notify(NOTE, b.build());
    }

    private PendingIntent action(String act, int code) {
        Intent i = new Intent(this, ActionReceiver.class).setAction(act);
        return PendingIntent.getBroadcast(this, code, i, PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
    }

    static void answer(Call c) { if (c != null) c.answer(VideoProfile.STATE_AUDIO_ONLY); }

    static void decline(Call c) { if (c != null) c.reject(false, null); }

    static void hangUp(Call c) {
        if (c == null) return;
        if (c.getState() == Call.STATE_RINGING) c.reject(false, null); else c.disconnect();
    }
}
