package app.midas;

import android.app.AlarmManager;
import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.os.Build;

import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

/**
 * The page hands over the next week of reminders. One alarm is set at a time, for the next one due,
 * so they arrive while the app is closed. What the person taps on a notification is kept until the
 * page opens again and takes it.
 */
final class Reminders {
    static final String FIRE = "app.midas.FIRE", DONE = "app.midas.DONE", SNOOZE = "app.midas.SNOOZE";
    private static final long SNOOZE_MS = 10 * 60_000L, TOO_OLD_MS = 6 * 3600_000L;

    private Reminders() { }

    private static SharedPreferences prefs(Context c) {
        return c.getSharedPreferences("reminders", Context.MODE_PRIVATE);
    }

    private static JSONArray array(String s) {
        try {
            return new JSONArray(s);
        } catch (JSONException e) {
            return new JSONArray();
        }
    }

    static void channels(Context c) {
        NotificationManager m = (NotificationManager) c.getSystemService(Context.NOTIFICATION_SERVICE);
        m.createNotificationChannel(new NotificationChannel("reminders", c.getString(R.string.channel_reminders), NotificationManager.IMPORTANCE_HIGH));
        m.createNotificationChannel(new NotificationChannel("scold", c.getString(R.string.channel_scold), NotificationManager.IMPORTANCE_HIGH));
    }

    static synchronized void save(Context c, String plan, String done, String snooze) {
        prefs(c).edit().putString("plan", array(plan).toString()).putString("done", done).putString("snooze", snooze).apply();
        setNext(c);
    }

    static synchronized String takeActions(Context c) {
        String a = prefs(c).getString("actions", "[]");
        prefs(c).edit().remove("actions").apply();
        return a;
    }

