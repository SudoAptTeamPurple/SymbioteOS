/*
 * Symbiote Phone: the call screen (incoming, calling, in a call). Shows over the lock screen.
 * SPDX-License-Identifier: GPL-3.0-or-later
 */
package os.symbiote.phone;

import android.app.Activity;
import android.graphics.drawable.GradientDrawable;
import android.os.Bundle;
import android.os.Handler;
import android.os.Looper;
import android.os.Parcelable;
import android.telecom.Call;
import android.telecom.CallAudioState;
import android.telecom.PhoneAccount;
import android.telecom.PhoneAccountHandle;
import android.telecom.TelecomManager;
import android.view.Gravity;
import android.view.View;
import android.widget.LinearLayout;
import android.widget.TextView;
import java.util.ArrayList;
import java.util.List;
import os.symbiote.base.Compat;
import os.symbiote.base.Symbiote;
import os.symbiote.base.SymbioteViews;

public class CallActivity extends Activity implements Calls.Listener {
    private final Handler h = new Handler(Looper.getMainLooper());
    private TextView state, timer, digits;
    private LinearLayout keypad;
    private int shownState = -99, shownRoute = -1;
    private boolean shownMuted;
    private Call shownCall;

    private final Runnable tick = new Runnable() {
        @Override public void run() {
            Call c = Calls.main();
            if (timer != null && c != null && c.getDetails() != null && c.getState() == Call.STATE_ACTIVE
                    && c.getDetails().getConnectTimeMillis() > 0) {
                timer.setText(Calls.duration(System.currentTimeMillis() - c.getDetails().getConnectTimeMillis()));
            }
            h.postDelayed(this, 1000);
        }
    };

    @Override protected void onCreate(Bundle b) {
        super.onCreate(b);
        Compat.showOverLock(this);
        build();
    }

    @Override protected void onResume() {
        super.onResume();
        Calls.listen(this);
        h.post(tick);
        changed();
    }

    @Override protected void onPause() {
        super.onPause();
        Calls.unlisten(this);
        h.removeCallbacks(tick);
    }

    @Override protected void onDestroy() {
        Calls.unlisten(this);
        h.removeCallbacksAndMessages(null);
        super.onDestroy();
    }

    private static boolean muted() { return Calls.audio != null && Calls.audio.isMuted(); }

    private static int route() { return Calls.audio == null ? -1 : Calls.audio.getRoute(); }

    @Override public void changed() {
        h.post(new Runnable() {
            @Override public void run() {
                Call c = Calls.main();
                if (c == null) { finish(); return; }
                if (isFinishing()) return;
                // Rebuild when the call, its state or the sound (mute, speaker) changed, so the screen never shows stale controls.
                if (c != shownCall || c.getState() != shownState || muted() != shownMuted || route() != shownRoute) build();
                else if (state != null) state.setText(Calls.stateText(c));
                if (c.getState() == Call.STATE_DISCONNECTED) h.postDelayed(new Runnable() {
                    @Override public void run() { if (Calls.main() == null || Calls.main().getState() == Call.STATE_DISCONNECTED) finish(); }
                }, 1200);
            }
        });
    }

