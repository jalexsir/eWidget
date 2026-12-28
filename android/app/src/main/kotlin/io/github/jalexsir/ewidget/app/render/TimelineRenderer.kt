package io.github.jalexsir.ewidget.app.render

import android.graphics.Color
import io.github.jalexsir.ewidget.core.schedule.Power
import io.github.jalexsir.ewidget.core.schedule.SLOT
import io.github.jalexsir.ewidget.core.schedule.SLOTS
import io.github.jalexsir.ewidget.core.schedule.periodsOf
import io.github.jalexsir.ewidget.core.time.hoursText
import io.github.jalexsir.ewidget.core.view.ChartRow
import io.github.jalexsir.ewidget.core.view.ViewState
import java.util.Locale

/**
 * Шкала доби з 48 кубиків, лінійка й підписи тривалості. Її малюють і екран, і віджети.
 * [cube] — висота кубиків, [text] — множник тексту.
 */
class TimelineRenderer(private val painter: Painter, private val palette: Palette, private val cube: Float = 6f, private val text: Float = 1f) {
    private val labelHeight = 10 * text
    private val rowHeight = labelHeight + cube
    private val font = 8.5f * text
    private val digits = 11 * text

    fun height(rows: Int): Float = rows * rowHeight + RULER + 13 * text

    /** Видимі межі відносно верхнього краю: верх підписів і низ цифр. */
    val inkTop: Float get() = labelHeight / 2 - 0.5f - painter.capHeight(font) / 2
    fun inkBottom(rows: Int): Float = rows * rowHeight + 5 + 6.5f * text + painter.capHeight(digits) / 2

    fun draw(view: ViewState, x: Float, y: Float, width: Float) {
        val pitch = (width - 2 * INSET) / SLOTS
        fun at(minute: Int) = x + INSET + minute.toFloat() / SLOT * pitch
        view.rows.forEachIndexed { i, row ->
            val top = y + i * rowHeight
            // Контури малюються першими, щоб не заходити на сусідні жовті кубики.
            row.cells.forEachIndexed { slot, cell ->
                if (cell == Power.OFF) {
                    painter.round(at(slot * SLOT) + GAP - EDGE, top + labelHeight - EDGE, pitch - 2 * GAP + 2 * EDGE, cube + 2 * EDGE, 1.9f, palette.offEdge)
                }
            }
            row.cells.forEachIndexed { slot, cell ->
                painter.cube(at(slot * SLOT) + GAP, top + labelHeight, pitch - 2 * GAP, cube, palette.power(cell, view.emergency))
            }
            labels(view, row, x, top + labelHeight / 2 - 0.5f, width, ::at)
        }
        val marker = palette.marker(view)
        painter.round(at(view.minute) - 1.9f, y + labelHeight - 1f, 3.8f, cube + 2f, 1.2f, Color.WHITE)
        painter.round(at(view.minute) - 1.4f, y + labelHeight - 0.5f, 2.8f, cube + 1f, 0.8f, marker)
        ruler(y + view.rows.size * rowHeight + 1, ::at)
    }

    private class Label(val text: String, val center: Float, val width: Float, var x: Float = center - width / 2)

    private fun labels(view: ViewState, row: ChartRow, x: Float, y: Float, width: Float, at: (Int) -> Float) {
        val labels = place(
            periodsOf(row.cells).filter { it.state == Power.OFF }.map {
                val text = if (view.emergency) "~" else hoursText(it.end - it.start)
                Label(text, (at(it.start) + at(it.end)) / 2, painter.textWidth(text, font))
            },
            x, x + width,
        )
        for (label in labels) painter.text(label.text, label.x, y, font, palette.muted)
        val name = row.name ?: return
        if (labels.isEmpty() || labels.first().x > x + NAME_X + painter.textWidth(name, font) + 3) {
            painter.text(name, x + NAME_X, y, font, palette.muted)
        }
    }

    // Розсуває підписи; якщо місця бракує для всіх, лишає ті, що вміщаються.
    private fun place(labels: List<Label>, min: Float, max: Float): List<Label> {
        var edge = min
        for (label in labels) {
            label.x = maxOf(label.x, edge)
            edge = label.x + label.width + LABEL_GAP
        }
        edge = max
        for (label in labels.asReversed()) {
            label.x = minOf(label.x, edge - label.width)
            edge = label.x - LABEL_GAP
        }
        if (labels.isEmpty() || labels.first().x >= min) return labels
        edge = min
        return labels.filter { label ->
            label.x = (label.center - label.width / 2).coerceIn(min, max - label.width)
            (label.x >= edge).also { if (it) edge = label.x + label.width + LABEL_GAP }
        }
    }

    private fun ruler(y: Float, at: (Int) -> Float) {
        for (hour in 0..24) {
            val major = hour % 3 == 0
            val line = if (major) 1f else 0.7f
            painter.rect(at(hour * 60) - line / 2, y, line, if (major) 4f else 2f, palette.muted)
        }
        val step = if (painter.textWidth("00", digits) * 1.3f > at(180) - at(0)) 6 else 3
        for (hour in 0..24 step step) {
            painter.text(String.format(Locale.ROOT, "%02d", hour), at(hour * 60), y + 4 + 6.5f * text, digits, palette.muted, align = Align.CENTER)
        }
    }

    private companion object {
        const val INSET = 8f
        const val GAP = 0.25f
        const val EDGE = 0.5f
        const val RULER = 5f
        const val NAME_X = 4f
        const val LABEL_GAP = 2f
    }
}
