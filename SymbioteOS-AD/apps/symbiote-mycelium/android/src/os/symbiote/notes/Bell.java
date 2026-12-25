package os.symbiote.notes;

import android.app.NotificationManager;
import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.widget.Toast;
import android.os.Handler;
import android.os.Looper;
import org.json.JSONArray;
import org.json.JSONObject;

/** The alarm, the phone's start, and the buttons on a notification. */
public class Bell extends BroadcastReceiver {
  static final String RING = "os.symbiote.notes.RING", DONE = "os.symbiote.notes.DONE", LATER = "os.symbiote.notes.LATER", SWIPED = "os.symbiote.notes.SWIPED";

  @Override public void onReceive(final Context c, final Intent intent) {
    final PendingResult wait = goAsync();
    new Thread(new Runnable() {
      @Override public void run() {
        try { act(c, intent); } catch (final Exception e) {
          new Handler(Looper.getMainLooper()).post(new Runnable() { @Override public void run() { Toast.makeText(c, "Symbiote Mycelium: " + (e.getMessage() == null ? e.toString() : e.getMessage()), Toast.LENGTH_LONG).show(); } });
        } finally { if (wait != null) wait.finish(); }
      }
    }).start();
  }

  static void act(Context c, Intent intent) throws Exception {
    String action = String.valueOf(intent.getAction());
    if (action.equals(DONE) || action.equals(LATER) || action.equals(SWIPED)) {
      JSONObject item = new JSONObject(intent.getStringExtra("item"));
      String key = Due.key(item);
      if (action.equals(SWIPED)) { if (Phone.state(c).optBoolean("keep", true)) Phone.notify(c, item, true); return; }
      if (action.equals(DONE)) {
        String v = item.getString("v");
        Vaults vaults = Phone.vaults(c);
        vaults.done(v, item.getString("path"), System.currentTimeMillis());
        JSONArray fresh = vaults.reminders(v);
        synchronized (Phone.class) { Due.replace(Phone.state(c), v, fresh); }
      } else synchronized (Phone.class) {
        JSONObject state = Phone.state(c);
        Due.snooze(state, key, System.currentTimeMillis() + Phone.HOUR);
        // An event leaves the page's list once it has passed, so the one put off is kept here by name.
        boolean there = false;
        JSONArray list = state.optJSONArray("list");
        if (list == null) state.put("list", list = new JSONArray());
        for (int i = 0; i < list.length(); i++) there |= Due.key(list.getJSONObject(i)).equals(key);
        if (!there) list.put(item);
      }
      c.getSystemService(NotificationManager.class).cancel(key, 1);
    } else {
      // After a restart Android has dropped every notification, so the ones that wait come back.
      if (action.equals(Intent.ACTION_BOOT_COMPLETED)) synchronized (Phone.class) {
        JSONArray list = Phone.state(c).optJSONArray("list");
        for (int i = 0; list != null && i < list.length(); i++) if (Due.isNote(list.getJSONObject(i))) Due.part(Phone.state(c), "told").remove(Due.key(list.getJSONObject(i)));
      }
      Phone.rescan(c); // the note may have changed since the alarm was set
    }
    Phone.turn(c);
  }
}
