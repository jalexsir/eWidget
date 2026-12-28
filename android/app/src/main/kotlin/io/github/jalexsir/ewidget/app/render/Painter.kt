package io.github.jalexsir.ewidget.app.render

import android.graphics.Canvas
import android.graphics.Color
import android.graphics.LinearGradient
import android.graphics.Paint
import android.graphics.Path
import android.graphics.RectF
import android.graphics.Shader
import android.graphics.Typeface

enum class Align { LEFT, CENTER, RIGHT }

/**
 * Полотно в умовних пунктах: масштаб уже застосовано до [canvas]. [inspect] отримує межі кожного напису для тестів.
 * Без [fonts] текст малюється шрифтом системи.
 */
class Painter(val canvas: Canvas, private val fonts: Fonts? = null, private val inspect: ((String, RectF) -> Unit)? = null) {
    private val fill = Paint(Paint.ANTI_ALIAS_FLAG)
    private val ink = Paint(Paint.ANTI_ALIAS_FLAG or Paint.SUBPIXEL_TEXT_FLAG).apply {
        if (fonts != null) {
            // Ширина літер не округлюється до малого розміру, тож проміжки лишаються рівними після масштабування.
            isLinearText = true
            hinting = Paint.HINTING_OFF
            fontFeatureSettings = "tnum"
        }
    }
    private val cap = fonts?.capHeight ?: CAP_HEIGHT
    private val path = Path()

    fun textWidth(text: String, size: Float, bold: Boolean = false): Float = widthOf(text, font(size, bold))

    // measureText округлює до цілого, і напис зсувається до пункту від центру.
    private fun widthOf(text: String, paint: Paint): Float =
        if (fonts == null) paint.measureText(text) else paint.getRunAdvance(text, 0, text.length, 0, text.length, false, text.length)

    fun capHeight(size: Float): Float = size * cap

    /** Розмір, за якого текст уміщається в [room]; менше за 60% не стискається. */
    fun fitted(text: String, size: Float, room: Float, bold: Boolean = false): Float {
        val width = textWidth(text, size, bold)
        return if (width <= room) size else size * maxOf(0.6f, room / width)
    }

    /** Рядок із серединою великих літер на висоті [y]. Повертає ширину. */
    fun text(
        text: String, x: Float, y: Float, size: Float, color: Int,
        bold: Boolean = false, align: Align = Align.LEFT, room: Float = Float.MAX_VALUE, strike: Boolean = false, outline: Int? = null,
    ): Float {
        val paint = font(fitted(text, size, room, bold), bold)
        val width = widthOf(text, paint)
        val left = when (align) {
            Align.LEFT -> x
            Align.CENTER -> x - width / 2
            Align.RIGHT -> x - width
        }
        paint.color = color
        paint.isStrikeThruText = strike
        inspect?.invoke(text, RectF(left, y - paint.textSize * cap / 2, left + width, y + paint.textSize * cap / 2))
        if (outline != null) {
            paint.style = Paint.Style.STROKE
            paint.strokeWidth = paint.textSize * 0.07f
            paint.strokeJoin = Paint.Join.ROUND
            paint.color = outline
            canvas.drawText(text, left, y + paint.textSize * cap / 2, paint)
            paint.style = Paint.Style.FILL
            paint.color = color
        }
        canvas.drawText(text, left, y + paint.textSize * cap / 2, paint)
        paint.isStrikeThruText = false
        return width
    }

    /** Те саме, але [y] — базова лінія; зменшений текст лишається на ній. */
    fun baseline(
        text: String, x: Float, y: Float, size: Float, color: Int,
        bold: Boolean = false, align: Align = Align.LEFT, room: Float = Float.MAX_VALUE, strike: Boolean = false,
    ): Float {
        val fitted = fitted(text, size, room, bold)
        return text(text, x, y - capHeight(fitted) / 2, fitted, color, bold, align, strike = strike)
    }

    private fun font(size: Float, bold: Boolean) = ink.apply {
        textSize = size
        typeface = if (bold) fonts?.bold ?: Typeface.DEFAULT_BOLD else fonts?.regular ?: Typeface.DEFAULT
    }

    fun rect(x: Float, y: Float, width: Float, height: Float, color: Int) = round(x, y, width, height, 0f, color)

    fun round(x: Float, y: Float, width: Float, height: Float, radius: Float, color: Int) {
        fill.color = color
        canvas.drawRoundRect(RectF(x, y, x + width, y + height), radius, radius, fill)
    }

    fun gradient(x: Float, y: Float, width: Float, height: Float, top: Int, bottom: Int) {
        fill.color = Color.BLACK
        fill.shader = LinearGradient(0f, y, 0f, y + height, top, bottom, Shader.TileMode.CLAMP)
        canvas.drawRect(x, y, x + width, y + height, fill)
        fill.shader = null
    }

    fun circle(x: Float, y: Float, radius: Float, color: Int) {
        fill.color = color
        canvas.drawCircle(x, y, radius, fill)
    }

    /** Коло без заливки; [radius] — до середини лінії. */
    fun ring(x: Float, y: Float, radius: Float, thickness: Float, color: Int) {
        fill.color = color
        fill.style = Paint.Style.STROKE
        fill.strokeWidth = thickness
        canvas.drawCircle(x, y, radius, fill)
        fill.style = Paint.Style.FILL
    }

    /** Фігура за точками x, y, x, y…, збільшена в [scale] разів навколо (x, y). */
    fun shape(points: FloatArray, x: Float, y: Float, scale: Float, color: Int) {
        path.rewind()
        for (i in points.indices step 2) {
            val px = x + points[i] * scale
            val py = y + points[i + 1] * scale
            if (i == 0) path.moveTo(px, py) else path.lineTo(px, py)
        }
        path.close()
        fill.color = color
        canvas.drawPath(path, fill)
    }

    /** «Кубик» шкали з відблиском. */
    fun cube(x: Float, y: Float, width: Float, height: Float, color: Int) {
        val radius = minOf(1.4f, width / 2.5f)
        round(x, y, width, height, radius, color)
        round(x + 0.3f, y + 0.3f, width - 0.6f, height / 2 - 0.3f, radius * 0.8f, Color.argb(71, 255, 255, 255))
    }

    private companion object {
        const val CAP_HEIGHT = 0.711f // частка розміру шрифту Roboto
    }
}
