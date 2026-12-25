package os.symbiote.browser;

import android.Manifest;
import android.app.DatePickerDialog;
import android.app.Dialog;
import android.app.TimePickerDialog;
import android.content.Intent;
import android.net.Uri;
import android.text.InputType;
import android.view.View;
import android.webkit.MimeTypeMap;
import android.widget.EditText;
import android.widget.LinearLayout;
import java.time.LocalDate;
import java.time.LocalTime;
import java.time.format.DateTimeParseException;
import java.util.ArrayList;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Locale;
import java.util.Set;
import java.util.function.Supplier;
import org.mozilla.geckoview.AllowOrDeny;
import org.mozilla.geckoview.GeckoResult;
import org.mozilla.geckoview.GeckoSession;

/** What a page may ask the person: messages, choices, files, camera. A tab that is not in front gets no for an answer. */
final class Prompts implements GeckoSession.PromptDelegate, GeckoSession.PermissionDelegate {
  private final MainActivity a;
  private final Tab tab;
  Prompts(MainActivity a, Tab tab) { this.a = a; this.tab = tab; }

  private String host() { String h = Address.host(tab.shown.isEmpty() ? tab.url : tab.shown); return h.isEmpty() ? "This page" : h; }

  /** One question in a sheet. Closing the sheet in any other way than a button answers "dismiss". */
  private final class Question {
    final GeckoResult<PromptResponse> result = new GeckoResult<>();
    final LinearLayout all = Ui.column(a);
    final BasePrompt prompt;
    Dialog sheet;
    Question(BasePrompt prompt, String message) {
      this.prompt = prompt;
      if (message != null && !message.isEmpty()) { View t = Ui.text(a, message.length() > 2000 ? message.substring(0, 2000) + "…" : message, 16, Ui.INK, Ui.body); Ui.pad(t, 12, 4); all.addView(t); }
    }
    void answer(Supplier<PromptResponse> r) { if (!prompt.isComplete()) result.complete(r.get()); if (sheet != null) sheet.dismiss(); }
    Question button(String name, boolean first, Supplier<PromptResponse> r) {
      all.addView(Ui.button(a, name, first ? tab.vault.bright : 0, first ? 0 : tab.vault.deep, first ? Ui.VOID : Ui.INK, () -> answer(r)), Ui.gap(a, Ui.FULL, Ui.WRAP, 8, 8, 8, 0));
      return this;
    }
    EditText field(String hint, String value) {
      EditText e = Ui.field(a, hint, tab.vault.deep);
      e.setText(value);
      all.addView(e, Ui.gap(a, Ui.FULL, Ui.WRAP, 8, 8, 8, 0));
      return e;
    }
    GeckoResult<PromptResponse> ask(String title) {
      if (tab != a.tab) return GeckoResult.fromValue(prompt.dismiss());
      sheet = a.panels.sheet(title, all);
      sheet.setOnDismissListener(d -> { if (!prompt.isComplete()) result.complete(prompt.dismiss()); });
      prompt.setDelegate(new PromptInstanceDelegate() { @Override public void onPromptDismiss(BasePrompt p) { sheet.dismiss(); } });
      return result;
    }
  }

