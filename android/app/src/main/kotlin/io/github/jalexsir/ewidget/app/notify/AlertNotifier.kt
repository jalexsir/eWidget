package io.github.jalexsir.ewidget.app.notify

import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.ContentResolver
import android.content.Context
import android.content.Intent
import android.media.AudioAttributes
import android.net.Uri
import io.github.jalexsir.ewidget.app.BuildConfig
import io.github.jalexsir.ewidget.app.MainActivity
import io.github.jalexsir.ewidget.app.R
import io.github.jalexsir.ewidget.app.data.Settings
import io.github.jalexsir.ewidget.core.alert.AlertDecision
import io.github.jalexsir.ewidget.core.alert.AlertLevel
import io.github.jalexsir.ewidget.core.place.City
import io.github.jalexsir.ewidget.core.time.clockAt
import io.github.jalexsir.ewidget.core.view.ViewBuilder

/** Тривога, зміна рівня й відбій замінюють одне одного. Тихі години їх не стосуються. */
class AlertNotifier(private val context: Context) {
    private val manager = context.getSystemService(NotificationManager::class.java)

    fun createChannels() {
        if (!BuildConfig.ALERT_NOTICES) return
        manager.createNotificationChannels(
            listOf(
                channel(SOUND, R.string.channel_alert, "alert"),
                channel(CLEAR_SOUND, R.string.channel_alert_clear, "alert_clear"),
                channel(SILENT, R.string.channel_alert_silent, null),
            ),
        )
    }

    // «Не турбувати» не обходимо, тому це звичайний звук сповіщення, а не будильник.
    private fun channel(id: String, title: Int, sound: String?) =
        NotificationChannel(id, context.getString(title), NotificationManager.IMPORTANCE_HIGH).apply {
            val attributes = AudioAttributes.Builder().setUsage(AudioAttributes.USAGE_NOTIFICATION_EVENT)
                .setContentType(AudioAttributes.CONTENT_TYPE_SONIFICATION).build()
            // Назва, а не номер ресурсу: номери змінюються з кожною збіркою, а канал лишається.
            val uri = sound?.let { Uri.parse("${ContentResolver.SCHEME_ANDROID_RESOURCE}://${context.packageName}/raw/$it") }
            setSound(uri, if (uri == null) null else attributes)
            enableVibration(sound != null)
        }

    fun show(decision: AlertDecision, settings: Settings) {
        val state = decision.state
        val clear = state.level == AlertLevel.NONE
        if (decision.notice == null) {
            // Без сповіщення про відбій стара тривога в шторці вводила б в оману.
            if (clear) cancel()
            return
        }
        val city = City.byCode(state.city).title
        val title = if (clear) "Відбій тривоги" else ViewBuilder.alertTitle(state.level)
        val channel = if (!settings.alertSound) SILENT else if (clear) CLEAR_SOUND else SOUND
        val open = PendingIntent.getActivity(context, 0, Intent(context, MainActivity::class.java), PendingIntent.FLAG_IMMUTABLE)
        val notification = Notification.Builder(context, channel)
            .setSmallIcon(R.drawable.ic_bolt)
            .setColor(context.getColor(if (state.level == AlertLevel.RED) R.color.danger else R.color.accent))
            .setCategory(Notification.CATEGORY_EVENT)
            .setVisibility(Notification.VISIBILITY_PUBLIC)
            .setContentTitle("$title · $city")
            .setContentText(if (clear) "О ${clockAt(state.since)}" else "Оголошено о ${clockAt(state.since)}")
            .setWhen(state.since)
            .setShowWhen(true)
            .setContentIntent(open)
            .setAutoCancel(true)
            .build()
        manager.notify(TAG, 1, notification)
    }

    fun cancel() = manager.cancel(TAG, 1)

    companion object {
        const val SOUND = "alert-sound"
        const val CLEAR_SOUND = "alert-clear-sound"
        const val SILENT = "alert-silent"
        private const val TAG = "alert"
    }
}
