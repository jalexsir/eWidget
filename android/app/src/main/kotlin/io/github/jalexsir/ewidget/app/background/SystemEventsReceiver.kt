package io.github.jalexsir.ewidget.app.background

import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import io.github.jalexsir.ewidget.app.app
import kotlinx.coroutines.launch

/** Спрацював власний будильник. */
class WakeReceiver : BroadcastReceiver() {
    override fun onReceive(context: Context, intent: Intent) = wake(context)
}

/** Система скасувала будильники або змінила час: усе планується наново. */
class SystemEventsReceiver : BroadcastReceiver() {
    override fun onReceive(context: Context, intent: Intent) {
        if (intent.action in ACTIONS) wake(context)
    }

    private companion object {
        val ACTIONS = setOf(
            Intent.ACTION_BOOT_COMPLETED,
            Intent.ACTION_MY_PACKAGE_REPLACED,
            Intent.ACTION_TIME_CHANGED,
            Intent.ACTION_TIMEZONE_CHANGED,
            "android.app.action.SCHEDULE_EXACT_ALARM_PERMISSION_STATE_CHANGED",
        )
    }
}

private fun BroadcastReceiver.wake(context: Context) {
    val pending = goAsync()
    context.app.scope.launch {
        try {
            context.app.refresher.wake()
        } finally {
            pending.finish()
        }
    }
}
