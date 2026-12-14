package app.midas;

import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;

import org.json.JSONObject;

/** Wakes for a due reminder, a tap on a notification button, a restart or a clock change. */
public class AlarmReceiver extends BroadcastReceiver {
    @Override
    public void onReceive(Context c, Intent i) {
        Reminders.channels(c);
        if (Reminders.DONE.equals(i.getAction()) || Reminders.SNOOZE.equals(i.getAction())) {
            Reminders.act(c, i);
            return;
        }
        JSONObject aloud = Reminders.fire(c);
        if (aloud == null) return;
        PendingResult result = goAsync(); // Keeps the phone awake until the sentence is over.
        Speaker.say(c, aloud, result::finish);
    }
}