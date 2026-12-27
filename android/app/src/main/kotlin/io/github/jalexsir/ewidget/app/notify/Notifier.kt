package io.github.jalexsir.ewidget.app.notify

import android.Manifest
import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.net.Uri
import android.os.Build
import io.github.jalexsir.ewidget.app.MainActivity
import io.github.jalexsir.ewidget.app.R
import io.github.jalexsir.ewidget.app.data.Files
import io.github.jalexsir.ewidget.app.data.JsonStore
import io.github.jalexsir.ewidget.app.data.NoticeLog
import io.github.jalexsir.ewidget.app.data.Settings
import io.github.jalexsir.ewidget.app.update.UpdateChecker
import io.github.jalexsir.ewidget.core.place.Place
import io.github.jalexsir.ewidget.core.schedule.Notice
import io.github.jalexsir.ewidget.core.schedule.NoticePlan
import io.github.jalexsir.ewidget.core.schedule.ScheduleEvents
import io.github.jalexsir.ewidget.core.schedule.ScheduleState
import io.github.jalexsir.ewidget.core.time.MINUTE

class Notifier(private val context: Context, private val store: JsonStore) {
    private val manager = context.getSystemService(NotificationManager::class.java)

    fun createChannels() {
        fun channel(id: String, title: Int, importance: Int) = NotificationChannel(id, context.getString(title), importance)
        manager.createNotificationChannels(
            listOfNotNull(
                channel(SCHEDULE_SOUND, R.string.channel_schedule, NotificationManager.IMPORTANCE_DEFAULT),
                channel(SCHEDULE_SILENT, R.string.channel_schedule_silent, NotificationManager.IMPORTANCE_LOW),
                if (UpdateChecker.SUPPORTED) channel(UPDATES, R.string.channel_updates, NotificationManager.IMPORTANCE_LOW) else null,
            ),
        )
    }

    val allowed: Boolean
        get() = manager.areNotificationsEnabled() &&
            (Build.VERSION.SDK_INT < 33 || context.checkSelfPermission(Manifest.permission.POST_NOTIFICATIONS) == PackageManager.PERMISSION_GRANTED)

    fun isChannelBlocked(id: String): Boolean = manager.getNotificationChannel(id)?.importance == NotificationManager.IMPORTANCE_NONE

    /** Нагадування, час яких уже минув, для нового місця не потрібні. */
    suspend fun placeChanged(now: Long) {
        store.update(Files.NOTICES, NoticeLog.serializer()) { NoticeLog(since = now) }
    }

    /** Інший час або щойно ввімкнені нагадування не стосуються минулого. */
    suspend fun remindersChanged(now: Long) {
        store.update(Files.NOTICES, NoticeLog.serializer()) { (it ?: NoticeLog()).copy(since = now) }
    }

    fun update(version: String, url: String) {
        if (!allowed) return
        val open = PendingIntent.getActivity(context, 2, Intent(Intent.ACTION_VIEW, Uri.parse(url)), PendingIntent.FLAG_IMMUTABLE)
        val notification = Notification.Builder(context, UPDATES)
            .setSmallIcon(R.drawable.ic_bolt)
            .setColor(context.getColor(R.color.accent))
            .setContentTitle("Є нова версія eWidget")
            .setContentText("Версія $version. Торкніться, щоб завантажити")
            .setContentIntent(open)
            .setAutoCancel(true)
            .build()
        manager.notify(UPDATES, 1, notification)
    }

    suspend fun changes(settings: Settings, place: Place, state: ScheduleState, events: ScheduleEvents) {
        if (events == ScheduleEvents()) return
        val now = System.currentTimeMillis()
        // Після зміни графіка нагадування рахуються від цієї миті.
        store.update(Files.NOTICES, NoticeLog.serializer()) { (it ?: NoticeLog()).copy(since = now) }
        if (settings.scheduleNotices) NoticePlan.changes(place, state, events).forEach { show(it, settings, now) }
    }

    /** Нагадування перевіряється за чинним графіком саме в момент показу. */
    suspend fun dueReminders(settings: Settings, state: ScheduleState?) {
        val place = settings.place ?: return
        if (state == null || !settings.reminders) return
        val now = System.currentTimeMillis()
        val lead = settings.reminderMinutes * MINUTE
        val planned = NoticePlan.reminders(place, state, settings.reminderMinutes, now - lead)
        var due = emptyList<Notice>()
        // Показане записується до показу, щоб після збою не повторитися.
        val saved = store.update(Files.NOTICES, NoticeLog.serializer()) { old ->
            val log = old ?: NoticeLog(since = now)
            due = planned.filter { it.at!! <= now && it.at!! > log.since && it.id !in log.shown }
            log.copy(shown = log.shown.filter { id -> planned.any { it.id == id } } + due.map { it.id })
        }
        if (saved) due.forEach { show(it, settings, now) }
    }

    private fun show(notice: Notice, settings: Settings, now: Long) {
        if (!allowed) return
        val channel = if (NoticePlan.isQuiet(now, settings.quietFrom, settings.quietTo)) SCHEDULE_SILENT else SCHEDULE_SOUND
        val open = PendingIntent.getActivity(context, 0, Intent(context, MainActivity::class.java), PendingIntent.FLAG_IMMUTABLE)
        val notification = Notification.Builder(context, channel)
            .setSmallIcon(R.drawable.ic_bolt)
            .setColor(context.getColor(R.color.accent))
            .setContentTitle(notice.title)
            .setContentText(notice.body)
            .setStyle(Notification.BigTextStyle().bigText(notice.body))
            .setContentIntent(open)
            .setAutoCancel(true)
            .build()
        manager.notify(notice.id, 1, notification)
    }

    companion object {
        const val UPDATES = "updates"
        const val SCHEDULE_SOUND = "schedule-sound"
        const val SCHEDULE_SILENT = "schedule-silent"
    }
}
