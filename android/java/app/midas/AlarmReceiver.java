package app.midas;

import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;

/** Wakes for a due reminder, a tap on a notification button, a restart or a clock change. */
public class AlarmReceiver extends BroadcastReceiver {
    @Override
    public void onReceive(Context c, Intent i) {
        Reminders.channels(c);
        if (Reminders.DONE.equals(i.getAction()) || Reminders.SNOOZE.equals(i.getAction())) Reminders.act(c, i);
        else Reminders.fire(c);
    }
}