    private void build() {
        Call c = Calls.main();
        if (c == null) { finish(); return; }
        // Keep the open keypad and the tones typed so far when the same call is redrawn.
        boolean sameCall = c == shownCall;
        boolean padOpen = sameCall && keypad != null && keypad.getVisibility() == View.VISIBLE;
        CharSequence typed = sameCall && digits != null ? digits.getText() : "";
        shownCall = c;
        shownState = c.getState();
        shownMuted = muted();
        shownRoute = route();
        boolean ringing = shownState == Call.STATE_RINGING;
        String number = Calls.number(c), name = Calls.name(this, number);
        boolean conference = !c.getChildren().isEmpty();

        LinearLayout root = SymbioteViews.column(this);
        root.setGravity(Gravity.CENTER_HORIZONTAL);
        root.setBackground(new GradientDrawable(GradientDrawable.Orientation.TOP_BOTTOM,
                new int[]{ringing ? Symbiote.COLONY_BLACK : Symbiote.GOLD_BLACK, Symbiote.VOID, Symbiote.VOID}));
        int p = Symbiote.dp(this, 24);
        root.setPadding(p, Symbiote.dp(this, 64), p, Symbiote.dp(this, 36));

        state = SymbioteViews.text(this, Calls.stateText(c), 16, ringing ? Symbiote.COLONY : Symbiote.GOLD, Symbiote.BODY_BOLD);
        root.addView(state);
        TextView who = SymbioteViews.text(this, Calls.title(this, c), 34, Symbiote.INK, Symbiote.DISPLAY);
        who.setGravity(Gravity.CENTER);
        who.setPadding(0, Symbiote.dp(this, 14), 0, 0);
        root.addView(who);
        if (!name.isEmpty() && !conference) {
            TextView n = SymbioteViews.text(this, number, 17, Symbiote.MUTED, Symbiote.BODY);
            n.setPadding(0, Symbiote.dp(this, 8), 0, 0);
            root.addView(n);
        }
        timer = SymbioteViews.text(this, "", 20, Symbiote.INK, Symbiote.MONO);
        timer.setPadding(0, Symbiote.dp(this, 14), 0, 0);
        root.addView(timer);
        digits = SymbioteViews.text(this, typed, 26, Symbiote.GOLD, Symbiote.MONO);
        digits.setPadding(0, Symbiote.dp(this, 8), 0, 0);
        root.addView(digits);

        root.addView(new View(this), new LinearLayout.LayoutParams(1, 0, 1));

        if (shownState == Call.STATE_SELECT_PHONE_ACCOUNT) {
            simChooser(root, c);
        } else if (ringing) {
            LinearLayout row = SymbioteViews.row(this);
            TextView decline = SymbioteViews.button(this, "Decline", true, Symbiote.GOLD);
            decline.setMinHeight(Symbiote.dp(this, 72));
            decline.setTextSize(19);
            decline.setOnClickListener(new View.OnClickListener() { @Override public void onClick(View v) { CallService.decline(Calls.main()); } });
            TextView answer = SymbioteViews.button(this, "Answer", true, Symbiote.COLONY);
            answer.setMinHeight(Symbiote.dp(this, 72));
            answer.setTextSize(19);
            answer.setOnClickListener(new View.OnClickListener() { @Override public void onClick(View v) { CallService.answer(Calls.main()); } });
            row.addView(decline, new LinearLayout.LayoutParams(0, SymbioteViews.WRAP, 1));
            row.addView(answer, SymbioteViews.margins(this, new LinearLayout.LayoutParams(0, SymbioteViews.WRAP, 1), 14, 0, 0, 0));
            root.addView(row, SymbioteViews.lp(SymbioteViews.MATCH, SymbioteViews.WRAP));
        } else {
            keypad = keypad();
            keypad.setVisibility(padOpen ? View.VISIBLE : View.GONE);
            root.addView(keypad, SymbioteViews.lp(SymbioteViews.MATCH, SymbioteViews.WRAP));
            LinearLayout tools = SymbioteViews.row(this);
            boolean muted = shownMuted;
            boolean speaker = shownRoute == CallAudioState.ROUTE_SPEAKER;
            boolean held = shownState == Call.STATE_HOLDING;
            // The words change with the state too, so on/off never rests on color alone.
            tools.addView(toggle(muted ? "Muted" : "Mute", muted, new View.OnClickListener() {
                @Override public void onClick(View v) {
                    if (CallService.instance != null) CallService.instance.setMuted(!muted());
                }
            }), new LinearLayout.LayoutParams(0, SymbioteViews.WRAP, 1));
            tools.addView(toggle("Keypad", padOpen, new View.OnClickListener() {
                @Override public void onClick(View v) {
                    boolean open = keypad.getVisibility() != View.VISIBLE;
                    keypad.setVisibility(open ? View.VISIBLE : View.GONE);
                    SymbioteViews.styleChip(CallActivity.this, (TextView) v, open, Symbiote.GOLD);
                }
            }), SymbioteViews.margins(this, new LinearLayout.LayoutParams(0, SymbioteViews.WRAP, 1), 8, 0, 0, 0));
            tools.addView(toggle(speaker ? "Speaker on" : "Speaker", speaker, new View.OnClickListener() {
                @Override public void onClick(View v) {
                    if (CallService.instance == null) return;
                    boolean on = route() == CallAudioState.ROUTE_SPEAKER;
                    CallService.instance.setAudioRoute(on ? CallAudioState.ROUTE_WIRED_OR_EARPIECE : CallAudioState.ROUTE_SPEAKER);
                }
            }), SymbioteViews.margins(this, new LinearLayout.LayoutParams(0, SymbioteViews.WRAP, 1), 8, 0, 0, 0));
            // Hold only where the network lets this call be held (not while it's still ringing out, for one).
            if (held || (c.getDetails() != null && c.getDetails().can(Call.Details.CAPABILITY_HOLD)))
            tools.addView(toggle(held ? "Resume" : "Hold", held, new View.OnClickListener() {
                @Override public void onClick(View v) {
                    Call m = Calls.main();
                    if (m == null) return;
                    if (m.getState() == Call.STATE_HOLDING) m.unhold(); else m.hold();
                }
            }), SymbioteViews.margins(this, new LinearLayout.LayoutParams(0, SymbioteViews.WRAP, 1), 8, 0, 0, 0));
            root.addView(tools, SymbioteViews.margins(this, SymbioteViews.lp(SymbioteViews.MATCH, SymbioteViews.WRAP), 0, 12, 0, 16));
            TextView end = SymbioteViews.button(this, "End call", true, Symbiote.GOLD);
            end.setMinHeight(Symbiote.dp(this, 72));
            end.setTextSize(19);
            end.setOnClickListener(new View.OnClickListener() { @Override public void onClick(View v) { CallService.hangUp(Calls.main()); } });
            root.addView(end, SymbioteViews.lp(SymbioteViews.MATCH, SymbioteViews.WRAP));
        }
        setContentView(root);
    }

