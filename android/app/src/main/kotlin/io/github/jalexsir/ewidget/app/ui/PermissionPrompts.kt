package io.github.jalexsir.ewidget.app.ui

import android.Manifest
import android.app.ActivityManager
import android.content.ActivityNotFoundException
import android.content.Context
import android.content.Intent
import android.net.Uri
import android.os.Build
import android.provider.Settings.ACTION_APPLICATION_DETAILS_SETTINGS
import android.provider.Settings.ACTION_APP_NOTIFICATION_SETTINGS
import android.provider.Settings.ACTION_REQUEST_SCHEDULE_EXACT_ALARM
import android.provider.Settings.EXTRA_APP_PACKAGE
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.ui.platform.LocalContext
import io.github.jalexsir.ewidget.app.app
import io.github.jalexsir.ewidget.app.data.Settings

object SystemScreens {
    fun notifications(context: Context) = open(context, Intent(ACTION_APP_NOTIFICATION_SETTINGS).putExtra(EXTRA_APP_PACKAGE, context.packageName))

    fun exactAlarms(context: Context) {
        if (Build.VERSION.SDK_INT >= 31) open(context, Intent(ACTION_REQUEST_SCHEDULE_EXACT_ALARM, Uri.parse("package:${context.packageName}")))
    }

    fun details(context: Context) = open(context, Intent(ACTION_APPLICATION_DETAILS_SETTINGS, Uri.parse("package:${context.packageName}")))

    fun isBackgroundRestricted(context: Context): Boolean =
        Build.VERSION.SDK_INT >= 28 && context.getSystemService(ActivityManager::class.java).isBackgroundRestricted

    private fun open(context: Context, intent: Intent) {
        try {
            context.startActivity(intent)
        } catch (_: ActivityNotFoundException) {
            if (intent.action != ACTION_APPLICATION_DETAILS_SETTINGS) details(context)
        }
    }
}

/** Після першого показу графіка: спершу сповіщення, потім точний час. Кожне пропонується один раз. */
@Composable
fun PermissionPrompts(settings: Settings, change: ((Settings) -> Settings) -> Unit) {
    val context = LocalContext.current
    val request = rememberLauncherForActivityResult(ActivityResultContracts.RequestPermission()) {}
    val askNotices = Build.VERSION.SDK_INT >= 33 && !settings.noticesAsked && !context.app.notifier.allowed
    val askExact = !settings.exactAlarmAsked && !context.app.alarms.exactAllowed
    if (askNotices) Prompt(
        "Сповіщення про графік",
        "Повідомимо, коли графік зміниться, і нагадаємо перед вимкненням і поверненням світла.",
        onLater = { change { it.copy(noticesAsked = true) } },
    ) {
        change { it.copy(noticesAsked = true) }
        if (Build.VERSION.SDK_INT >= 33) request.launch(Manifest.permission.POST_NOTIFICATIONS)
    } else if (askExact) Prompt(
        "Точний час",
        "Щоб віджет і нагадування змінювалися вчасно, увімкніть для eWidget «Будильники й нагадування». Без цього вони можуть запізнитися до години.",
        onLater = { change { it.copy(exactAlarmAsked = true) } },
    ) {
        change { it.copy(exactAlarmAsked = true) }
        SystemScreens.exactAlarms(context)
    }
}

@Composable
private fun Prompt(title: String, text: String, onLater: () -> Unit, onAgree: () -> Unit) = AlertDialog(
    onDismissRequest = onLater,
    title = { Text(title) },
    text = { Text(text) },
    confirmButton = { TextButton(onAgree) { Text("Дозволити") } },
    dismissButton = { TextButton(onLater) { Text("Не зараз") } },
)
