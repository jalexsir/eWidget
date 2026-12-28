package io.github.jalexsir.ewidget.app.render

import io.github.jalexsir.ewidget.core.schedule.Power
import io.github.jalexsir.ewidget.core.schedule.SLOTS
import io.github.jalexsir.ewidget.core.view.ViewState
import kotlin.math.abs
import kotlin.math.cos
import kotlin.math.roundToInt
import kotlin.math.sin

/** Доба кільцем: розміри задано для квадрата 155×155, північ угорі. */
class RingRenderer(private val painter: Painter, private val palette: Palette) {

    fun draw(view: ViewState, x: Float, y: Float, scale: Float) {
        val pointed = pointedSlot(view.minute)
        val marker = palette.status(view.status.color)
        view.rows.first().cells.forEachIndexed { slot, cell ->
            val angle = slot * 7.5f
            val start = if (slot % 12 == 0) LONG else INNER
            if (slot == pointed) {
                painter.shape(tick(angle, 0f, start), x, y, scale, marker)
                return@forEachIndexed
            }
            if (cell == Power.OFF) painter.shape(tick(angle, 0.4f, start), x, y, scale, palette.offEdge)
            painter.shape(tick(angle, 0f, start), x, y, scale, palette.power(cell, view.emergency))
        }
        if (pointed != null) return
        val now = angleOf(view.minute)
        painter.shape(polar(now, 55f) + polar(now + 3.4f, 47f) + polar(now - 3.4f, 47f), x, y, scale, marker)
    }

    private fun angleOf(minute: Int) = minute / 4f - 3.75f

    // Довга рисочка, якої торкається трикутник часу: тоді вона сама стає вказівником.
    private fun pointedSlot(minute: Int): Int? {
        val turn = angleOf(minute) / 90
        val nearest = turn.roundToInt()
        return if (abs(turn - nearest) * 90 <= POINTER_REACH) nearest * 12 % SLOTS else null
    }

    // Рисочка з округлими кутами; grow розширює її на контур.
    private fun tick(angle: Float, grow: Float, start: Float): FloatArray {
        val inner = start - grow
        val outer = OUTER + grow
        val half = HALF + grow
        val edge = CUT.map { (x, y) -> -half + x to outer - y } + CUT.map { (x, y) -> half - y to outer - x } +
            CUT.map { (x, y) -> half - x to inner + y } + CUT.map { (x, y) -> -half + y to inner + x }
        val turn = Math.toRadians(angle.toDouble())
        val sin = sin(turn).toFloat()
        val cos = cos(turn).toFloat()
        return edge.flatMap { (x, r) -> listOf(x * cos + r * sin, x * sin - r * cos) }.toFloatArray()
    }

    private fun polar(angle: Float, radius: Float): FloatArray {
        val turn = Math.toRadians(angle.toDouble())
        return floatArrayOf((sin(turn) * radius).toFloat(), (-cos(turn) * radius).toFloat())
    }

    companion object {
        const val FIELD = 155f
        private const val INNER = 56f
        private const val OUTER = 65f
        private const val LONG = 52f
        private const val HALF = 2.6f
        private const val POINTER_REACH = 4.5f
        private val CUT = listOf(0f to 1.6f, 0.47f to 0.47f, 1.6f to 0f)
    }
}
