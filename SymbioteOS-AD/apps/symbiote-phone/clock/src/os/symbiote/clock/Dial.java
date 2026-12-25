/*
 * Symbiote Cicada
 * SPDX-License-Identifier: GPL-3.0-or-later
 */
package os.symbiote.clock;

import android.content.Context;
import android.graphics.Canvas;
import android.graphics.Paint;
import android.graphics.RectF;
import android.view.View;
import os.symbiote.base.Symbiote;

/**
 * The round dial behind the big numbers: 60 ticks, an arc for progress in the accent color
 * and a gold bead at its tip (the "membrane" mark). Text is drawn by the views stacked on top.
 */
class Dial extends View {
    private final Paint p = new Paint(Paint.ANTI_ALIAS_FLAG);
    private final RectF r = new RectF();
    private float progress; // 0..1
    private int accent = Symbiote.COLONY;
    private boolean bead = true;

    Dial(Context c) { super(c); setImportantForAccessibility(IMPORTANT_FOR_ACCESSIBILITY_NO); }

    void set(float progress, int accent, boolean bead) {
        this.progress = Math.max(0f, Math.min(1f, progress));
        this.accent = accent;
        this.bead = bead;
        invalidate();
    }

    @Override protected void onMeasure(int w, int h) {
        int size = Math.min(MeasureSpec.getSize(w), Symbiote.dp(getContext(), 300));
        setMeasuredDimension(size, size);
    }

    @Override protected void onDraw(Canvas cv) {
        float cx = getWidth() / 2f, cy = getHeight() / 2f;
        float stroke = Symbiote.dp(getContext(), 6);
        float rad = Math.min(cx, cy) - stroke - Symbiote.dp(getContext(), 6);
        p.setStrokeCap(Paint.Cap.ROUND);
        // ticks
        for (int i = 0; i < 60; i++) {
            double a = Math.PI * 2 * i / 60 - Math.PI / 2;
            boolean major = i % 5 == 0;
            float in = rad - Symbiote.dp(getContext(), major ? 14 : 9), out = rad - Symbiote.dp(getContext(), 4);
            p.setStrokeWidth(Symbiote.dp(getContext(), major ? 2.5f : 1.5f));
            boolean lit = i < Math.round(progress * 60);
            p.setColor(lit ? Symbiote.alpha(accent, major ? 1f : 0.7f) : (major ? Symbiote.FAINT : Symbiote.LINE));
            cv.drawLine(cx + (float) Math.cos(a) * in, cy + (float) Math.sin(a) * in,
                    cx + (float) Math.cos(a) * out, cy + (float) Math.sin(a) * out, p);
        }
        // track and arc
        float ar = rad + Symbiote.dp(getContext(), 6);
        r.set(cx - ar, cy - ar, cx + ar, cy + ar);
        p.setStyle(Paint.Style.STROKE);
        p.setStrokeWidth(stroke);
        p.setColor(Symbiote.RAISED);
        cv.drawArc(r, 0, 360, false, p);
        p.setColor(accent);
        cv.drawArc(r, -90, 360 * progress, false, p);
        p.setStyle(Paint.Style.FILL);
        if (bead) {
            double a = Math.PI * 2 * progress - Math.PI / 2;
            float bx = cx + (float) Math.cos(a) * ar, by = cy + (float) Math.sin(a) * ar;
            p.setColor(Symbiote.GOLD);
            cv.drawCircle(bx, by, stroke * 0.95f, p);
            p.setColor(Symbiote.VOID);
            cv.drawCircle(bx, by, stroke * 0.35f, p);
        }
    }
}