  @Override public GeckoResult<PromptResponse> onAlertPrompt(GeckoSession s, AlertPrompt p) { return new Question(p, p.message).button("OK", true, p::dismiss).ask(host() + " says"); }
  @Override public GeckoResult<PromptResponse> onButtonPrompt(GeckoSession s, ButtonPrompt p) {
    return new Question(p, p.message).button("OK", true, () -> p.confirm(ButtonPrompt.Type.POSITIVE)).button("Cancel", false, () -> p.confirm(ButtonPrompt.Type.NEGATIVE)).ask(host() + " asks");
  }
  @Override public GeckoResult<PromptResponse> onTextPrompt(GeckoSession s, TextPrompt p) {
    Question q = new Question(p, p.message);
    EditText e = q.field("", p.defaultValue);
    return q.button("OK", true, () -> p.confirm(e.getText().toString())).button("Cancel", false, p::dismiss).ask(host() + " asks");
  }
  @Override public GeckoResult<PromptResponse> onBeforeUnloadPrompt(GeckoSession s, BeforeUnloadPrompt p) {
    return new Question(p, "What you typed may not be saved.").button("Leave", true, () -> p.confirm(AllowOrDeny.ALLOW)).button("Stay", false, () -> p.confirm(AllowOrDeny.DENY)).ask("Leave this page?");
  }
  @Override public GeckoResult<PromptResponse> onRepostConfirmPrompt(GeckoSession s, RepostConfirmPrompt p) {
    return new Question(p, "The page was made from something you sent, such as a form or an order. Loading it again sends it again.").button("Send again", true, () -> p.confirm(AllowOrDeny.ALLOW)).button("Cancel", false, () -> p.confirm(AllowOrDeny.DENY)).ask("Send it again?");
  }
  @Override public GeckoResult<PromptResponse> onPopupPrompt(GeckoSession s, PopupPrompt p) {
    if (tab == a.tab) a.say("Blocked a pop-up.");
    return GeckoResult.fromValue(p.confirm(AllowOrDeny.DENY));
  }
  @Override public GeckoResult<PromptResponse> onRedirectPrompt(GeckoSession s, RedirectPrompt p) { return GeckoResult.fromValue(p.confirm(AllowOrDeny.DENY)); }

  @Override public GeckoResult<PromptResponse> onAuthPrompt(GeckoSession s, AuthPrompt p) {
    boolean only = (p.authOptions.flags & AuthPrompt.AuthOptions.Flags.ONLY_PASSWORD) != 0, failed = (p.authOptions.flags & AuthPrompt.AuthOptions.Flags.PREVIOUS_FAILED) != 0;
    String at = p.authOptions.uri == null ? tab.url : p.authOptions.uri, host = Address.host(at).isEmpty() ? host() : Address.host(at);
    boolean safe = Address.secure(at) || Address.home(host) || host.indexOf('.') < 0;
    Question q = new Question(p, (failed ? "That name or password was not right. " : "") + (safe ? "The site asks you to sign in." : "The connection is not encrypted, so others on the network could read this password."));
    EditText name = only ? null : q.field("Name", p.authOptions.username), pass = q.field("Password", p.authOptions.password);
    pass.setInputType(InputType.TYPE_CLASS_TEXT | InputType.TYPE_TEXT_VARIATION_PASSWORD);
    pass.setTypeface(Ui.body);
    return q.button("Sign in", true, () -> only ? p.confirm(pass.getText().toString()) : p.confirm(name.getText().toString(), pass.getText().toString())).button("Cancel", false, p::dismiss).ask("Sign in to " + host);
  }

  @Override public GeckoResult<PromptResponse> onChoicePrompt(GeckoSession s, ChoicePrompt p) {
    Question q = new Question(p, p.message);
    boolean many = p.type == ChoicePrompt.Type.MULTIPLE;
    Set<String> picked = new LinkedHashSet<>();
    choices(q, p, p.choices, many, picked);
    if (many) q.button("Done", true, () -> p.confirm(picked.toArray(new String[0])));
    return q.ask(p.title == null || p.title.isEmpty() ? "Choose" : p.title);
  }
  private void choices(Question q, ChoicePrompt p, ChoicePrompt.Choice[] from, boolean many, Set<String> picked) {
    for (ChoicePrompt.Choice c : from) {
      if (c.separator) { View l = new View(a); l.setBackgroundColor(Ui.LINE); q.all.addView(l, Ui.gap(a, Ui.FULL, Ui.dp(a, 1), 12, 4, 12, 4)); continue; }
      if (c.items != null) { View t = Ui.text(a, c.label, 13, tab.vault.soft, Ui.bold); Ui.pad(t, 12, 8); q.all.addView(t); choices(q, p, c.items, many, picked); continue; }
      if (c.selected) picked.add(c.id);
      android.widget.TextView mark = Ui.text(a, c.selected ? "Chosen" : "", 13, tab.vault.soft, Ui.bold);
      View row = Ui.item(a, 0, 0, c.label, null, mark, c.disabled ? null : () -> {
        if (!many) { q.answer(() -> p.confirm(c.id)); return; }
        if (!picked.remove(c.id)) picked.add(c.id);
        mark.setText(picked.contains(c.id) ? "Chosen" : "");
      });
      if (c.disabled) row.setAlpha(.5f);
      q.all.addView(row);
    }
  }

