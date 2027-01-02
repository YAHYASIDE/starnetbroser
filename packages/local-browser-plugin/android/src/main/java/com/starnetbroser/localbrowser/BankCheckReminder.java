package com.starnetbroser.localbrowser;

import android.app.AlarmManager;
import android.app.PendingIntent;
import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.os.Build;
import org.json.JSONObject;

/**
 * 🌙 «لم تفحص كشف بنكيلي اليوم» (his Dec 31 2026 choice «كل ليلة الساعة 9»): one notification with only the banks not checked today; none when all are.
 * Only on the phone with the icons (the main one). The hour and the banks come with the icons' numbers (state.check, lib/moneyLineRun.ts).
 */
public class BankCheckReminder extends BroadcastReceiver {

    private static final int REQUEST = 9121;

    @Override
    public void onReceive(Context context, Intent intent) {
        // ⛔ what vanished from the bank stays told until he looked at it
        VanishedMoney.tell(context, false);
        if (intent != null && VanishedMoney.ACTION_AGAIN.equals(intent.getAction())) return;
        String words = StatementCheck.reminder(check(context), MoneyLineService.checked(context), System.currentTimeMillis());
        if (words != null) AppEventNotifier.post(context, words, "/money");
        schedule(context);
    }

    private static JSONObject check(Context context) {
        return MoneyLineService.isWanted(context) ? MoneyLineService.state(context).optJSONObject("check") : null;
    }

    /** The next ring, or none (off, or not this phone). Safe to call at every change. */
    static void schedule(Context context) {
        AlarmManager alarms = (AlarmManager) context.getSystemService(Context.ALARM_SERVICE);
        if (alarms == null) return;
        int flags = PendingIntent.FLAG_UPDATE_CURRENT | (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M ? PendingIntent.FLAG_IMMUTABLE : 0);
        PendingIntent ring = PendingIntent.getBroadcast(context, REQUEST, new Intent(context, BankCheckReminder.class), flags);
        JSONObject check = check(context);
        int hour = check == null ? -1 : check.optInt("hour", -1);
        if (hour < 0 || hour > 23) {
            alarms.cancel(ring);
            return;
        }
        long at = StatementCheck.nextAt(System.currentTimeMillis(), hour);
        // a few minutes later is fine: no exact alarm for it
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) alarms.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, at, ring);
        else alarms.set(AlarmManager.RTC_WAKEUP, at, ring);
    }
}
