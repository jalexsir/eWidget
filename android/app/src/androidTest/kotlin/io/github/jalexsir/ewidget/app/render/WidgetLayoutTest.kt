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
import io.github.jalexsir.ewidget.core.view.ViewState
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test
import org.junit.runner.RunWith
import java.io.File
import kotlin.math.abs
import kotlin.math.hypot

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

    private val fonts = Fonts.of(InstrumentationRegistry.getInstrumentation().targetContext)

    // Місця на екрані завширшки 411: сітки з 4 і 5 колонок, тісне, розтягнуте.
    private val places = mapOf(
        WidgetLayout.MEDIUM to listOf(374f to 210f, 276f to 220f, 329f to 155f, 250f to 110f, 374f to 420f, 200f to 210f),
        WidgetLayout.SQUARE to listOf(181f to 210f, 130f to 220f, 155f to 155f, 110f to 110f, 374f to 380f),
        WidgetLayout.ROW to listOf(374f to 99f, 276f to 102f, 203f to 48f, 374f to 210f),
        WidgetLayout.TINY to listOf(181f to 99f, 130f to 102f, 110f to 48f, 374f to 99f),
    )

    private fun size(width: Float, height: Float, font: Float, density: Float = 2f) = WidgetSize(width, height, 411f, density, font, 20f, 2_000_000)

    private fun renderer(dark: Boolean = false, theme: String? = null, inspect: ((String, RectF) -> Unit)? = null) =
        WidgetRenderer(Palette(dark, theme), fonts, "1.0", inspect)

    private class Drawn(val bitmap: Bitmap, val texts: List<Pair<String, RectF>>) {
        val width get() = bitmap.width.toFloat()
        val height get() = bitmap.height.toFloat()

        /** Спільна межа написів; null, якщо якогось немає. */
        fun union(names: List<String>): RectF? {
            val boxes = names.map { name -> texts.firstOrNull { it.first == name }?.second ?: return null }
            return RectF(boxes.first()).apply { boxes.forEach { union(it) } }
        }
    }

    private fun drawn(content: Content, kind: WidgetLayout, place: Pair<Float, Float>, font: Float = 1f): Drawn {
        val texts = mutableListOf<Pair<String, RectF>>()
        val bitmap = renderer { text, box -> if (text.isNotBlank()) texts += text to box }.bitmap(content, kind, size(place.first, place.second, font, 1f))
        return Drawn(bitmap, texts)
    }

    private fun check(problems: List<String>) = assertTrue("${problems.size}:\n" + problems.take(60).joinToString("\n"), problems.isEmpty())

    private fun views() = contents.mapNotNull { (name, content) -> (content as? Content.Schedule)?.let { Triple(name, content, it.view) } }

    @Test
    fun cardKeepsProportionsAndShareOfScreen() {
        fun card(kind: WidgetLayout, width: Float, height: Float) = drawn(contents.values.first(), kind, width to height).let { it.width to it.height }
        fun expect(expected: Pair<Float, Float>, actual: Pair<Float, Float>) {
            assertEquals("$expected $actual", expected.first, actual.first, 1.1f)
            assertEquals("$expected $actual", expected.second, actual.second, 1.1f)
        }
        expect(361.7f to 170.4f, card(WidgetLayout.MEDIUM, 374f, 210f))
        expect(276f to 130f, card(WidgetLayout.MEDIUM, 276f, 220f))
        expect(329f to 155f, card(WidgetLayout.MEDIUM, 329f, 155f))
        expect(233.5f to 110f, card(WidgetLayout.MEDIUM, 250f, 110f))
        expect(361.7f to 170.4f, card(WidgetLayout.MEDIUM, 374f, 420f))
        expect(172.6f to 172.6f, card(WidgetLayout.SQUARE, 181f, 210f))
        expect(130f to 130f, card(WidgetLayout.SQUARE, 130f, 220f))
        expect(361.7f to 86.8f, card(WidgetLayout.ROW, 374f, 99f))
        expect(172.6f to 82.9f, card(WidgetLayout.TINY, 181f, 99f))
        // Розтягнуті користувачем.
        expect(374f to 374f, card(WidgetLayout.SQUARE, 374f, 380f))
        expect(206.3f to 99f, card(WidgetLayout.TINY, 374f, 99f))
        // Надто вузький «Графік» стає кільцем.
        expect(172.6f to 172.6f, card(WidgetLayout.MEDIUM, 200f, 210f))
    }

    @Test
    fun textsFitAndDoNotOverlap() {
        val problems = mutableListOf<String>()
        for ((name, content) in contents) for ((kind, list) in places) for (place in list) for (font in listOf(1f, 1.3f, 2f)) {
            val drawn = drawn(content, kind, place, font)
            val seen = drawn.texts
            val where = "$name $kind ${place.first.toInt()}x${place.second.toInt()} $font"
            if (seen.isEmpty()) problems += "$where: порожньо"
            for ((text, box) in seen) {
                if (box.left < 0 || box.top < 0 || box.right > drawn.width + 1 || box.bottom > drawn.height + 1) problems += "$where: «$text» поза віджетом $box"
            }
            for (i in seen.indices) for (j in i + 1 until seen.size) {
                val a = RectF(seen[i].second).apply { inset(0.4f, 0.4f) }
                if (RectF.intersects(a, seen[j].second)) problems += "$where: «${seen[i].first}» на «${seen[j].first}»"
            }
        }
        check(problems)
    }

    private fun mainLines(view: ViewState) = listOfNotNull(
        view.headline.map { it.text },
        view.range?.let { listOf(it.from, it.to, it.length) } ?: listOf("Екстрені відключення").takeIf { view.emergency },
        view.then?.let { listOf(it) },
    )

    @Test
    fun scheduleLinesAreCenteredWithEqualGaps() {
        val problems = mutableListOf<String>()
        for ((name, content, view) in views()) for (place in places.getValue(WidgetLayout.MEDIUM).filter { it.first >= 230 }) for (font in listOf(1f, 1.3f, 2f)) {
            val drawn = drawn(content, WidgetLayout.MEDIUM, place, font)
            val where = "$name $place $font"
            val boxes = mainLines(view).map { drawn.union(it) }
            if (null in boxes) { problems += "$where: немає рядка"; continue }
            for (box in boxes.filterNotNull()) {
                if (abs(box.centerX() - drawn.width / 2) > drawn.width * 0.01f) problems += "$where: центр ${box.centerX()} з ${drawn.width / 2}"
            }
            if (view.range == null && !view.emergency) continue // орнамент не має напису
            val unit = drawn.width / 329
            // Тривалість менша за час і стоїть на тій самій лінії, тож межі рядка задає час.
            val edges = listOf(40 * unit) + boxes.filterNotNull().flatMap { listOf(it.top, it.bottom) }
            val gaps = edges.chunked(2).filter { it.size == 2 }.map { it[1] - it[0] }
            if (gaps.max() - gaps.min() > unit) problems += "$where: проміжки $gaps"
        }
        check(problems)
    }

    @Test
    fun headerSharesBaselinesAndMargins() {
        val problems = mutableListOf<String>()
        for ((name, content, view) in views()) {
            val drawn = drawn(content, WidgetLayout.MEDIUM, 329f to 155f)
            fun box(text: String) = drawn.texts.first { it.first == text }.second
            val alert = view.alert
            val first = listOf(alert?.announced ?: view.total, view.status.text) + if (alert == null) listOf(if (content.place.id.startsWith("kyiv")) "Київ" else "Івано-Франківськ") else emptyList()
            val second = listOf(view.second, view.checkedAt).filter { it.isNotBlank() }
            for (line in listOf(first, second)) {
                val bottoms = line.map { box(it).bottom }
                if (bottoms.max() - bottoms.min() > 0.2f) problems += "$name: базові лінії $line $bottoms"
            }
            val header = drawn.texts.filter { it.second.bottom < 40 }.map { it.second }
            val left = header.minOf { it.left }
            val right = drawn.width - header.maxOf { it.right }
            if (abs(left - right) > drawn.width * 0.01f) problems += "$name: поля $left і $right"
            alert?.let { if (abs(box(it.title).centerX() - drawn.width / 2) > 1) problems += "$name: назва тривоги не по центру" }
        }
        check(problems)
    }

    @Test
    fun ringTextStaysInsideTheCircle() {
        val problems = mutableListOf<String>()
        for ((name, content, view) in views()) for (font in listOf(1f, 2f)) {
            val drawn = drawn(content, WidgetLayout.SQUARE, 155f to 155f, font)
            val inside = drawn.texts.filter { (_, box) -> abs(box.centerX() - drawn.width / 2) < 20 && abs(box.centerY() - drawn.height / 2) < 47 }
            for ((text, box) in drawn.texts - inside.toSet()) {
                val dx = maxOf(box.left - drawn.width / 2, drawn.width / 2 - box.right, 0f)
                val dy = maxOf(box.top - drawn.height / 2, drawn.height / 2 - box.bottom, 0f)
                if (hypot(dx, dy) < 66) problems += "$name $font: «$text» торкається кільця (${hypot(dx, dy)})"
            }
            if (inside.size < 2) problems += "$name: ${inside.size} рядків"
            for ((text, box) in inside) {
                if (abs(box.centerX() - drawn.width / 2) > drawn.width * 0.01f) problems += "$name $font: «$text» не по центру"
                val far = hypot(box.width() / 2, maxOf(abs(box.top - drawn.height / 2), abs(box.bottom - drawn.height / 2)))
                if (far > 47) problems += "$name $font: «$text» торкається трикутника ($far, ${view.minute})"
            }
        }
        check(problems)
    }

    /** Смуги вмісту на тлі: верх, низ, ліворуч, праворуч. */
    private fun bands(bitmap: Bitmap, background: Int): List<RectF> {
        val result = mutableListOf<RectF>()
        val line = IntArray(bitmap.width)
        for (y in 0 until bitmap.height) {
            bitmap.getPixels(line, 0, bitmap.width, 0, y, bitmap.width, 1)
            val ink = line.indices.filter { Color.alpha(line[it]) == 255 && Color.red(line[it]) + Color.green(line[it]) + Color.blue(line[it]) < background - 90 }
            if (ink.isEmpty()) continue
            val row = RectF(ink.first().toFloat(), y.toFloat(), ink.last() + 1f, y + 1f)
            if (result.isNotEmpty() && result.last().bottom >= y) result.last().union(row) else result += row
        }
        return result
    }

    @Test
    fun rowAndTinyAreCentered() {
        val problems = mutableListOf<String>()
        for ((name, content) in contents) for (kind in listOf(WidgetLayout.ROW, WidgetLayout.TINY)) {
            val bitmap = renderer().bitmap(content, kind, size(kind.width, kind.height, 1f, 4f))
            val bands = bands(bitmap, 765)
            val texts = if (content is Content.Schedule) bands.filter { it.top < bitmap.height * 0.62f } else bands
            // Видимий край літери відступає від її ширини, тому до 1% додано один пункт.
            val limit = bitmap.width * 0.01f + 4
            for (band in texts) if (abs(band.centerX() - bitmap.width / 2f) > limit) problems += "$name $kind: смуга $band, центр ${bitmap.width / 2}"
            // У повідомленнях знизу додаються хвостики літер.
            val top = bands.first().top
            val bottom = bitmap.height - bands.last().bottom
            if (abs(top - bottom) > if (content is Content.Schedule) 8 else 14) problems += "$name $kind: відступи зверху $top, знизу $bottom"
        }
        check(problems)
    }

    @Test
    fun imageStaysWithinTheLimit() {
        val bitmap = renderer(dark = true).bitmap(contents.values.first(), WidgetLayout.SQUARE, size(800f, 800f, 1f, 4f))
        assertTrue(bitmap.width * bitmap.height <= 2_000_000)
    }

    @Test
    fun customColorChangesTheHeader() {
        fun top(theme: String?) = renderer(theme = theme).bitmap(contents.values.first(), WidgetLayout.MEDIUM, size(329f, 155f, 1f)).getPixel(100, 2)
        assertTrue(top(null) != top("34C759"))
    }

    /** Галерея для перегляду: adb pull з теки files/gallery застосунку. */
    @Test
    fun gallery() {
        val folder = File(InstrumentationRegistry.getInstrumentation().targetContext.getExternalFilesDir(null), "gallery").apply { mkdirs() }
        val shown = WidgetLayout.entries
        for (dark in listOf(false, true)) for (font in listOf(1f, 2f)) {
            val columns = shown.sumOf { it.width.toInt() + 12 }
            val sheet = Bitmap.createBitmap(columns * 2, contents.size * 167 * 2, Bitmap.Config.ARGB_8888).apply { density = Bitmap.DENSITY_NONE }
            val canvas = Canvas(sheet).apply { drawColor(if (dark) Color.rgb(90, 100, 120) else Color.rgb(170, 185, 205)) }
            contents.values.forEachIndexed { row, content ->
                var x = 6f
                for (kind in shown) {
                    val bitmap = renderer(dark).bitmap(content, kind, size(kind.width, kind.height, font)).apply { density = Bitmap.DENSITY_NONE }
                    canvas.drawBitmap(bitmap, x * 2, (row * 167 + 6) * 2f, Paint())
                    x += kind.width + 12
                }
            }
            File(folder, "${if (dark) "dark" else "light"}-$font.png").outputStream().use { sheet.compress(Bitmap.CompressFormat.PNG, 100, it) }
        }
        val previews = mapOf("schedule" to WidgetLayout.MEDIUM, "ring" to WidgetLayout.SQUARE, "row" to WidgetLayout.ROW, "tiny" to WidgetLayout.TINY)
        for ((name, kind) in previews) {
            val bitmap = renderer().bitmap(contents.getValue("next"), kind, size(kind.width, kind.height, 1f))
            File(folder, "preview_$name.png").outputStream().use { bitmap.compress(Bitmap.CompressFormat.PNG, 100, it) }
        }
    }
}
