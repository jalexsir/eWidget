package io.github.jalexsir.ewidget.app.background

import android.app.AlarmManager
import android.app.PendingIntent
import android.content.Context
import android.content.Intent
import android.os.Build
import io.github.jalexsir.ewidget.app.App
import io.github.jalexsir.ewidget.core.schedule.NoticePlan
import io.github.jalexsir.ewidget.core.schedule.WakePlan
import io.github.jalexsir.ewidget.core.time.MINUTE

/** Один будильник на найближчу подію: межу стану, північ або нагадування. */
class AlarmScheduler(private val app: App) {
    private val manager = app.getSystemService(AlarmManager::class.java)

    val exactAllowed: Boolean get() = Build.VERSION.SDK_INT < 31 || manager.canScheduleExactAlarms()

    suspend fun schedule() {
        val settings = app.settings.get()
        val place = settings.place ?: return manager.cancel(intent(app))
        val now = System.currentTimeMillis()
        val state = app.schedule.load()
        val reminder = state?.takeIf { settings.reminders }
            ?.let { NoticePlan.reminders(place, it, settings.reminderMinutes, now - MINUTE) }
            ?.mapNotNull { it.at }?.filter { it > now }?.minOrNull()
        val at = minOf(WakePlan.next(state, app.alerts.load(), now), reminder ?: Long.MAX_VALUE)
        if (exactAllowed) {
            try {
                return manager.setExactAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, at, intent(app))
            } catch (_: SecurityException) {
                // Дозвіл щойно забрали: далі неточний будильник.
            }
        }
        manager.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, at, intent(app))
    }

    private fun intent(context: Context) = PendingIntent.getBroadcast(
        context, 0, Intent(context, WakeReceiver::class.java), PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT,
    )
}
