package io.github.jalexsir.ewidget.app.ui

import androidx.compose.animation.AnimatedContent
import androidx.compose.animation.animateColorAsState
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ExperimentalLayoutApi
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.WindowInsets
import androidx.compose.foundation.layout.WindowInsetsSides
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.only
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.safeDrawing
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.layout.windowInsetsPadding
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.text.BasicText
import androidx.compose.foundation.text.TextAutoSize
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.material3.pulltorefresh.PullToRefreshBox
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.platform.LocalUriHandler
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.semantics.clearAndSetSemantics
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.SpanStyle
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.buildAnnotatedString
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.text.style.TextDecoration
import androidx.compose.ui.text.withStyle
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import io.github.jalexsir.ewidget.app.R
import io.github.jalexsir.ewidget.app.render.IconRenderer
import io.github.jalexsir.ewidget.app.render.OrnamentRenderer
import io.github.jalexsir.ewidget.app.render.Painter
import io.github.jalexsir.ewidget.app.render.TimelineRenderer
import io.github.jalexsir.ewidget.core.place.where
import io.github.jalexsir.ewidget.core.schedule.Power
import io.github.jalexsir.ewidget.core.schedule.periodsOf
import io.github.jalexsir.ewidget.core.time.clock
import io.github.jalexsir.ewidget.core.time.hoursText
import io.github.jalexsir.ewidget.core.view.AlertView
import io.github.jalexsir.ewidget.core.view.ChartRow
import io.github.jalexsir.ewidget.core.view.Content
import io.github.jalexsir.ewidget.core.view.ViewState

@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun ScheduleScreen(
    content: Content,
    refreshing: Boolean,
    verify: Boolean,
    alertNotice: String?,
    onRefresh: () -> Unit,
    onVerified: () -> Unit,
    onSettings: () -> Unit,
) {
    PullToRefreshBox(refreshing, onRefresh, Modifier.fillMaxSize()) {
        Column(Modifier.fillMaxSize().verticalScroll(rememberScrollState()), horizontalAlignment = Alignment.CenterHorizontally) {
            when (content) {
                is Content.Schedule -> ScheduleHeader(content, onSettings)
                else -> Header { TitleRow("eWidget", onSettings) }
            }
            Column(
                Modifier.windowInsetsPadding(WindowInsets.safeDrawing.only(WindowInsetsSides.Horizontal + WindowInsetsSides.Bottom))
                    .widthIn(max = CONTENT_WIDTH).fillMaxWidth().padding(16.dp),
                verticalArrangement = Arrangement.spacedBy(16.dp),
            ) {
                when (content) {
                    is Content.Schedule -> {
                        content.view.alert?.let { AlertCard(it) }
                        alertNotice?.let { Text(it, style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.onSurfaceVariant) }
                        if (verify) VerifyCard(content, onVerified)
                        Main(content.view, content.place.id.hashCode())
                        Chart(content.view)
                        if (!content.view.emergency) Outages(content.view.rows)
                    }
                    is Content.Message -> {
                        content.alert?.let { AlertCard(it) }
                        Card {
                            Text(content.title, style = MaterialTheme.typography.titleLarge, fontWeight = FontWeight.Bold)
                            Text(content.details, Modifier.padding(top = 4.dp), color = MaterialTheme.colorScheme.onSurfaceVariant)
                            TextButton(onRefresh, Modifier.padding(top = 8.dp), enabled = !refreshing) { Text("Перевірити ще раз") }
                        }
                    }
                    Content.NoPlace -> Unit
                }
            }
        }
    }
}

@Composable
private fun TitleRow(title: String, onSettings: () -> Unit) = Row(verticalAlignment = Alignment.CenterVertically) {
    val ink = Color(LocalPalette.current.headerMain)
    Text(title, Modifier.weight(1f).semantics { heading() }, color = ink, style = MaterialTheme.typography.headlineSmall, fontWeight = FontWeight.Bold)
    IconButton(onSettings) { Icon(painterResource(R.drawable.ic_settings), "Налаштування", tint = ink) }
}

