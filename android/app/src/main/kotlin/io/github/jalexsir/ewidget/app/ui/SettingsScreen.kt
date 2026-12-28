package io.github.jalexsir.ewidget.app.ui

import android.content.Intent
import android.os.Build
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ColumnScope
import androidx.compose.foundation.layout.ExperimentalLayoutApi
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.WindowInsets
import androidx.compose.foundation.layout.WindowInsetsSides
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.only
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.safeDrawing
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.layout.windowInsetsPadding
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.selection.selectable
import androidx.compose.foundation.selection.toggleable
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.FilterChip
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.Switch
import androidx.compose.material3.SwitchDefaults
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.LocalUriHandler
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.lifecycle.compose.LifecycleResumeEffect
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import io.github.jalexsir.ewidget.app.App
import io.github.jalexsir.ewidget.app.BuildConfig
import io.github.jalexsir.ewidget.app.R
import io.github.jalexsir.ewidget.app.app
import io.github.jalexsir.ewidget.app.data.Settings
import io.github.jalexsir.ewidget.app.debug.SampleData
import io.github.jalexsir.ewidget.app.render.Palette
import io.github.jalexsir.ewidget.app.notify.AlertNotifier
import io.github.jalexsir.ewidget.app.notify.Notifier
import io.github.jalexsir.ewidget.app.push.PushStatus
import io.github.jalexsir.ewidget.core.alert.AlertLevel
import io.github.jalexsir.ewidget.core.place.where
import io.github.jalexsir.ewidget.core.time.KyivTime
import io.github.jalexsir.ewidget.core.time.clockAt
import java.util.Locale

private val COLORS = listOf(
    null to "Жовтий", "34C759" to "Зелений", "5AC8FA" to "Блакитний", "FF9F0A" to "Помаранчевий", "FF8FB1" to "Рожевий", "B9A5FF" to "Бузковий",
)

@OptIn(ExperimentalLayoutApi::class)
@Composable
fun SettingsScreen(model: MainViewModel, settings: Settings, onBack: () -> Unit) {
    val setup by model.setup.collectAsStateWithLifecycle()
    val preview by model.preview.collectAsStateWithLifecycle()
    val change = model::change
    Column(Modifier.fillMaxSize(), horizontalAlignment = Alignment.CenterHorizontally) {
        TitleHeader("Налаштування") {
            IconButton(onBack) { Icon(painterResource(R.drawable.ic_back), "Назад", tint = Color(LocalPalette.current.headerMain)) }
        }
        Column(
            Modifier.fillMaxSize().verticalScroll(rememberScrollState())
                .windowInsetsPadding(WindowInsets.safeDrawing.only(WindowInsetsSides.Horizontal + WindowInsetsSides.Bottom))
                .widthIn(max = CONTENT_WIDTH).padding(16.dp),
            verticalArrangement = Arrangement.spacedBy(16.dp),
        ) {
            Section("Місце") { PlaceForm(setup, model::type, model::pick, model::submit) }
            Section("Графік") {
                Toggle("Сповіщення про зміни", settings.scheduleNotices) { value -> change { it.copy(scheduleNotices = value) } }
                Toggle("Нагадування перед зміною", settings.reminders) { value -> change { it.copy(reminders = value) } }
                Stepper("За скільки хвилин", "${settings.reminderMinutes} хв", settings.reminders) { step ->
                    change { it.copy(reminderMinutes = it.reminderMinutes + 5 * step) }
                }
                Stepper("Без звуку з", hour(settings.quietFrom)) { step -> change { it.copy(quietFrom = (it.quietFrom + step).mod(24)) } }
                Stepper("Без звуку до", hour(settings.quietTo)) { step -> change { it.copy(quietTo = (it.quietTo + step).mod(24)) } }
                if (settings.quietFrom == settings.quietTo) Hint("Однакові години: звук є завжди")
            }
            Section("Тривоги") {
                if (BuildConfig.ALERT_NOTICES) {
                    Toggle("Сповіщення про тривогу", settings.alertNotices) { value -> change { it.copy(alertNotices = value) } }
                    Toggle("Звук тривоги", settings.alertSound, enabled = settings.alertNotices) { value -> change { it.copy(alertSound = value) } }
                }
                if (!BuildConfig.ALERT_NOTICES || !settings.alertNotices) Hint("На віджеті тривога може з'являтися із запізненням.")
                Hint("Застосунок не замінює офіційного оповіщення.")
            }
            Section("Вигляд") {
                FlowRow(horizontalArrangement = Arrangement.spacedBy(10.dp), verticalArrangement = Arrangement.spacedBy(10.dp)) {
                    for ((hex, name) in COLORS) Swatch(hex, name, settings.themeColor == hex) { change { it.copy(themeColor = hex) } }
                }
                Text("Перегляд тривоги на екрані графіка", Modifier.padding(top = 12.dp))
                FlowRow(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                    for ((level, name) in listOf(null to "Немає", AlertLevel.RED to "Ракетна", AlertLevel.YELLOW to "Дронова")) {
                        FilterChip(preview == level, { model.preview.value = level }, { Text(name) })
                    }
                }
            }
            StatusSection(model)
            if (SampleData.modes.isNotEmpty()) Section("Пробні дані (лише налагодження)") {
                var mode by remember { mutableIntStateOf(SampleData.mode) }
                FlowRow(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                    SampleData.modes.forEachIndexed { i, name -> FilterChip(mode == i, { mode = i; model.sample(i) }, { Text(name) }) }
                }
            }
        }
    }
}