  @Override public GeckoResult<PromptResponse> onColorPrompt(GeckoSession s, ColorPrompt p) {
    Question q = new Question(p, "Type a color as # and six digits.");
    EditText e = q.field("#9d5cff", p.defaultValue);
    return q.button("Use it", true, () -> { String v = e.getText().toString().trim().toLowerCase(Locale.ROOT); return v.matches("#[0-9a-f]{6}") ? p.confirm(v) : p.dismiss(); }).button("Cancel", false, p::dismiss).ask("Choose a color");
  }
  @Override public GeckoResult<PromptResponse> onDateTimePrompt(GeckoSession s, DateTimePrompt p) {
    if (tab != a.tab) return GeckoResult.fromValue(p.dismiss());
    if (p.type == DateTimePrompt.Type.WEEK) {
      Question q = new Question(p, "Type the year and week.");
      EditText e = q.field("2026-W52", p.defaultValue);
      return q.button("Use it", true, () -> p.confirm(e.getText().toString().trim())).button("Cancel", false, p::dismiss).ask("Choose a week");
    }
    GeckoResult<PromptResponse> result = new GeckoResult<>();
    String was = p.defaultValue == null ? "" : p.defaultValue;
    boolean both = p.type == DateTimePrompt.Type.DATETIME_LOCAL, month = p.type == DateTimePrompt.Type.MONTH;
    LocalDate day = LocalDate.now();
    LocalTime time = LocalTime.now();
    try {
      if (p.type == DateTimePrompt.Type.TIME) { if (!was.isEmpty()) time = LocalTime.parse(was); }
      else if (!was.isEmpty()) { day = LocalDate.parse(month ? was + "-01" : was.substring(0, 10)); if (both) time = LocalTime.parse(was.substring(11)); }
    } catch (DateTimeParseException | IndexOutOfBoundsException e) { /* start from now */ }
    LocalTime start = time;
    java.util.function.Consumer<String> askTime = before -> {
      Dialog d = new TimePickerDialog(a, (v, h, m) -> result.complete(p.confirm(before + String.format(Locale.ROOT, "%02d:%02d", h, m))), start.getHour(), start.getMinute(), android.text.format.DateFormat.is24HourFormat(a));
      d.setOnDismissListener(x -> { if (!p.isComplete()) result.complete(p.dismiss()); });
      d.show();
    };
    if (p.type == DateTimePrompt.Type.TIME) { askTime.accept(""); return result; }
    boolean[] on = {false};
    Dialog d = new DatePickerDialog(a, (v, y, m, n) -> {
      String date = month ? String.format(Locale.ROOT, "%04d-%02d", y, m + 1) : String.format(Locale.ROOT, "%04d-%02d-%02d", y, m + 1, n);
      if (both) { on[0] = true; askTime.accept(date + "T"); } else result.complete(p.confirm(date));
    }, day.getYear(), day.getMonthValue() - 1, day.getDayOfMonth());
    d.setOnDismissListener(x -> { if (!on[0] && !p.isComplete()) result.complete(p.dismiss()); });
    d.show();
    return result;
  }

  @Override public GeckoResult<PromptResponse> onFilePrompt(GeckoSession s, FilePrompt p) {
    if (tab != a.tab || p.type == FilePrompt.Type.FOLDER) return GeckoResult.fromValue(p.dismiss());
    GeckoResult<PromptResponse> result = new GeckoResult<>();
    List<String> types = new ArrayList<>();
    if (p.mimeTypes != null) for (String t : p.mimeTypes) {
      String type = t.startsWith(".") ? MimeTypeMap.getSingleton().getMimeTypeFromExtension(t.substring(1).toLowerCase(Locale.ROOT)) : t;
      if (type == null || type.isEmpty()) { types.clear(); break; }
      types.add(type);
    }
    Intent pick = new Intent(Intent.ACTION_OPEN_DOCUMENT).addCategory(Intent.CATEGORY_OPENABLE).setType(types.size() == 1 ? types.get(0) : "*/*").putExtra(Intent.EXTRA_ALLOW_MULTIPLE, p.type == FilePrompt.Type.MULTIPLE);
    if (types.size() > 1) pick.putExtra(Intent.EXTRA_MIME_TYPES, types.toArray(new String[0]));
    a.pick(pick, files -> result.complete(p.isComplete() || files.length == 0 ? p.dismiss() : files.length == 1 ? p.confirm(a, files[0]) : p.confirm(a, files)));
    return result;
  }
  @Override public GeckoResult<PromptResponse> onSharePrompt(GeckoSession s, SharePrompt p) {
    if (tab != a.tab) return GeckoResult.fromValue(p.confirm(SharePrompt.Result.ABORT));
    String text = ((p.text == null ? "" : p.text) + "\n" + (p.uri == null ? "" : p.uri)).trim();
    a.startActivity(Intent.createChooser(new Intent(Intent.ACTION_SEND).setType("text/plain").putExtra(Intent.EXTRA_TEXT, text), null));
    return GeckoResult.fromValue(p.confirm(SharePrompt.Result.SUCCESS));
  }

