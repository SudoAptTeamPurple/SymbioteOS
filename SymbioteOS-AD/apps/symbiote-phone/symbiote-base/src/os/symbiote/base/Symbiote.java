/*
 * Symbiote base: shared look for the Symbiote phone app suite.
 * Copyright (C) 2026 the SymbioteOS authors
 * SPDX-License-Identifier: GPL-3.0-or-later
 *
 * This program is free software: you can redistribute it and/or modify it under the terms of
 * the GNU General Public License as published by the Free Software Foundation, either version 3
 * of the License, or (at your option) any later version. See LICENSE.
 */
package os.symbiote.base;

import android.content.Context;
import android.content.res.ColorStateList;
import android.graphics.Typeface;
import android.graphics.drawable.Drawable;
import android.graphics.drawable.GradientDrawable;
import android.graphics.drawable.RippleDrawable;
import android.util.TypedValue;

/** Brand kit colors, sizes and drawables. Every Symbiote phone app uses these, so they look like one suite. */
public final class Symbiote {
    private Symbiote() {}

    // Neutrals (dark only)
    public static final int VOID = 0xff070709, SURFACE = 0xff101014, RAISED = 0xff1A1A21, LINE = 0xff2A2A33,
            INK = 0xffF3EFF8, MUTED = 0xffA9A3B5, FAINT = 0xff6E6878;
    // Symbiote Colony (red): the phone side of the suite and the default accent
    public static final int COLONY = 0xffE24A4A, COLONY_SOFT = 0xffF2A6A6, COLONY_DEEP = 0xff6E1A1A, COLONY_BLACK = 0xff1A0909;
    // Work/Personal (orange)
    public static final int WORK = 0xffF08A24, WORK_SOFT = 0xffF7C98A, WORK_DEEP = 0xff6A3A0A, WORK_BLACK = 0xff1A1006;
    // Membrane gold: walls, the host core and warnings. Red is a vault color now, so warnings use gold with a text label.
    public static final int GOLD = 0xffF2C230, GOLD_SOFT = 0xffFFE08A, GOLD_DEEP = 0xff6B4F00, GOLD_BLACK = 0xff1A1404;
    // Symbiote OS (purple): kept for apps that need to show the main vault; the phone apps never reach it.
    public static final int OS = 0xff9D5CFF, OS_SOFT = 0xffCDAEFF, OS_DEEP = 0xff3F1E73, OS_BLACK = 0xff130A22;

    /** The two vaults a phone app can tag things with. Remora is the phone, not a vault. */
    public static final int VAULT_COLONY = 0, VAULT_WORK = 1;

    public static int vaultColor(int vault) { return vault == VAULT_WORK ? WORK : COLONY; }
    public static int vaultBlack(int vault) { return vault == VAULT_WORK ? WORK_BLACK : COLONY_BLACK; }
    public static String vaultName(int vault) { return vault == VAULT_WORK ? "Work/Personal" : "Symbiote Colony"; }
    /** Short name for chips. */
    public static String vaultShort(int vault) { return vault == VAULT_WORK ? "Work/Personal" : "Colony"; }

    public static final Typeface DISPLAY = Typeface.create("sans-serif-black", Typeface.NORMAL);
    public static final Typeface HEAD = Typeface.create("sans-serif-medium", Typeface.BOLD);
    public static final Typeface BODY = Typeface.create("sans-serif", Typeface.NORMAL);
    public static final Typeface BODY_BOLD = Typeface.create("sans-serif-medium", Typeface.NORMAL);
    public static final Typeface MONO = Typeface.MONOSPACE;
    /** Thin numerals for big clocks; falls back to sans-serif on phones without it. */
    public static final Typeface NUMERALS = Typeface.create("sans-serif-light", Typeface.NORMAL);

    public static int dp(Context c, float v) {
        return Math.round(TypedValue.applyDimension(TypedValue.COMPLEX_UNIT_DIP, v, c.getResources().getDisplayMetrics()));
    }

    public static int alpha(int color, float a) {
        return (Math.round(a * 255) << 24) | (color & 0x00ffffff);
    }

    /** Rounded rectangle; stroke 0 means no border. */
    public static GradientDrawable round(Context c, int fill, float radiusDp, int stroke) {
        GradientDrawable g = new GradientDrawable();
        g.setColor(fill);
        g.setCornerRadius(dp(c, radiusDp));
        if (stroke != 0) g.setStroke(Math.max(1, dp(c, 1)), stroke);
        return g;
    }

    public static GradientDrawable circle(int fill, int strokePx, int stroke) {
        GradientDrawable g = new GradientDrawable();
        g.setShape(GradientDrawable.OVAL);
        g.setColor(fill);
        if (strokePx > 0) g.setStroke(strokePx, stroke);
        return g;
    }

    /** A pressable background: the given drawable with a soft ripple in the accent color. */
    public static Drawable press(Context c, Drawable base, int accent, float radiusDp) {
        return new RippleDrawable(ColorStateList.valueOf(alpha(accent, 0.22f)), base, round(c, 0xffffffff, radiusDp, 0));
    }
}
