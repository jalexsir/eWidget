package io.github.jalexsir.ewidget.app.render

import android.graphics.Bitmap
import android.graphics.Canvas
import android.graphics.Color
import android.graphics.Path
import android.graphics.RectF
import io.github.jalexsir.ewidget.core.alert.AlertLevel
import io.github.jalexsir.ewidget.core.place.where
import io.github.jalexsir.ewidget.core.place.Kyiv
import io.github.jalexsir.ewidget.core.schedule.Power
import io.github.jalexsir.ewidget.core.schedule.SLOTS
import io.github.jalexsir.ewidget.core.time.DAY_MINUTES
import io.github.jalexsir.ewidget.core.view.AlertView
import io.github.jalexsir.ewidget.core.view.Content
import io.github.jalexsir.ewidget.core.view.ViewState
import kotlin.math.sqrt

enum class WidgetLayout {
    MEDIUM, SQUARE, ROW, TINY;

    companion object {
        /** Розкладку вибирає фактичний розмір у dp (contracts/app-ui.md, «Віджети»). */
        fun of(width: Float, height: Float): WidgetLayout = when {
            height < 100 -> if (width < 200) TINY else ROW
            width >= 230 && width >= 1.4f * height -> MEDIUM
            else -> SQUARE
        }
    }
}

class WidgetSize(val width: Float, val height: Float, val density: Float, val fontScale: Float, val corner: Float, val maxPixels: Int)