@OptIn(ExperimentalLayoutApi::class)
@Composable
private fun ScheduleHeader(content: Content.Schedule, onSettings: () -> Unit) = Header {
    val palette = LocalPalette.current
    val view = content.view
    val main = Color(palette.headerMain)
    val second = Color(palette.headerSecond)
    TitleRow(content.place.where.title, onSettings)
    Text(content.place.where.caption(content.place, content.group), color = second, style = MaterialTheme.typography.bodyLarge)
    FlowRow(
        Modifier.fillMaxWidth().padding(top = 12.dp, end = 12.dp),
        horizontalArrangement = Arrangement.SpaceBetween, itemVerticalAlignment = Alignment.CenterVertically,
    ) {
        Row(verticalAlignment = Alignment.CenterVertically) {
            val led by animateColorAsState(Color(palette.status(view.status.color)), label = "стан")
            Drawing(Modifier.size(24.dp)) { painter, width, height ->
                IconRenderer(painter).led(width / 2, height / 2, 20f, android.graphics.Color.argb(255, (led.red * 255).toInt(), (led.green * 255).toInt(), (led.blue * 255).toInt()))
            }
            Drawing(Modifier.size(28.dp)) { painter, width, height ->
                IconRenderer(painter).status(view.status.icon, width / 2, height / 2, 1f, palette.headerStatus)
            }
            Text(view.status.text, color = Color(palette.headerStatus), style = MaterialTheme.typography.titleLarge, fontWeight = FontWeight.Bold)
        }
        Column(horizontalAlignment = Alignment.End) {
            Row {
                Text(view.total.replace(":", ": "), color = main, style = MaterialTheme.typography.bodyLarge, fontWeight = FontWeight.Bold, modifier = Modifier.alignByBaseline())
                view.oldTotal?.let {
                    Text(it, Modifier.alignByBaseline().padding(start = 6.dp).semantics { contentDescription = "було $it" }, color = second, style = MaterialTheme.typography.bodySmall, textDecoration = TextDecoration.LineThrough)
                }
            }
            Text(
                listOf(view.second.replace("Завтра:", "Завтра: "), "Перевірено ${view.checkedAt}").filter { it.isNotBlank() && it != view.alert?.checked }.joinToString(" · "),
                color = second, style = MaterialTheme.typography.bodySmall,
            )
        }
    }
}

@Composable
private fun AlertCard(alert: AlertView) = Card(Modifier.semantics(mergeDescendants = true) {}) {
    Row(verticalAlignment = Alignment.CenterVertically) {
        Drawing(Modifier.size(48.dp)) { painter, width, height -> IconRenderer(painter).badge(alert.level, width / 2, height / 2, 44f) }
        Column(Modifier.padding(start = 14.dp)) {
            Text(alert.title, style = MaterialTheme.typography.titleLarge, fontWeight = FontWeight.Bold)
            Text(listOfNotNull(alert.announced, alert.checked).joinToString(" · "), color = MaterialTheme.colorScheme.onSurfaceVariant)
        }
    }
}

@Composable
private fun VerifyCard(content: Content.Schedule, onVerified: () -> Unit) = Card {
    val links = LocalUriHandler.current
    val city = content.place.where
    val site = city.site.removePrefix("https://").substringBefore("/")
    Text("Звірте: ${city.caption(content.place, content.group)}", fontWeight = FontWeight.Bold)
    Text("Порівняйте з даними на $site, щоб графік був саме ваш.", color = MaterialTheme.colorScheme.onSurfaceVariant)
    Row(Modifier.padding(top = 4.dp)) {
        TextButton({ links.openUri(city.site) }) { Text("Відкрити сайт") }
        TextButton(onVerified) { Text("Усе правильно") }
    }
}

