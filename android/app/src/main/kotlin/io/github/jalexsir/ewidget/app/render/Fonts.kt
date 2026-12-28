package io.github.jalexsir.ewidget.app.render

import android.content.Context
import android.graphics.Paint
import android.graphics.Rect
import android.graphics.Typeface
import io.github.jalexsir.ewidget.app.R

/** Шрифт віджетів: однаковий на всіх телефонах, незалежно від шрифту виробника. */
class Fonts(val regular: Typeface, val bold: Typeface) {
    /** Висота великих літер як частка розміру шрифту. */
    val capHeight: Float = Rect().also {
        Paint().apply { typeface = regular; textSize = 1000f }.getTextBounds("Н", 0, 1, it)
    }.height() / 1000f

    companion object {
        fun of(context: Context) = Fonts(context.resources.getFont(R.font.google_sans_regular), context.resources.getFont(R.font.google_sans_bold))
    }
}
