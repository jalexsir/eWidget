package io.github.jalexsir.ewidget.app.render

import android.graphics.Color
import io.github.jalexsir.ewidget.core.alert.AlertLevel
import io.github.jalexsir.ewidget.core.view.StatusIcon

/** Значки стану й тривоги. [size] у draw… — множник: блискавка має висоту 20. */
class IconRenderer(private val painter: Painter) {

    fun status(icon: StatusIcon, x: Float, y: Float, size: Float, color: Int) = when (icon) {
        StatusIcon.BOLT -> painter.shape(BOLT, x, y, size, color)
        StatusIcon.QUESTION -> { painter.text("?", x, y, 20 * size, color, bold = true, align = Align.CENTER); Unit }
        StatusIcon.QUESTION_CIRCLE -> {
            painter.ring(x, y, 9.2f * size, 1.6f * size, color)
            painter.text("?", x, y, 14 * size, color, bold = true, align = Align.CENTER)
            Unit
        }
        StatusIcon.BOLT_SLASH -> {
            painter.shape(BOLT_ABOVE, x, y, size, color)
            painter.shape(BOLT_BELOW, x, y, size, color)
            painter.shape(SLASH, x, y, size, color)
        }
    }

    /** Ракета або дрон у колі діаметром [diameter]. */
    fun badge(level: AlertLevel, x: Float, y: Float, diameter: Float) {
        val drone = level == AlertLevel.YELLOW
        painter.circle(x, y, diameter / 2, if (drone) Color.BLACK else Palette.hex("D22B2B"))
        painter.shape(if (drone) DRONE else ROCKET, x, y, diameter / 19, if (drone) Palette.hex("FFD60A") else Color.WHITE)
    }

    fun led(x: Float, y: Float, diameter: Float, color: Int) {
        val unit = diameter / 12
        painter.circle(x, y, 6 * unit, (color and 0xFFFFFF) or (89 shl 24))
        painter.circle(x, y, 4 * unit, Palette.hex("2B2100"))
        painter.circle(x, y, 3.2f * unit, color)
        painter.circle(x - 0.8f * unit, y - 1.5f * unit, 1.1f * unit, Color.argb(140, 255, 255, 255))
    }

    private companion object {
        val BOLT = floatArrayOf(3f, -10f, -7f, 2f, -0.8f, 2f, -3f, 10f, 7f, -2f, 0.8f, -2f)
        val SLASH = floatArrayOf(-9f, -7.6f, -7.6f, -9f, 9f, 7.6f, 7.6f, 9f)
        val BOLT_ABOVE = clip(BOLT, 1f)
        val BOLT_BELOW = clip(BOLT, -1f)
        val ROCKET = tilt(
            0f, -7.6f, 1.3f, -5.6f, 1.9f, -3.2f, 1.9f, 2.2f, 4f, 4.8f, 4f, 6.4f, 1.6f, 5.2f, 0.9f, 7f,
            -0.9f, 7f, -1.6f, 5.2f, -4f, 6.4f, -4f, 4.8f, -1.9f, 2.2f, -1.9f, -3.2f, -1.3f, -5.6f,
        )
        val DRONE = tilt(
            0f, -7.6f, 0.5f, -7.2f, 0.7f, -4.9f, 5.9f, 0.1f, 6.2f, 0.9f, 5.8f, 1.8f, 0.9f, 1.8f, 0.9f, 2.6f,
            -0.9f, 2.6f, -0.9f, 1.8f, -5.8f, 1.8f, -6.2f, 0.9f, -5.9f, 0.1f, -0.7f, -4.9f, -0.5f, -7.2f,
        )

        const val TURN = 0.70710677f

        // Фігура, повернута на 45° праворуч.
        fun tilt(vararg points: Float) = FloatArray(points.size) { i ->
            val x = points[i - i % 2]
            val y = points[i - i % 2 + 1]
            (if (i % 2 == 0) x - y else x + y) * TURN
        }

        // Частина фігури з одного боку перекреслення, з проміжком у 2 пункти.
        fun clip(points: FloatArray, sign: Float): FloatArray {
            val result = mutableListOf<Float>()
            val count = points.size / 2
            fun side(i: Int) = (points[2 * i] - points[2 * i + 1]) * TURN * sign - 2
            for (i in 0 until count) {
                val next = (i + 1) % count
                val a = side(i)
                val b = side(next)
                if (a >= 0) result += listOf(points[2 * i], points[2 * i + 1])
                if ((a >= 0) != (b >= 0)) {
                    val share = a / (a - b)
                    result += points[2 * i] + (points[2 * next] - points[2 * i]) * share
                    result += points[2 * i + 1] + (points[2 * next + 1] - points[2 * i + 1]) * share
                }
            }
            return result.toFloatArray()
        }
    }
}
