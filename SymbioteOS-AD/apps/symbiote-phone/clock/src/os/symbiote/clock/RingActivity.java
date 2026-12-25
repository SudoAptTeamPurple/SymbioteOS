/*
 * Symbiote Cicada
 * SPDX-License-Identifier: GPL-3.0-or-later
 */
package os.symbiote.clock;

import android.app.Activity;
import android.graphics.drawable.GradientDrawable;
import android.os.Bundle;
import android.os.Handler;
import android.os.Looper;
import android.view.Gravity;
import android.view.KeyEvent;
import android.view.View;
import android.widget.LinearLayout;
import android.widget.TextView;
import java.text.DateFormat;
import java.util.Date;
import os.symbiote.base.Compat;
import os.symbiote.base.Symbiote;
import os.symbiote.base.SymbioteViews;

/** Full-screen page shown over the lock screen while an alarm or timer rings. */
public class RingActivity extends Activity {
    private static volatile RingActivity current;
    private final Handler h = new Handler(Looper.getMainLooper());
    private TextView time;

    static void refresh() {
        final RingActivity a = current;
        if (a == null) return;
        a.h.post(new Runnable() {
            @Override public void run() {
                if (RingService.ringingKind == 0) a.finish(); else a.build();
            }
        });
    }

    @Override protected void onCreate(Bundle b) {
        super.onCreate(b);
        Compat.showOverLock(this);
        current = this;
        if (RingService.ringingKind == 0) { finish(); return; }
        build();
    }

    void build() {
        boolean timer = RingService.ringingKind == RingService.KIND_TIMER;
        Alarm a = timer ? null : new Store(this).alarm(RingService.ringingId);
        int accent = timer ? Symbiote.GOLD : (a == null ? Symbiote.COLONY : Symbiote.vaultColor(a.vault));
        int black = timer ? Symbiote.GOLD_BLACK : (a == null ? Symbiote.COLONY_BLACK : Symbiote.vaultBlack(a.vault));

        LinearLayout root = SymbioteViews.column(this);
        root.setGravity(Gravity.CENTER_HORIZONTAL);
        GradientDrawable bg = new GradientDrawable(GradientDrawable.Orientation.TOP_BOTTOM, new int[]{black, Symbiote.VOID, Symbiote.VOID});
        root.setBackground(bg);
        int p = Symbiote.dp(this, 28);
        root.setPadding(p, Symbiote.dp(this, 72), p, Symbiote.dp(this, 40));

        Pulse pulse = new Pulse(this, accent);
        root.addView(pulse, new LinearLayout.LayoutParams(Symbiote.dp(this, 120), Symbiote.dp(this, 120)));

        TextView kind = SymbioteViews.text(this, timer ? "Time's up" : (a == null || a.label.isEmpty() ? "Alarm" : a.label), 22, accent, Symbiote.HEAD);
        kind.setGravity(Gravity.CENTER);
        kind.setPadding(0, Symbiote.dp(this, 28), 0, 0);
        root.addView(kind);

        time = SymbioteViews.text(this, "", 84, Symbiote.INK, Symbiote.NUMERALS);
        time.setGravity(Gravity.CENTER);
        time.setPadding(0, Symbiote.dp(this, 12), 0, 0);
        root.addView(time);
        tick();

        if (a != null) {
            TextView v = SymbioteViews.text(this, Symbiote.vaultName(a.vault), 14, Symbiote.MUTED, Symbiote.BODY);
            v.setGravity(Gravity.CENTER);
            v.setPadding(0, Symbiote.dp(this, 10), 0, 0);
            root.addView(v);
        }

        View grow = new View(this);
        root.addView(grow, new LinearLayout.LayoutParams(1, 0, 1));

        Store s = new Store(this);
        TextView second = SymbioteViews.button(this, timer ? "Add 1 minute" : "Snooze " + s.snoozeMinutes() + " min", false, accent);
        second.setTextSize(18);
        second.setMinHeight(Symbiote.dp(this, 64));
        second.setOnClickListener(new View.OnClickListener() {
            @Override public void onClick(View v) {
                RingService.send(RingActivity.this, RingService.ringingKind == RingService.KIND_TIMER ? RingService.ACT_ADD_MINUTE : RingService.ACT_SNOOZE);
                finish();
            }
        });
        root.addView(second, SymbioteViews.lp(SymbioteViews.MATCH, SymbioteViews.WRAP));

        TextView stop = SymbioteViews.button(this, "Stop", true, accent);
        stop.setTextSize(20);
        stop.setMinHeight(Symbiote.dp(this, 72));
        stop.setOnClickListener(new View.OnClickListener() {
            @Override public void onClick(View v) {
                RingService.send(RingActivity.this, RingService.ACT_STOP);
                finish();
            }
        });
        root.addView(stop, SymbioteViews.margins(this, SymbioteViews.lp(SymbioteViews.MATCH, SymbioteViews.WRAP), 0, 14, 0, 0));
        setContentView(root);
    }

    private final Runnable ticker = new Runnable() { @Override public void run() { tick(); } };

    private void tick() {
        if (time != null) time.setText(DateFormat.getTimeInstance(DateFormat.SHORT).format(new Date()));
        h.removeCallbacks(ticker);
        h.postDelayed(ticker, 1000);
    }

    /** Back does nothing here, so the alarm isn't dismissed by a pocket press; use Stop or Snooze. */
    @Override public void onBackPressed() {}

    @Override public boolean onKeyDown(int code, KeyEvent e) {
        // Volume keys snooze an alarm (silence a timer) instead of changing the volume.
        if (code == KeyEvent.KEYCODE_VOLUME_UP || code == KeyEvent.KEYCODE_VOLUME_DOWN) {
            RingService.send(this, RingService.ringingKind == RingService.KIND_ALARM ? RingService.ACT_SNOOZE : RingService.ACT_STOP);
            finish();
            return true;
        }
        return super.onKeyDown(code, e);
    }

    @Override protected void onDestroy() {
        h.removeCallbacksAndMessages(null);
        if (current == this) current = null;
        super.onDestroy();
    }

    /** Soft pulsing rings in the accent color. */
    static class Pulse extends View {
        private final android.graphics.Paint pt = new android.graphics.Paint(android.graphics.Paint.ANTI_ALIAS_FLAG);
        private final int accent;
        private final long t0 = System.currentTimeMillis();

        Pulse(android.content.Context c, int accent) { super(c); this.accent = accent; }

        @Override protected void onDraw(android.graphics.Canvas cv) {
            float cx = getWidth() / 2f, cy = getHeight() / 2f, max = Math.min(cx, cy);
            float t = ((System.currentTimeMillis() - t0) % 1800) / 1800f;
            pt.setStyle(android.graphics.Paint.Style.STROKE);
            pt.setStrokeWidth(Symbiote.dp(getContext(), 3));
            for (int i = 0; i < 2; i++) {
                float k = (t + i * 0.5f) % 1f;
                pt.setColor(Symbiote.alpha(accent, 1f - k));
                cv.drawCircle(cx, cy, max * (0.35f + 0.65f * k), pt);
            }
            pt.setStyle(android.graphics.Paint.Style.FILL);
            pt.setColor(accent);
            cv.drawCircle(cx, cy, max * 0.28f, pt);
            pt.setColor(Symbiote.VOID);
            cv.drawCircle(cx, cy, max * 0.12f, pt);
            postInvalidateDelayed(32);
        }
    }
}
