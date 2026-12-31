package com.starnetbroser.localbrowser;

import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;

/** Brings the Telegram replies and the 🏦 bank-notification reader back after the phone restarts
 * or the app is updated. */
public class TelegramBootReceiver extends BroadcastReceiver {

    @Override
    public void onReceive(Context context, Intent intent) {
        String action = intent == null ? null : intent.getAction();
        if (Intent.ACTION_BOOT_COMPLETED.equals(action) || Intent.ACTION_MY_PACKAGE_REPLACED.equals(action)) {
            TelegramReplyService.refresh(context);
            BankWatchService.refresh(context);
            // 📌 «خط الرصيد»: the last numbers again, until the app or its background page counts them.
            MoneyLineService.refresh(context);
            // 👁 the floating «كلاص», when he left it on
            FloatingAssistantService.refresh(context);
            // ⏰ the devices' reminders: alarms are lost on a restart.
            DeviceReminderReceiver.rescheduleAll(context);
            BankCheckReminder.schedule(context);
            // 🔄 An update can leave the notification reader unbound on some phones.
            if (Intent.ACTION_MY_PACKAGE_REPLACED.equals(action)) KastNotificationListener.forceRebind(context);
        }
    }
}
