package io.github.jalexsir.ewidget.app.render

import android.graphics.Bitmap
import android.graphics.Canvas
import android.graphics.Color
import android.graphics.Paint
import android.graphics.RectF
import androidx.test.ext.junit.runners.AndroidJUnit4
import androidx.test.platform.app.InstrumentationRegistry
import io.github.jalexsir.ewidget.core.alert.AlertLevel
import io.github.jalexsir.ewidget.core.alert.ShownAlert
import io.github.jalexsir.ewidget.core.place.Place
import io.github.jalexsir.ewidget.core.schedule.Change
import io.github.jalexsir.ewidget.core.schedule.Day
import io.github.jalexsir.ewidget.core.schedule.Power
import io.github.jalexsir.ewidget.core.schedule.ScheduleState
import io.github.jalexsir.ewidget.core.schedule.Shortening
import io.github.jalexsir.ewidget.core.time.KyivTime
import io.github.jalexsir.ewidget.core.view.Content
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test
import org.junit.runner.RunWith
import java.io.File

@RunWith(AndroidJUnit4::class)
class WidgetLayoutTest {
    private val date = "2026-12-25"
    private val now = KyivTime.moment(date, 610)

    private fun day(date: String, vararg off: IntRange, possible: IntRange = IntRange.EMPTY) =
        Day(date, List(48) { if (off.any { r -> it in r }) Power.OFF else if (it in possible) Power.POSSIBLE else Power.ON }, true)

    private fun state(today: Day, tomorrow: Day? = null, id: String = "4.2") = ScheduleState(id, today, tomorrow, now, group = "3")

    private fun content(state: ScheduleState, alert: ShownAlert? = null, place: String = "4.2") =
        Content.of(Place.of(place)!!.let { it.copy(id = state.placeId) }, state, alert, now)

    private val red = ShownAlert(AlertLevel.RED, now - 600_000, now)
    private val drone = ShownAlert(AlertLevel.YELLOW, now - 600_000, now - 600_000, stale = true)
    private val typical = day(date, 18..22, 34..40)
    private val tomorrow = day("2026-12-26", 6..12, 30..37)
    private val emergency = Day(date, List(48) { Power.OFF }, published = true, emergency = true)

    private val contents: Map<String, Content> = linkedMapOf(
        "running" to content(state(typical)),
        "next" to content(state(day(date, 34..40))),
        "two days" to content(state(day(date, 0..4, 34..40), tomorrow)),
        "free" to content(state(day(date))),
        "free both" to content(state(day(date), day("2026-12-26"))),
        "tomorrow only" to content(state(day(date), tomorrow)),
        "possible" to content(state(day(date, possible = 18..25))),
        "changed" to content(state(typical).copy(change = Change(date, 8.5, now), shortening = Shortening(date, 720, 615, now))),
        "red" to content(state(typical, tomorrow), red),
        "drone" to content(state(day(date, 34..40)), drone),
        "unconfirmed" to content(state(typical), red.copy(unconfirmed = true)),
        "emergency" to content(state(emergency, id = "kyiv-1"), place = "Хрещатик, 12"),
        "emergency red" to content(state(emergency, id = "kyiv-1"), red, "Хрещатик, 12"),
        "kyiv" to content(state(typical, id = "kyiv-1"), place = "Хрещатик, 12"),
        "no place" to Content.NoPlace,
        "no data" to Content.of(Place.of("4.2"), null, null, now),
        "no data red" to Content.of(Place.of("4.2"), null, red, now),
    )

    private val sizes = listOf(
        250f to 110f, 329f to 155f, 411f to 200f, 300f to 180f, 411f to 420f, // середній
        110f to 110f, 160f to 160f, 190f to 210f, 411f to 380f, // квадратний
        203f to 48f, 250f to 62f, 380f to 72f, 411f to 99f, // рядок
        110f to 48f, 150f to 62f, 190f to 95f, // малий
    )

    private fun size(width: Float, height: Float, font: Float, density: Float = 2f) = WidgetSize(width, height, density, font, 20f, 2_000_000)

