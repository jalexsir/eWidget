package io.github.jalexsir.ewidget.app.render

import android.graphics.Bitmap
import android.graphics.Canvas
import androidx.test.ext.junit.runners.AndroidJUnit4
import androidx.test.platform.app.InstrumentationRegistry
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test
import org.junit.runner.RunWith
import java.io.File

@RunWith(AndroidJUnit4::class)
class WidgetFontTest {
    private val context = InstrumentationRegistry.getInstrumentation().targetContext
    private val painter = Painter(Canvas(Bitmap.createBitmap(1, 1, Bitmap.Config.ARGB_8888)), Fonts.of(context))

    /** Перелічує символи з таблиці cmap (формат 4): система підставила б відсутні літери з іншого шрифту. */
    private fun characters(resource: Int): Set<Int> {
        val data = java.nio.ByteBuffer.wrap(context.resources.openRawResource(resource).use { it.readBytes() })
        fun u16(at: Int) = data.getShort(at).toInt() and 0xFFFF
        val cmap = (0 until u16(4)).map { 12 + it * 16 }.first { data.getInt(it) == 0x636D6170 }.let { data.getInt(it + 8) }
        val table = (0 until u16(cmap + 2)).map { cmap + data.getInt(cmap + 4 + it * 8 + 4) }.first { u16(it) == 4 }
        val doubled = u16(table + 6)
        return (0 until doubled step 2).flatMap { i -> u16(table + 16 + doubled + i)..u16(table + 14 + i) }.toSet()
    }

    @Test
    fun fontsContainEveryWidgetCharacter() {
        val needed = "абвгґдеєжзиіїйклмнопрстуфхцчшщьюя".let { it + it.uppercase() } + "0123456789eWidgtv:.,!?()~–—·- "
        for (font in listOf(io.github.jalexsir.ewidget.app.R.font.google_sans_regular, io.github.jalexsir.ewidget.app.R.font.google_sans_bold)) {
            val known = characters(font)
            assertEquals("", needed.filter { it.code !in known })
        }
    }

    @Test
    fun digitsHaveEqualWidth() {
        for (bold in listOf(false, true)) {
            val widths = ('0'..'9').map { painter.textWidth("$it", 29f, bold) }
            assertTrue("$widths", widths.max() - widths.min() < 0.01f)
        }
    }

    @Test
    fun widthGrowsExactlyWithSize() {
        for (text in listOf("Оголошено 16:59", "Дронова небезпека!", "Відсутнє")) for (bold in listOf(false, true)) {
            assertEquals(text, painter.textWidth(text, 110f, bold) / 10, painter.textWidth(text, 11f, bold), 0.1f)
        }
    }

    /** Той самий текст за різної щільності екрана, для перегляду країв літер. */
    @Test
    fun sharpness() {
        val folder = File(context.getExternalFilesDir(null), "gallery").apply { mkdirs() }
        val sheet = Bitmap.createBitmap(1250, 420, Bitmap.Config.ARGB_8888)
        val canvas = Canvas(sheet).apply { drawColor(android.graphics.Color.WHITE) }
        var y = 0f
        for (density in listOf(2f, 2.625f, 3.5f)) {
            canvas.save()
            canvas.translate(0f, y)
            canvas.scale(density, density)
            Painter(canvas, Fonts.of(context)).apply {
                text("17:00 – 20:30", 8f, 18f, 29f, android.graphics.Color.BLACK, bold = true)
                text("Оголошено 16:59  Дронова небезпека!", 8f, 40f - 4, 6f, android.graphics.Color.BLACK, bold = true)
            }
            canvas.restore()
            y += 44 * density
        }
        File(folder, "sharpness.png").outputStream().use { sheet.compress(Bitmap.CompressFormat.PNG, 100, it) }
    }
}