    /** Phones with two SIMs set to "ask every time" wait here until a SIM is picked. */
    private void simChooser(LinearLayout root, final Call c) {
        List<PhoneAccountHandle> accounts = new ArrayList<PhoneAccountHandle>();
        try {
            Bundle extras = c.getDetails() == null ? null : c.getDetails().getIntentExtras();
            ArrayList<Parcelable> got = extras == null ? null : extras.getParcelableArrayList(Call.AVAILABLE_PHONE_ACCOUNTS);
            if (got != null) for (Parcelable p : got) if (p instanceof PhoneAccountHandle) accounts.add((PhoneAccountHandle) p);
        } catch (Throwable ignored) {}
        TelecomManager tm = (TelecomManager) getSystemService(TELECOM_SERVICE);
        if (accounts.isEmpty()) {
            try { accounts.addAll(tm.getCallCapablePhoneAccounts()); } catch (Throwable ignored) {}
        }
        int i = 0;
        for (final PhoneAccountHandle a : accounts) {
            i++;
            String label = "SIM " + i;
            try {
                PhoneAccount pa = tm.getPhoneAccount(a);
                if (pa != null && pa.getLabel() != null && pa.getLabel().length() > 0) label = pa.getLabel().toString();
            } catch (Throwable ignored) {}
            TextView b = SymbioteViews.button(this, "Call with " + label, true, Symbiote.COLONY);
            b.setMinHeight(Symbiote.dp(this, 64));
            b.setOnClickListener(new View.OnClickListener() { @Override public void onClick(View v) { c.phoneAccountSelected(a, false); } });
            root.addView(b, SymbioteViews.margins(this, SymbioteViews.lp(SymbioteViews.MATCH, SymbioteViews.WRAP), 0, 0, 0, 12));
        }
        TextView cancel = SymbioteViews.button(this, "Cancel call", true, Symbiote.GOLD);
        cancel.setMinHeight(Symbiote.dp(this, 64));
        cancel.setOnClickListener(new View.OnClickListener() { @Override public void onClick(View v) { c.disconnect(); } });
        root.addView(cancel, SymbioteViews.lp(SymbioteViews.MATCH, SymbioteViews.WRAP));
    }

    private TextView toggle(String label, boolean on, View.OnClickListener l) {
        TextView t = SymbioteViews.chip(this, label, on, Symbiote.GOLD);
        t.setMinHeight(Symbiote.dp(this, 56));
        t.setPadding(0, 0, 0, 0);
        t.setOnClickListener(l);
        return t;
    }

    /** Keypad for menus ("press 1 for…"): sends the tones into the call. */
    private LinearLayout keypad() {
        LinearLayout k = SymbioteViews.column(this);
        String[] keys = {"1", "2", "3", "4", "5", "6", "7", "8", "9", "*", "0", "#"};
        for (int r = 0; r < 4; r++) {
            LinearLayout row = SymbioteViews.row(this);
            for (int col = 0; col < 3; col++) {
                final char key = keys[r * 3 + col].charAt(0);
                TextView b = SymbioteViews.button(this, String.valueOf(key), false, Symbiote.GOLD);
                b.setTextSize(22);
                b.setOnClickListener(new View.OnClickListener() {
                    @Override public void onClick(View v) {
                        Call c = Calls.main();
                        if (c == null) return;
                        c.playDtmfTone(key);
                        h.postDelayed(new Runnable() { @Override public void run() { Call m = Calls.main(); if (m != null) m.stopDtmfTone(); } }, 180);
                        digits.append(String.valueOf(key));
                    }
                });
                row.addView(b, SymbioteViews.margins(this, new LinearLayout.LayoutParams(0, Symbiote.dp(this, 52), 1), 4, 4, 4, 4));
            }
            k.addView(row);
        }
        return k;
    }

    @Override public void onBackPressed() {
        // Leaving the call screen keeps the call; the notification brings it back.
        moveTaskToBack(true);
    }
}