/** Малює віджет одним зображенням; те саме робить на всіх версіях Android. */
class WidgetRenderer(
    private val palette: Palette,
    private val version: String,
    private val inspect: ((String, RectF) -> Unit)? = null,
) {

    fun bitmap(content: Content, size: WidgetSize): Bitmap {
        val wanted = size.width * size.height * size.density * size.density
        val density = if (wanted > size.maxPixels) size.density * sqrt(size.maxPixels / wanted) else size.density
        val bitmap = Bitmap.createBitmap(
            (size.width * density).toInt().coerceAtLeast(1), (size.height * density).toInt().coerceAtLeast(1), Bitmap.Config.ARGB_8888,
        )
        val canvas = Canvas(bitmap)
        canvas.scale(density, density)
        canvas.clipPath(Path().apply { addRoundRect(RectF(0f, 0f, size.width, size.height), size.corner, size.corner, Path.Direction.CW) })
        canvas.drawColor(palette.background)
        when (WidgetLayout.of(size.width, size.height)) {
            WidgetLayout.MEDIUM -> scaled(canvas, size, minOf(size.width / 329, size.height / 155).coerceAtMost(1.8f)) { medium(content) }
            WidgetLayout.SQUARE -> scaled(canvas, size, minOf(size.width, size.height) / 155) { square(content) }
            WidgetLayout.ROW -> scaled(canvas, size, minOf(size.height / 72, size.width / 157)) { row(content) }
            WidgetLayout.TINY -> scaled(canvas, size, minOf(size.height / 72, size.width / 84)) { tiny(content) }
        }
        return bitmap
    }

    private fun scaled(canvas: Canvas, size: WidgetSize, scale: Float, draw: Sheet.() -> Unit) {
        canvas.scale(scale, scale)
        val report = inspect?.let { { text: String, box: RectF -> it(text, RectF(box.left * scale, box.top * scale, box.right * scale, box.bottom * scale)) } }
        Sheet(Painter(canvas, report), size.width / scale, size.height / scale, size.fontScale.coerceAtLeast(1f)).draw()
    }

    private inner class Sheet(val painter: Painter, val width: Float, val height: Float, val fontScale: Float) {
        val icons = IconRenderer(painter)
        val centerX = width / 2

        // ---------- Середній ----------

        private inner class Plan(val k: Float, val then: Boolean, val second: Boolean, val chart: TimelineRenderer, val header: Float, val free: Float)

        // У шапці три колонки, тож її текст обмежує ще й ширина.
        private fun headerScale(k: Float) = minOf(k, maxOf(1f, (width - 2 * SIDE) / 301))

        // Найбільший текст, за якого все вміщається. Якщо не вміщається й звичайний,
        // зникають наступний період і другий рядок шапки.
        private fun plan(view: ViewState): Plan {
            fun attempt(k: Float, then: Boolean, second: Boolean): Plan {
                val chart = TimelineRenderer(painter, palette, text = k.coerceAtMost(1.25f))
                val header = 6 + (if (second) 34 else 19) * headerScale(k)
                val rest = 16 * k + 34 * k.coerceAtMost(1.3f) + (if (then && view.then != null) 15 * k else 0f) + 1 +
                    chart.height(view.rows.size) + 6
                return Plan(k, then, second, chart, header, height - header - rest)
            }
            var k = fontScale.coerceAtMost(1.6f)
            while (k > 1f) {
                attempt(k, then = true, second = true).takeIf { it.free >= 0 }?.let { return it }
                k -= 0.05f
            }
            val plans = listOf(attempt(1f, true, true), attempt(1f, false, true), attempt(1f, false, false))
            return plans.firstOrNull { it.free >= -4 } ?: attempt(0.85f, false, false)
        }

        fun medium(content: Content) {
            if (content !is Content.Schedule) return message(content, header = true)
            val view = content.view
            val plan = plan(view)
            val k = plan.k
            header(content, plan)
            val middle = 34 * k.coerceAtMost(1.3f)
            val top = plan.header + maxOf(0f, plan.free) * 0.45f
            headline(view, top + 9 * k, 12.4f * k)
            val center = top + 16 * k + middle / 2 + minOf(4f, maxOf(0f, plan.free) * 0.2f)
            val range = view.range
            when {
                view.emergency -> time("Екстрені відключення", centerX, center, 24 * k, view.alert, width - 2 * SIDE)
                range != null -> range(range.from, range.to, range.length, view.alert, center, k.coerceAtMost(1.3f))
                else -> OrnamentRenderer(painter, palette).draw(centerX, center - 2.5f * STEP, STEP, content.place.id.hashCode() + view.rows.size)
            }
            val chartTop = height - 6 - plan.chart.height(view.rows.size)
            painter.rect(SIDE, chartTop - 1, width - 2 * SIDE, 1f, palette.divider)
            if (plan.then) view.then?.let { painter.text(it, centerX, chartTop - 1 - 8 * k, 11 * k, palette.muted, align = Align.CENTER, room = width - 2 * SIDE) }
            plan.chart.draw(view, 10f, chartTop, width - 20)
        }

        private fun header(content: Content.Schedule, plan: Plan) {
            val view = content.view
            val k = headerScale(plan.k)
            painter.gradient(0f, 0f, width, plan.header, palette.headerTop, palette.headerBottom)
            val first = 4 + 8.5f * k
            val second = 4 + 25.5f * k
            // Коротка назва «Київ» лишає більше місця сумі ліворуч.
            val center = (if (view.alert != null) 118 else if (content.place.where == Kyiv) 110 else 143) * k
            val side = (width - 2 * SIDE - center) / 2
            val alert = view.alert
            if (alert != null) {
                painter.text(alert.announced, SIDE, first, 11 * k, palette.headerMain, bold = true, room = side)
            } else {
                val old = view.oldTotal
                val oldWidth = old?.let { painter.textWidth(it, 7.5f * k) + 3 } ?: 0f
                val used = painter.text(view.total, SIDE, first, 11 * k, palette.headerMain, bold = true, room = side - oldWidth)
                if (old != null) painter.text(old, SIDE + used + 3, first, 7.5f * k, palette.headerSecond, strike = true)
            }
            if (plan.second) painter.text(view.second, SIDE, second, 10 * k, palette.headerSecond, room = side)

            val place = content.place
            if (alert != null) {
                if (plan.second) {
                    icons.badge(alert.level, centerX, 4 + 10 * k, 19 * k)
                    painter.text(alert.title, centerX, 4 + 27.5f * k, 10 * k, palette.headerMain, bold = true, align = Align.CENTER, room = center - 4)
                } else {
                    icons.badge(alert.level, centerX, first, 15 * k)
                }
            } else {
                painter.text(place.where.title, centerX, first, 14 * k, palette.headerMain, bold = true, align = Align.CENTER, room = center - 4)
                if (plan.second) {
                    val caption = place.where.caption(place, content.group)
                    val mark = if (fontScale <= 1.15f) " (v$version)" else ""
                    val captionWidth = painter.textWidth(caption, 10.5f * k)
                    val left = centerX - (captionWidth + painter.textWidth(mark, 8 * k)) / 2
                    painter.text(caption, left, second, 10.5f * k, palette.headerSecond)
                    painter.text(mark, left + captionWidth, second, 8 * k, palette.headerSecond)
                }
            }

            val right = width - SIDE
            val status = view.status
            val size = painter.fitted(status.text, 11 * k, side - 14 * k, bold = true)
            val statusLeft = right - painter.textWidth(status.text, size, bold = true)
            val iconX = minOf(statusLeft - 8 * k, right - 58 * k)
            painter.text(status.text, iconX + 8 * k, first, size, palette.headerStatus, bold = true)
            icons.status(status.icon, iconX, first, 0.55f * k, palette.headerStatus)
            if (plan.second) {
                icons.led(iconX, second, 12 * k, palette.status(status.color))
                painter.text(view.checkedAt, right, second, 9.5f * k, palette.headerSecond, align = Align.RIGHT)
            }
        }

        private fun headline(view: ViewState, y: Float, wanted: Float) {
            val room = width - 2 * SIDE
            fun total(size: Float) = view.headline.sumOf { painter.textWidth(it.text, size, it.bold).toDouble() }.toFloat()
            val size = wanted * minOf(1f, room / total(wanted))
            var x = centerX - total(size) / 2
            for (part in view.headline) x += painter.text(part.text, x, y, size, palette.muted, bold = part.bold)
        }

        private fun shadowOf(alert: AlertView?) =
            if (alert?.level == AlertLevel.YELLOW) Shadow(palette.droneGlow, 1.5f, 0f)
            else Shadow(Color.argb(89, 0, 0, 0), 2f, 1.5f)

        private fun time(text: String, x: Float, y: Float, size: Float, alert: AlertView?, room: Float) = painter.text(
            text, x, y, size, alert?.let { palette.danger(it.level) } ?: palette.main,
            bold = true, align = Align.CENTER, room = room, shadow = shadowOf(alert),
        )

        private fun range(from: String, to: String, length: String, alert: AlertView?, y: Float, k: Float) {
            val size = 29 * k
            val dash = painter.textWidth("—", 22 * k)
            val half = dash / 2 + 4 + maxOf(painter.textWidth(from, size, true), painter.textWidth(to, size, true)) / 2
            painter.text("—", centerX, y, 22 * k, palette.muted, align = Align.CENTER)
            time(from, centerX - half, y, size, alert, width)
            val used = time(to, centerX + half, y, size, alert, width)
            painter.text(length, centerX + half + used / 2 + 4, y, 13 * k, palette.muted, room = width - SIDE - (centerX + half + used / 2 + 4))
        }

        // ---------- Квадратний ----------

        fun square(content: Content) {
            if (content !is Content.Schedule) return message(content, header = false)
            val view = content.view
            val k = fontScale.coerceAtMost(1.15f)
            val centerY = height / 2
            RingRenderer(painter, palette).draw(view, centerX, centerY, 1f)
            icons.led(17f, 15f, 13f, palette.status(view.status.color))
            val corner = content.place.where.corner(content.place, content.group)
            painter.text(corner, width - 11, 15f, (if (corner.length > 5) 10 else 12) * k, palette.muted, bold = true, align = Align.RIGHT)
            view.alert?.let { icons.badge(it.level, 19f, height - 17, 17f) }
                ?: if (view.unconfirmed) unconfirmed(19f, height - 17) else if (fontScale <= 1.15f) version() else Unit
            painter.text(view.checkedAt, width - 11, height - 14, 9 * k, palette.muted, align = Align.RIGHT)

            val lines = squareLines(view, k)
            var y = centerY - lines.sumOf { it.height.toDouble() }.toFloat() / 2 - 2
            for (line in lines) {
                line.draw(y + line.height / 2)
                y += line.height
            }
        }

        private fun version() {
            painter.text("v$version", 11f, height - 14, 9f, palette.muted)
        }

        private fun unconfirmed(x: Float, y: Float) {
            painter.circle(x, y, 8f, palette.muted)
            painter.text("?", x, y, 12f, palette.background, bold = true, align = Align.CENTER)
        }

        private inner class Line(val height: Float, val draw: (Float) -> Unit)

        private fun line(text: String, height: Float, size: Float, color: Int, bold: Boolean = false) =
            Line(height) { painter.text(text, centerX, it, size, color, bold, Align.CENTER, room = 88f) }

        private fun squareLines(view: ViewState, k: Float): List<Line> = buildList {
            add(Line(20f) { icons.status(view.status.icon, centerX, it, 0.8f, palette.main) })
            if (view.emergency) {
                for (text in listOf("Екстрені", "відключення")) add(line(text, 17f, 14 * k, palette.main, bold = true))
                add(line("графіки не діють", 16f, 9.5f * k, palette.muted))
                return@buildList
            }
            add(line(view.status.text, 15f, 12 * k, palette.main, bold = true))
            val range = view.range
            if (range == null) {
                for (text in listOf("до кінця дня", "без відключень")) add(line(text, 13f, 10 * k, palette.muted))
                return@buildList
            }
            add(Line(23f) { time("${range.from}–${range.to}", centerX, it, 14 * k, view.alert, 90f) })
            view.timeLeft?.let { add(line("${if (view.running) "ще" else "через"} $it", 13f, 10.5f * k, palette.muted)) }
            if (view.tomorrow) add(line(if (view.running) "до завтра" else "завтра", 11f, 9 * k, palette.muted, bold = true))
        }

        // ---------- Рядок і малий ----------

        // Є світло — високі, немає — низькі, можливе відключення — середні.
        private fun bar(view: ViewState, x: Float, bottom: Float, length: Float) {
            val pitch = length / SLOTS
            view.rows.first().cells.forEachIndexed { slot, cell ->
                val tick = when (cell) { Power.ON -> 10f; Power.OFF -> 5f; Power.POSSIBLE -> 7.5f }
                val left = x + slot * pitch + pitch * 0.12f
                val side = pitch * 0.76f
                if (cell == Power.OFF) painter.round(left - 0.4f, bottom - tick - 0.4f, side + 0.8f, tick + 0.8f, 0.9f, palette.offEdge)
                painter.round(left, bottom - tick, side, tick, 0.6f, palette.power(cell, view.emergency))
            }
            val now = x + view.minute.toFloat() / DAY_MINUTES * length
            painter.shape(floatArrayOf(0f, 0f, -2.6f, -3.4f, 2.6f, -3.4f), now, bottom - 10.8f, 1f, palette.status(view.status.color))
        }

        private val rowSide = 8f

        fun row(content: Content) {
            if (content !is Content.Schedule) return line(content)
            val view = content.view
            val k = fontScale.coerceAtMost(1.15f)
            val middle = (height - 72) / 2
            val textLeft = rowSide + 20
            val alert = view.alert
            val room = width - 2 * rowSide
            bar(view, rowSide, middle + 65, room)
            fun status(y: Float) = icons.status(view.status.icon, rowSide + 7, y, 0.75f, palette.main)
            val range = view.range?.let { "${it.from} – ${it.to}" }
            if (alert != null) {
                icons.badge(alert.level, rowSide + 7.5f, middle + 14, 16f)
                painter.text(alert.title, textLeft, middle + 14, 12.5f * k, palette.main, bold = true, room = width - textLeft - rowSide)
                status(middle + 36)
                val text = if (view.emergency) "Екстрені відключення" else range ?: "Без відключень"
                val color = if (range != null) palette.danger(alert.level) else palette.main
                painter.text(text, textLeft, middle + 36, 15 * k, color, bold = true, room = width - textLeft - rowSide)
                return
            }
            status(middle + 14)
            if (view.emergency) {
                painter.text("Екстрені відключення", textLeft, middle + 14, 14 * k, palette.main, bold = true, room = width - textLeft - rowSide)
                painter.text("Графіки не діють", rowSide, middle + 36, 13 * k, palette.muted)
                return
            }
            val corner = if (view.unconfirmed) "тривога?" else if (view.tomorrow && !view.running) "завтра" else content.place.where.corner(content.place, content.group)
            val used = painter.text(corner, width - rowSide, middle + 14, 11 * k, palette.muted, align = Align.RIGHT)
            painter.text(view.status.text, textLeft, middle + 14, 14 * k, palette.main, bold = true, room = width - textLeft - rowSide - used - 6)
            if (range == null) {
                painter.text("До кінця дня без відключень", rowSide, middle + 36, 13 * k, palette.muted, room = room)
                return
            }
            val left = view.timeLeft
            val leftWidth = left?.let { painter.text(it, width - rowSide, middle + 36, 11 * k, palette.muted, align = Align.RIGHT) + 6 } ?: 0f
            painter.text(range, rowSide, middle + 36, 16 * k, palette.main, bold = true, room = room - leftWidth)
        }

        fun tiny(content: Content) {
            if (content !is Content.Schedule) return line(content)
            val view = content.view
            val middle = (height - 72) / 2
            val length = minOf(width - 14, 130f)
            bar(view, centerX - length / 2, middle + 63, length)
            val label = if (view.emergency) "екстр." else if (view.soon) "зараз" else view.nextChange ?: view.status.text.takeIf { width >= 100 }
            val y = middle + if (label == null) 26f else 15f
            val size = if (label == null) 1.2f else 0.85f
            val alert = view.alert
            if (alert == null) icons.status(view.status.icon, centerX, y, size, palette.main) else {
                icons.status(view.status.icon, centerX - 11, y, size * 0.9f, palette.main)
                icons.badge(alert.level, centerX + 11, y, 17f)
            }
            val color = if (alert != null && view.nextChange != null) palette.danger(alert.level) else palette.main
            label?.let { painter.text(it, centerX, middle + 37, (if (view.nextChange == null) 14 else 18) * fontScale.coerceAtMost(1.15f), color, bold = true, align = Align.CENTER, room = width - 12) }
        }

        // ---------- Повідомлення ----------

        private fun titleOf(content: Content) = if (content is Content.Message) content.title to content.details else Content.NoPlace.TITLE to Content.NoPlace.DETAILS

        private fun alertOf(content: Content) = (content as? Content.Message)?.alert

        private fun wrap(text: String, size: Float, room: Float, bold: Boolean): List<String> =
            text.split(" ").fold(listOf<String>()) { lines, word ->
                val joined = lines.lastOrNull()?.let { "$it $word" }
                if (joined != null && painter.textWidth(joined, size, bold) <= room) lines.dropLast(1) + joined else lines + word
            }

        private fun message(content: Content, header: Boolean) {
            val (title, details) = titleOf(content)
            val alert = alertOf(content)
            val k = fontScale.coerceAtMost(1.3f)
            var top = 0f
            if (header) {
                top = 40f
                painter.gradient(0f, 0f, width, top, palette.headerTop, palette.headerBottom)
                if (alert != null) icons.badge(alert.level, SIDE + 10, 20f, 19f)
                painter.text(alert?.title ?: "eWidget", centerX, 20f, 14 * k, palette.headerMain, bold = true, align = Align.CENTER, room = width - 80)
            } else if (alert != null) {
                icons.badge(alert.level, centerX, 26f, 22f)
                top = 34f
            }
            val room = width - 2 * SIDE
            val titleSize = (if (header) 17 else 15) * k
            val titleLines = wrap(title, titleSize, room, bold = true)
            val detailLines = wrap(details, 11 * k, room, bold = false)
            var y = (top + height - titleLines.size * titleSize * 1.25f - 4 - detailLines.size * 14 * k) / 2 + titleSize * 0.6f
            for (text in titleLines) {
                painter.text(text, centerX, y, titleSize, palette.main, bold = true, align = Align.CENTER, room = room)
                y += titleSize * 1.25f
            }
            y += 4
            for (text in detailLines) {
                painter.text(text, centerX, y, 11 * k, palette.muted, align = Align.CENTER, room = room)
                y += 14 * k
            }
        }

        private fun line(content: Content) {
            val (title, details) = titleOf(content)
            val alert = alertOf(content)
            val middle = height / 2
            val room = width - 2 * rowSide
            val left = if (alert == null) 0f else 20f
            alert?.let { icons.badge(it.level, rowSide + 8, middle, 16f) }
            val lines = wrap(title, 13f, room - left, bold = true).take(2)
            if (lines.size == 1 && width >= 150) {
                painter.text(title, centerX + left / 2, middle - 9, 14f, palette.main, bold = true, align = Align.CENTER, room = room - left)
                painter.text(details, centerX + left / 2, middle + 10, 11f, palette.muted, align = Align.CENTER, room = room - left)
            } else {
                lines.forEachIndexed { i, text ->
                    painter.text(text, centerX + left / 2, middle + (i - (lines.size - 1) / 2f) * 17, 13f, palette.main, bold = true, align = Align.CENTER, room = room - left)
                }
            }
        }
    }

    private companion object {
        const val SIDE = 14f
        const val STEP = 6.3f
    }
}