    @Test
    fun layoutFollowsTheContract() {
        assertEquals(WidgetLayout.TINY, WidgetLayout.of(199f, 99f))
        assertEquals(WidgetLayout.ROW, WidgetLayout.of(200f, 99f))
        assertEquals(WidgetLayout.MEDIUM, WidgetLayout.of(230f, 100f))
        assertEquals(WidgetLayout.SQUARE, WidgetLayout.of(229f, 100f))
        assertEquals(WidgetLayout.SQUARE, WidgetLayout.of(280f, 201f))
        assertEquals(WidgetLayout.MEDIUM, WidgetLayout.of(280f, 200f))
    }

    @Test
    fun textsFitAndDoNotOverlap() {
        val problems = mutableListOf<String>()
        for ((name, content) in contents) for ((width, height) in sizes) for (font in listOf(1f, 1.3f, 2f)) {
            val seen = mutableListOf<Pair<String, RectF>>()
            WidgetRenderer(Palette(false, null), "1.0") { text, box -> if (text.isNotBlank()) seen += text to box }.bitmap(content, size(width, height, font, 1f))
            val where = "$name ${width.toInt()}x${height.toInt()} $font"
            if (seen.isEmpty() && (width >= 200 || height >= 100)) problems += "$where: порожньо"
            for ((text, box) in seen) {
                if (box.left < 0 || box.top < 0 || box.right > width + 0.5f || box.bottom > height) problems += "$where: «$text» поза віджетом $box"
            }
            for (i in seen.indices) for (j in i + 1 until seen.size) {
                val a = RectF(seen[i].second).apply { inset(0.4f, 0.4f) }
                if (RectF.intersects(a, seen[j].second)) problems += "$where: «${seen[i].first}» на «${seen[j].first}»"
            }
        }
        assertTrue("${problems.size}:\n" + problems.take(60).joinToString("\n"), problems.isEmpty())
    }

    @Test
    fun imageStaysWithinTheLimit() {
        val bitmap = WidgetRenderer(Palette(true, null), "1.0").bitmap(contents.values.first(), size(800f, 800f, 1f, 4f))
        assertTrue(bitmap.width * bitmap.height <= 2_000_000)
    }

    @Test
    fun customColorChangesTheHeader() {
        fun top(theme: String?) = WidgetRenderer(Palette(false, theme), "1.0").bitmap(contents.values.first(), size(329f, 155f, 1f)).getPixel(100, 2)
        assertTrue(top(null) != top("34C759"))
    }

    /** Галерея для перегляду: adb pull з теки files/gallery застосунку. */
    @Test
    fun gallery() {
        val folder = File(InstrumentationRegistry.getInstrumentation().targetContext.getExternalFilesDir(null), "gallery").apply { mkdirs() }
        val shown = listOf(329f to 155f, 250f to 110f, 160f to 160f, 250f to 62f, 380f to 72f, 150f to 66f)
        for (dark in listOf(false, true)) for (font in listOf(1f, 2f)) {
            val columns = shown.sumOf { it.first.toInt() + 12 }
            val sheet = Bitmap.createBitmap(columns * 2, contents.size * 167 * 2, Bitmap.Config.ARGB_8888)
            val canvas = Canvas(sheet).apply { drawColor(if (dark) Color.rgb(90, 100, 120) else Color.rgb(170, 185, 205)) }
            contents.values.forEachIndexed { row, content ->
                var x = 6f
                for ((width, height) in shown) {
                    canvas.drawBitmap(WidgetRenderer(Palette(dark, null), "1.0").bitmap(content, size(width, height, font)), x * 2, (row * 167 + 6) * 2f, Paint())
                    x += width + 12
                }
            }
            File(folder, "${if (dark) "dark" else "light"}-$font.png").outputStream().use { sheet.compress(Bitmap.CompressFormat.PNG, 100, it) }
        }
        val previews = mapOf("schedule" to (329f to 155f), "ring" to (155f to 155f), "row" to (300f to 72f), "tiny" to (150f to 72f))
        for ((name, box) in previews) {
            val bitmap = WidgetRenderer(Palette(false, null), "1.0").bitmap(contents.getValue("next"), size(box.first, box.second, 1f))
            File(folder, "preview_$name.png").outputStream().use { bitmap.compress(Bitmap.CompressFormat.PNG, 100, it) }
        }
    }
}