    private static PendingIntent alarm(Context c) {
        return PendingIntent.getBroadcast(c, 0, new Intent(c, AlarmReceiver.class).setAction(FIRE),
                PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
    }

    static synchronized void setNext(Context c) {
        JSONArray plan = array(prefs(c).getString("plan", "[]"));
        long next = Long.MAX_VALUE;
        for (int i = 0; i < plan.length(); i++) {
            JSONObject o = plan.optJSONObject(i);
            if (o != null) next = Math.min(next, o.optLong("at", Long.MAX_VALUE));
        }
        AlarmManager m = (AlarmManager) c.getSystemService(Context.ALARM_SERVICE);
        if (next == Long.MAX_VALUE) {
            m.cancel(alarm(c));
            return;
        }
        if (Build.VERSION.SDK_INT < 31 || m.canScheduleExactAlarms())
            m.setExactAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, next, alarm(c));
        else m.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, next, alarm(c));
    }

    /** Shows everything that is due, sets the alarm for the next one, and returns the reminder to say out loud, if any. */
    static synchronized JSONObject fire(Context c) {
        long now = System.currentTimeMillis();
        JSONArray plan = array(prefs(c).getString("plan", "[]")), left = new JSONArray();
        JSONObject scolding = null, aloud = null;
        for (int i = 0; i < plan.length(); i++) {
            JSONObject o = plan.optJSONObject(i);
            if (o == null) continue;
            long at = o.optLong("at");
            if (at > now + 1000) left.put(o);
            else if (now - at > TOO_OLD_MS) continue;
            else if (o.optBoolean("scold")) scolding = o; // After a missed stretch, one scolding is enough.
            else if (show(c, o, now)) aloud = o;
        }
        if (scolding != null && show(c, scolding, now) && aloud == null) aloud = scolding;
        prefs(c).edit().putString("plan", left.toString()).apply();
        setNext(c);
        return aloud != null && aloud.has("say") ? aloud : null;
    }

    /** True when the person already finished or postponed this item from a notification. */
    private static boolean settled(JSONArray actions, String id, long now) {
        for (int i = actions.length() - 1; i >= 0; i--) {
            JSONObject a = actions.optJSONObject(i);
            JSONArray ids = a == null ? null : a.optJSONArray("ids");
            for (int k = 0; ids != null && k < ids.length(); k++)
                if (id.equals(ids.optString(k))) return "done".equals(a.optString("act")) || a.optLong("until") > now + 1000;
        }
        return false;
    }

    /** Returns true when the reminder was shown as it was written. */
    private static boolean show(Context c, JSONObject o, long now) {
        // With the app open in front, the page shows its own pop-up.
        if (MainActivity.visible) return false;
        JSONArray ids = o.optJSONArray("ids"), names = o.optJSONArray("names"), keep = new JSONArray();
        JSONArray actions = array(prefs(c).getString("actions", "[]"));
        StringBuilder rest = new StringBuilder();
        int count = ids == null ? 0 : ids.length();
        for (int i = 0; i < count; i++) {
            if (settled(actions, ids.optString(i), now)) continue;
            keep.put(ids.optString(i));
            rest.append(rest.length() > 0 ? ", " : "").append(names == null ? "" : names.optString(i));
        }
        if (count > 0 && keep.length() == 0) return false;
        String body = keep.length() == count ? o.optString("body") : rest.toString();
        boolean scold = o.optBoolean("scold");
        String key = count > 0 && !scold ? ids.optString(0) : o.optString("key");
        int id = scold ? 1 : key.hashCode() | 2;

        PendingIntent open = PendingIntent.getActivity(c, 0, new Intent(c, MainActivity.class).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK), PendingIntent.FLAG_IMMUTABLE);
        Notification.Builder b = new Notification.Builder(c, scold ? "scold" : "reminders")
                .setSmallIcon(R.drawable.ic_stat)
                .setColor(0xFFC98A0A)
                .setContentTitle(o.optString("title"))
                .setContentText(body)
                .setStyle(new Notification.BigTextStyle().bigText(body))
                .setCategory(Notification.CATEGORY_REMINDER)
                .setContentIntent(open)
                .setAutoCancel(true);
        if (keep.length() > 0) {
            b.addAction(button(c, DONE, prefs(c).getString("done", "Done"), id, keep, o));
            b.addAction(button(c, SNOOZE, prefs(c).getString("snooze", "Later"), id, keep, o));
        }
        ((NotificationManager) c.getSystemService(Context.NOTIFICATION_SERVICE)).notify(id, b.build());
        return keep.length() == count;
    }

    private static Notification.Action button(Context c, String act, String label, int id, JSONArray ids, JSONObject o) {
        Intent i = new Intent(c, AlarmReceiver.class).setAction(act).putExtra("id", id).putExtra("ids", ids.toString()).putExtra("item", o.toString());
        PendingIntent p = PendingIntent.getBroadcast(c, id * 2 + (act.equals(DONE) ? 0 : 1), i, PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
        return new Notification.Action.Builder(null, label, p).build();
    }

    /** Done finishes the first item, the one the text is about. Snooze postpones all of them. */
    static synchronized void act(Context c, Intent i) {
        ((NotificationManager) c.getSystemService(Context.NOTIFICATION_SERVICE)).cancel(i.getIntExtra("id", 0));
        boolean done = DONE.equals(i.getAction());
        JSONArray ids = array(i.getStringExtra("ids")), actions = array(prefs(c).getString("actions", "[]"));
        try {
            long until = System.currentTimeMillis() + SNOOZE_MS;
            JSONArray hit = done ? new JSONArray().put(ids.optString(0)) : ids;
            actions.put(new JSONObject().put("act", done ? "done" : "snooze").put("ids", hit).put("until", done ? 0 : until));
            SharedPreferences.Editor e = prefs(c).edit().putString("actions", actions.toString());
            if (!done) {
                JSONArray plan = array(prefs(c).getString("plan", "[]"));
                plan.put(new JSONObject(i.getStringExtra("item")).put("at", until));
                e.putString("plan", plan.toString());
            }
            e.apply();
        } catch (JSONException ignored) {
        }
        setNext(c);
    }
}