  // ---------- permissions ----------
  @Override public void onAndroidPermissionsRequest(GeckoSession s, String[] names, Callback c) {
    List<String> want = new ArrayList<>();
    if (names != null) for (String n : names) {
      // Location is never given to pages, and the app does not hold it either.
      if (!n.equals(Manifest.permission.CAMERA) && !n.equals(Manifest.permission.RECORD_AUDIO)) { c.reject(); return; }
      want.add(n);
    }
    a.need(want.toArray(new String[0]), c::grant, () -> { c.reject(); a.say("Android has not given Symbiote Orbweaver that permission."); });
  }
  @Override public GeckoResult<Integer> onContentPermissionRequest(GeckoSession s, ContentPermission p) {
    String host = Address.host(p.uri);
    switch (p.permission) {
      case PERMISSION_AUTOPLAY_INAUDIBLE: case PERMISSION_PERSISTENT_STORAGE: return GeckoResult.fromValue(ContentPermission.VALUE_ALLOW);
      case PERMISSION_STORAGE_ACCESS: return yes(Address.host(p.thirdPartyOrigin) + " wants to use its sign-in here", "It is part of " + host + " and could then follow you on this site. Allow it if you are signing in with it.");
      case PERMISSION_MEDIA_KEY_SYSTEM_ACCESS: return yes(host + " wants to play protected video", "It uses copy protection built into this phone.");
      case PERMISSION_LOCAL_NETWORK_ACCESS: case PERMISSION_LOCAL_DEVICE_ACCESS: return yes(host + " wants to reach your own devices", "The page asks to talk to this phone or to devices on your home network or tailnet. Most sites have no reason to.");
      default: return GeckoResult.fromValue(ContentPermission.VALUE_DENY); // location, notifications, sound without a tap, VR
    }
  }
  private GeckoResult<Integer> yes(String title, String text) {
    if (tab != a.tab) return GeckoResult.fromValue(ContentPermission.VALUE_DENY);
    GeckoResult<Integer> result = new GeckoResult<>();
    a.panels.allow(title, text, ok -> result.complete(ok ? ContentPermission.VALUE_ALLOW : ContentPermission.VALUE_DENY));
    return result;
  }
  @Override public void onMediaPermissionRequest(GeckoSession s, String uri, MediaSource[] video, MediaSource[] audio, MediaCallback c) {
    MediaSource camera = null, microphone = null;
    // The front camera first: this is nearly always a call.
    if (video != null) for (MediaSource m : video) if (m.source == MediaSource.SOURCE_CAMERA && (camera == null || m.name != null && m.name.toLowerCase(Locale.ROOT).contains("front"))) camera = m;
    if (audio != null) for (MediaSource m : audio) if (m.source == MediaSource.SOURCE_MICROPHONE && microphone == null) microphone = m;
    if (tab != a.tab || camera == null && microphone == null) { c.reject(); return; }
    MediaSource v = camera, m = microphone;
    a.panels.allow(Address.host(uri) + " wants to use your " + (v == null ? "microphone" : m == null ? "camera" : "camera and microphone"), "The page can use it until you leave. It is asked again next time.", ok -> { if (ok) c.grant(v, m); else c.reject(); });
  }
}