private fun hour(value: Int) = String.format(Locale.ROOT, "%02d:00", value)

@Composable
private fun Section(title: String, content: @Composable ColumnScope.() -> Unit) = Card {
    Text(title, Modifier.padding(bottom = 8.dp).semantics { heading() }, style = MaterialTheme.typography.titleMedium, fontWeight = FontWeight.Bold)
    content()
}

@Composable
private fun Hint(text: String) = Text(text, style = MaterialTheme.typography.bodyMedium, color = MaterialTheme.colorScheme.onSurfaceVariant)

@Composable
private fun Toggle(title: String, value: Boolean, enabled: Boolean = true, onChange: (Boolean) -> Unit) = Row(
    Modifier.fillMaxWidth().heightIn(min = 52.dp).toggleable(value, enabled = enabled, role = Role.Switch, onValueChange = onChange),
    verticalAlignment = Alignment.CenterVertically,
) {
    Text(title, Modifier.weight(1f).padding(end = 12.dp))
    val palette = LocalPalette.current
    Switch(value, null, enabled = enabled, colors = SwitchDefaults.colors(checkedTrackColor = Color(palette.on), checkedThumbColor = Color(palette.headerMain)))
}

@Composable
private fun Stepper(title: String, value: String, enabled: Boolean = true, onStep: (Int) -> Unit) = Row(
    Modifier.fillMaxWidth().heightIn(min = 52.dp), verticalAlignment = Alignment.CenterVertically,
) {
    Text(title, Modifier.weight(1f), color = if (enabled) Color.Unspecified else MaterialTheme.colorScheme.outline)
    TextButton({ onStep(-1) }, Modifier.semantics { contentDescription = "$title: менше" }, enabled) { Text("−", style = MaterialTheme.typography.titleLarge) }
    Text(value, color = if (enabled) Color.Unspecified else MaterialTheme.colorScheme.outline)
    TextButton({ onStep(1) }, Modifier.semantics { contentDescription = "$title: більше" }, enabled) { Text("+", style = MaterialTheme.typography.titleLarge) }
}

@Composable
private fun Swatch(hex: String?, name: String, selected: Boolean, onSelect: () -> Unit) = Box(
    Modifier.size(48.dp).clip(CircleShape).selectable(selected, role = Role.RadioButton, onClick = onSelect).semantics { contentDescription = name }
        .border(if (selected) 3.dp else 0.dp, if (selected) MaterialTheme.colorScheme.onSurface else Color.Transparent, CircleShape)
        .padding(6.dp).background(Color(Palette.hex(hex ?: "FFD60A")), CircleShape),
)

