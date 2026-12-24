/*
 * Symbiote Keyboard: which text boxes get word suggestions and voice typing.
 * SPDX-License-Identifier: GPL-3.0-or-later
 */
package os.symbiote.keyboard;

import android.text.InputType;
import android.view.inputmethod.EditorInfo;

final class Fields {
    private Fields() {}

    private static boolean text(EditorInfo e) {
        return e != null && (e.inputType & InputType.TYPE_MASK_CLASS) == InputType.TYPE_CLASS_TEXT;
    }

    static boolean password(EditorInfo e) {
        if (e == null) return false;
        int v = e.inputType & InputType.TYPE_MASK_VARIATION;
        if ((e.inputType & InputType.TYPE_MASK_CLASS) == InputType.TYPE_CLASS_NUMBER) return v == InputType.TYPE_NUMBER_VARIATION_PASSWORD;
        return text(e) && (v == InputType.TYPE_TEXT_VARIATION_PASSWORD || v == InputType.TYPE_TEXT_VARIATION_VISIBLE_PASSWORD
                || v == InputType.TYPE_TEXT_VARIATION_WEB_PASSWORD);
    }

    /** Ordinary writing only: no passwords, addresses, or boxes whose app asks for no suggestions or shows its own. */
    static boolean suggestions(EditorInfo e) {
        if (!text(e) || password(e)) return false;
        int v = e.inputType & InputType.TYPE_MASK_VARIATION;
        return (e.inputType & (InputType.TYPE_TEXT_FLAG_NO_SUGGESTIONS | InputType.TYPE_TEXT_FLAG_AUTO_COMPLETE)) == 0
                && v != InputType.TYPE_TEXT_VARIATION_URI && v != InputType.TYPE_TEXT_VARIATION_EMAIL_ADDRESS
                && v != InputType.TYPE_TEXT_VARIATION_WEB_EMAIL_ADDRESS && v != InputType.TYPE_TEXT_VARIATION_FILTER;
    }

    static boolean voice(EditorInfo e) { return text(e) && !password(e); }
}
