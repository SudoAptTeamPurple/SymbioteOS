/*
 * Symbiote Keyboard: shows logins from the phone's password manager in the strip (Android 11 and later).
 * Android and the password manager draw them and fill them in; the keyboard never sees what they contain.
 * SPDX-License-Identifier: GPL-3.0-or-later
 */
package os.symbiote.keyboard;

import android.annotation.TargetApi;
import android.content.Context;
import android.graphics.drawable.Icon;
import android.os.Bundle;
import android.util.Size;
import android.view.ViewGroup;
import android.view.inputmethod.InlineSuggestion;
import android.view.inputmethod.InlineSuggestionsRequest;
import android.view.inputmethod.InlineSuggestionsResponse;
import android.widget.inline.InlinePresentationSpec;
import java.util.ArrayList;
import java.util.Collections;
import java.util.List;
import os.symbiote.base.Symbiote;

@TargetApi(30)
final class Inline {
    private Inline() {}

    private static final String V1 = "androidx.autofill.inline.ui.version:v1";
    private static int round; // drops chips that arrive after a newer set was asked for

    static InlineSuggestionsRequest request(Context c) {
        InlinePresentationSpec spec = new InlinePresentationSpec.Builder(
                new Size(Symbiote.dp(c, 48), Symbiote.dp(c, 38)), new Size(Symbiote.dp(c, 280), Symbiote.dp(c, 38))).setStyle(style(c)).build();
        return new InlineSuggestionsRequest.Builder(Collections.singletonList(spec))
                .setMaxSuggestionCount(6).build();
    }

    /** Our colors, in the bundle layout that password managers look for (the androidx.autofill "v1" style). */
    private static Bundle style(Context c) {
        Bundle chip = new Bundle();
        chip.putBoolean("view_style", true);
        chip.putParcelable("background", Icon.createWithResource(c, R.drawable.autofill_chip));
        int p = Symbiote.dp(c, 12);
        chip.putIntArray("padding", new int[] {p, 0, p, 0});
        Bundle v1 = new Bundle();
        v1.putBoolean("style_v1", true);
        v1.putBundle("chip_style", chip);
        v1.putBundle("title_style", text(Symbiote.INK, 15));
        v1.putBundle("subtitle_style", text(Symbiote.MUTED, 13));
        Bundle all = new Bundle();
        all.putStringArrayList("androidx.autofill.inline.ui.version:key", new ArrayList<>(Collections.singletonList(V1)));
        all.putBundle(V1, v1);
        return all;
    }

    private static Bundle text(int color, float sp) {
        Bundle b = new Bundle();
        b.putBoolean("text_view_style", true);
        b.putInt("text_color", color);
        b.putFloat("text_size", sp);
        return b;
    }

    static void show(Context c, InlineSuggestionsResponse response, final Strip strip) {
        final int mine = ++round;
        strip.clearAutofill();
        List<InlineSuggestion> all = response.getInlineSuggestions();
        for (int i = 0; i < all.size(); i++) {
            final int order = i;
            all.get(i).inflate(c, new Size(ViewGroup.LayoutParams.WRAP_CONTENT, ViewGroup.LayoutParams.WRAP_CONTENT), c.getMainExecutor(), v -> {
                if (v != null && mine == round) strip.addAutofill(v, order);
            });
        }
    }
}