@Composable
private fun StatusSection(model: MainViewModel) = Section("Стан") {
    val context = LocalContext.current
    val app = context.app
    val links = LocalUriHandler.current
    val update by model.update.collectAsStateWithLifecycle()
    var visit by remember { mutableIntStateOf(0) }
    LifecycleResumeEffect(Unit) { visit++; onPauseOrDispose {} }
    val notices = remember(visit) { app.notifier.allowed && !app.notifier.isChannelBlocked(Notifier.SCHEDULE_SOUND) }
    val exact = remember(visit) { app.alarms.exactAllowed }
    val restricted = remember(visit) { SystemScreens.isBackgroundRestricted(context) }
    Condition("Сповіщення дозволено", "Сповіщення вимкнено в системі", notices) { SystemScreens.notifications(context) }
    Condition("Точний час дозволено", "Точний час вимкнено: зміни можуть запізнюватися", exact) { SystemScreens.exactAlarms(context) }
    Condition("Робота у фоні дозволена", "Роботу у фоні обмежено: віджет не оновлюватиметься", !restricted) { SystemScreens.details(context) }
    if (BuildConfig.ALERT_NOTICES) {
        val push by app.topics.status.collectAsStateWithLifecycle()
        val blocked = remember(visit) { app.notifier.isChannelBlocked(AlertNotifier.SOUND) || app.notifier.isChannelBlocked(AlertNotifier.SILENT) }
        if (blocked) Condition("", "Сповіщення про тривогу вимкнено в системі", false) { SystemScreens.notifications(context) }
        Text(
            when (push) {
                PushStatus.WORKING -> "✓ Миттєві повідомлення про тривогу працюють"
                PushStatus.WAITING -> "⚠ Миттєві повідомлення ще не підключено. Спробуємо знову автоматично"
                PushStatus.UNAVAILABLE -> "⚠ Миттєві повідомлення недоступні: тривогу перевіряє сам телефон"
            },
            Modifier.padding(vertical = 10.dp),
        )
    }
    Hint("Версія ${BuildConfig.VERSION_NAME}")
    update?.let { release -> OutlinedButton({ links.openUri(release.url) }, Modifier.fillMaxWidth()) { Text("Є нова версія ${release.version}") } }
    OutlinedButton({
        val text = diagnosticsOf(app).text()
        context.startActivity(Intent.createChooser(Intent(Intent.ACTION_SEND).setType("text/plain").putExtra(Intent.EXTRA_TEXT, text), "Поділитися діагностикою"))
    }, Modifier.fillMaxWidth()) { Text("Поділитися діагностикою") }
}

@Composable
private fun Condition(good: String, bad: String, ok: Boolean, onFix: () -> Unit) = Row(
    Modifier.fillMaxWidth().heightIn(min = 44.dp), verticalAlignment = Alignment.CenterVertically,
) {
    Text(if (ok) "✓ $good" else "⚠ $bad", Modifier.weight(1f))
    if (!ok) TextButton(onFix) { Text("Виправити") }
}

private fun diagnosticsOf(app: App): Diagnostics {
    fun moment(ms: Long?) = ms?.let { "${KyivTime.parts(it).date.drop(5)} ${clockAt(it)}" }
    val schedule = app.schedule.state.value
    val alert = app.alerts.state.value
    return Diagnostics(
        version = "${BuildConfig.VERSION_NAME} (${BuildConfig.FLAVOR})",
        android = Build.VERSION.RELEASE,
        device = "${Build.MANUFACTURER} ${Build.MODEL}",
        city = app.settings.current?.place?.where?.title,
        scheduleCheckedAt = moment(schedule?.checkedAt),
        alertCheckedAt = moment(alert?.checkedAt),
        alertFailedAt = moment(alert?.lastFailureAt),
        push = app.topics.status.value.name,
        notifications = app.notifier.allowed,
        exactAlarms = app.alarms.exactAllowed,
        backgroundRestricted = SystemScreens.isBackgroundRestricted(app),
        widgets = app.widgets.count,
        fontScale = app.resources.configuration.fontScale,
    )
}