@Composable
private fun Main(view: ViewState, seed: Int) {
    val palette = LocalPalette.current
    Column(Modifier.fillMaxWidth(), horizontalAlignment = Alignment.CenterHorizontally) {
        Text(
            buildAnnotatedString {
                for (part in view.headline) if (part.bold) withStyle(SpanStyle(fontWeight = FontWeight.Bold)) { append(part.text) } else append(part.text)
            },
            style = MaterialTheme.typography.titleMedium, fontWeight = FontWeight.Normal, textAlign = TextAlign.Center, color = MaterialTheme.colorScheme.onSurfaceVariant,
        )
        val color = view.alert?.let { palette.danger(it.level) } ?: palette.main
        AnimatedContent(view.range to view.emergency, label = "період") { (range, emergency) ->
            Column(Modifier.fillMaxWidth(), horizontalAlignment = Alignment.CenterHorizontally) {
                when {
                    emergency -> BigText("Екстрені відключення", color, 34f)
                    range != null -> {
                        BigText("${range.from} — ${range.to}", color, 48f)
                        Text(range.length.trim('(', ')'), style = MaterialTheme.typography.titleMedium, color = MaterialTheme.colorScheme.onSurfaceVariant)
                    }
                    else -> Drawing(Modifier.fillMaxWidth().height(72.dp).padding(top = 8.dp)) { painter, width, _ ->
                        OrnamentRenderer(painter, palette).draw(width / 2, 4f, minOf(11f, width / OrnamentRenderer.COLUMNS), seed)
                    }
                }
            }
        }
        view.then?.let { Text(it, Modifier.padding(top = 6.dp), textAlign = TextAlign.Center, color = MaterialTheme.colorScheme.onSurfaceVariant) }
    }
}

@Composable
private fun BigText(text: String, color: Int, size: Float) = BasicText(
    text, Modifier.fillMaxWidth().padding(vertical = 4.dp),
    style = TextStyle(color = Color(color), fontWeight = FontWeight.Bold, textAlign = TextAlign.Center),
    maxLines = 1, autoSize = TextAutoSize.StepBased(16.sp, size.sp),
)

@Composable
private fun Chart(view: ViewState) = Card(Modifier.padding(0.dp)) {
    val palette = LocalPalette.current
    val scale = LocalDensity.current.fontScale.coerceIn(1f, 1.5f) * 1.15f
    fun renderer(painter: Painter) = TimelineRenderer(painter, palette, cube = 16f, text = scale)
    val height = TimelineRenderer(PLAIN, palette, cube = 16f, text = scale).height(view.rows.size)
    Drawing(
        Modifier.fillMaxWidth().height(height.dp).clearAndSetSemantics { contentDescription = "Шкала доби. " + describe(view) },
    ) { painter, width, _ -> renderer(painter).draw(view, 0f, 0f, width) }
}

private val PLAIN = Painter(android.graphics.Canvas())

private fun describe(view: ViewState): String = if (view.emergency) "Графіки не діють" else view.rows.joinToString(". ") { row ->
    val outages = periodsOf(row.cells).filter { it.state != Power.ON }
    "${row.name ?: "Сьогодні"}: " + if (outages.isEmpty()) "без відключень" else outages.joinToString { "${clock(it.start)} — ${clock(it.end)}" }
}

@Composable
private fun Outages(rows: List<ChartRow>) {
    for (row in rows) {
        val outages = periodsOf(row.cells).filter { it.state != Power.ON }
        if (outages.isEmpty() && rows.size == 1) continue
        Card {
            Text(row.name ?: "Сьогодні", Modifier.semantics { heading() }, style = MaterialTheme.typography.titleMedium, fontWeight = FontWeight.Bold)
            Spacer(Modifier.height(4.dp))
            if (outages.isEmpty()) Text("Без відключень", color = MaterialTheme.colorScheme.onSurfaceVariant)
            outages.forEachIndexed { i, period ->
                if (i > 0) HorizontalDivider()
                Row(Modifier.fillMaxWidth().padding(vertical = 10.dp).semantics(mergeDescendants = true) {}, verticalAlignment = Alignment.CenterVertically) {
                    Column(Modifier.weight(1f)) {
                        Text("${clock(period.start)} — ${clock(period.end)}", style = MaterialTheme.typography.titleMedium)
                        if (period.state == Power.POSSIBLE) Text("можливе відключення", style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
                    }
                    Text(hoursText(period.end - period.start), color = MaterialTheme.colorScheme.onSurfaceVariant)
                }
            }
        }
    }
    Box(Modifier.height(1.dp))
}
