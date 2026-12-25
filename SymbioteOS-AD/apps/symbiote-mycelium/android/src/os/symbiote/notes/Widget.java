package os.symbiote.notes;

import android.appwidget.AppWidgetManager;
import android.appwidget.AppWidgetProvider;
import android.content.Context;
import android.text.format.DateUtils;
import android.view.View;
import android.widget.RemoteViews;
import java.util.ArrayList;
import java.util.Collections;
import java.util.Comparator;
import java.util.List;
import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

/** Home screen widget: a new note, a checklist, the daily brief, and what comes next. */
public class Widget extends AppWidgetProvider {
  private static final int[] LINES = {R.id.line1, R.id.line2, R.id.line3};

  @Override public void onUpdate(Context c, AppWidgetManager m, int[] ids) {
    try { m.updateAppWidget(ids, draw(c)); } catch (JSONException e) { /* keeps the layout as it is */ }
  }
  static RemoteViews draw(Context c) throws JSONException {
    RemoteViews out = new RemoteViews(c.getPackageName(), R.layout.widget);
    out.setOnClickPendingIntent(R.id.brief, Phone.open(c, "widget-today", new JSONObject().put("view", "today")));
    out.setOnClickPendingIntent(R.id.note, Phone.open(c, "widget-note", new JSONObject().put("make", "note")));
    out.setOnClickPendingIntent(R.id.check, Phone.open(c, "widget-check", new JSONObject().put("make", "checklist")));
    List<JSONObject> next = next(Phone.state(c).optJSONArray("list"), System.currentTimeMillis());
    for (int i = 0; i < LINES.length; i++) {
      out.setViewVisibility(LINES[i], i < next.size() || i == 0 ? View.VISIBLE : View.GONE);
      if (i >= next.size()) { if (i == 0) out.setTextViewText(LINES[0], "Nothing planned"); continue; }
      JSONObject item = next.get(i);
      long at = item.getLong("at");
      out.setTextViewText(LINES[i], DateUtils.formatDateTime(c, at, DateUtils.FORMAT_SHOW_TIME | (DateUtils.isToday(at) ? 0 : DateUtils.FORMAT_SHOW_DATE | DateUtils.FORMAT_ABBREV_ALL)) + "  " + item.optString("title"));
      out.setTextColor(LINES[i], item.optString("v").equals("work") ? 0xFFF7C98A : 0xFFF2A6A6);
      out.setOnClickPendingIntent(LINES[i], Phone.open(c, "widget-line" + i, Due.isNote(item) ? new JSONObject().put("v", item.getString("v")).put("path", item.getString("path")) : new JSONObject().put("v", item.getString("v")).put("view", "calendar")));
    }
    return out;
  }
  /** Reminders that wait come first, then what is ahead. */
  static List<JSONObject> next(JSONArray list, long now) throws JSONException {
    List<JSONObject> out = new ArrayList<JSONObject>();
    for (int i = 0; list != null && i < list.length(); i++) { JSONObject o = list.getJSONObject(i); if (!o.optString("kind").equals("brief") && (Due.isNote(o) || o.getLong("at") > now)) out.add(o); }
    Collections.sort(out, new Comparator<JSONObject>() { @Override public int compare(JSONObject a, JSONObject b) { return Long.compare(a.optLong("at"), b.optLong("at")); } });
    return out.subList(0, Math.min(3, out.size()));
  }
}
