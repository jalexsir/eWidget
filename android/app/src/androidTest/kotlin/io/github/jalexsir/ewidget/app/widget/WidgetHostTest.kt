package io.github.jalexsir.ewidget.app.widget

import android.appwidget.AppWidgetHost
import android.appwidget.AppWidgetHostView
import android.appwidget.AppWidgetManager
import android.content.ComponentName
import android.content.Context
import android.content.res.Configuration
import android.graphics.Bitmap
import android.graphics.Canvas
import android.graphics.Color
import android.os.Bundle
import android.os.ParcelFileDescriptor
import android.view.View
import android.widget.ImageView
import androidx.test.core.app.ApplicationProvider
import androidx.test.ext.junit.runners.AndroidJUnit4
import androidx.test.platform.app.InstrumentationRegistry
import io.github.jalexsir.ewidget.app.R
import io.github.jalexsir.ewidget.app.render.WidgetLayout
import kotlinx.coroutines.runBlocking
import org.junit.After
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertTrue
import org.junit.Before
import org.junit.Test
import org.junit.runner.RunWith
import java.io.File

/** Справжній шлях віджета через систему: провайдер, RemoteViews, обидві теми, розмір. */
@RunWith(AndroidJUnit4::class)
class WidgetHostTest {
    private val context: Context = ApplicationProvider.getApplicationContext()
    private val instrumentation = InstrumentationRegistry.getInstrumentation()
    private val manager = AppWidgetManager.getInstance(context)
    private val host = AppWidgetHost(context, 77)

    @Before
    fun allowBinding() {
        // Читання до кінця чекає на саму команду; раннє закриття могло її обірвати.
        val output = instrumentation.uiAutomation.executeShellCommand("appwidget grantbind --package ${context.packageName} --user 0")
        ParcelFileDescriptor.AutoCloseInputStream(output).use { it.readBytes() }
        instrumentation.runOnMainSync { host.startListening() }
    }

    @After
    fun removeWidgets() {
        instrumentation.runOnMainSync { host.stopListening() }
        host.deleteHost()
    }

    private fun options(width: Int, height: Int) = Bundle().apply {
        putInt(AppWidgetManager.OPTION_APPWIDGET_MIN_WIDTH, width)
        putInt(AppWidgetManager.OPTION_APPWIDGET_MAX_WIDTH, width)
        putInt(AppWidgetManager.OPTION_APPWIDGET_MIN_HEIGHT, height)
        putInt(AppWidgetManager.OPTION_APPWIDGET_MAX_HEIGHT, height)
    }

    private fun create(provider: Class<*>, night: Boolean, id: Int): AppWidgetHostView {
        val configuration = Configuration(context.resources.configuration).apply {
            uiMode = (uiMode and Configuration.UI_MODE_NIGHT_MASK.inv()) or
                if (night) Configuration.UI_MODE_NIGHT_YES else Configuration.UI_MODE_NIGHT_NO
        }
        lateinit var view: AppWidgetHostView
        instrumentation.runOnMainSync {
            view = host.createView(context.createConfigurationContext(configuration), id, manager.getAppWidgetInfo(id))
        }
        return view
    }

    private fun images(view: View) = view.findViewById<ImageView>(R.id.widget_light) to view.findViewById<ImageView>(R.id.widget_dark)

    private fun waitFor(what: String, condition: () -> Boolean) {
        val end = System.currentTimeMillis() + 10_000
        while (!condition()) {
            assertTrue("Не дочекалися: $what", System.currentTimeMillis() < end)
            Thread.sleep(100)
        }
    }

    @Test
    fun allProvidersDrawBothThemesAndFollowResize() {
        val folder = File(context.getExternalFilesDir(null), "gallery").apply { mkdirs() }
        val providers = listOf(
            ScheduleWidget::class.java to WidgetLayout.MEDIUM, RingWidget::class.java to WidgetLayout.SQUARE,
            RowWidget::class.java to WidgetLayout.ROW, TinyWidget::class.java to WidgetLayout.TINY,
        )
        val density = context.resources.displayMetrics.density
        for ((provider, kind) in providers) {
            val width = kind.width.toInt()
            val height = kind.height.toInt()
            val name = provider.simpleName
            val id = host.allocateAppWidgetId()
            waitFor("$name, прив'язка") { manager.bindAppWidgetIdIfAllowed(id, ComponentName(context, provider), options(width, height)) }
            for (night in listOf(false, true)) {
                val view = create(provider, night, id)
                waitFor("$name, зображення") { images(view).let { (light, dark) -> light?.drawable != null && dark?.drawable != null } }
                val (light, dark) = images(view)
                assertEquals("$name, світла тема", if (night) View.GONE else View.VISIBLE, light.visibility)
                assertEquals("$name, темна тема", if (night) View.VISIBLE else View.GONE, dark.visibility)
                val w = (width * density).toInt()
                val h = (height * density).toInt()
                instrumentation.runOnMainSync {
                    view.setPadding(0, 0, 0, 0)
                    view.measure(View.MeasureSpec.makeMeasureSpec(w, View.MeasureSpec.EXACTLY), View.MeasureSpec.makeMeasureSpec(h, View.MeasureSpec.EXACTLY))
                    view.layout(0, 0, w, h)
                    val bitmap = Bitmap.createBitmap(w, h, Bitmap.Config.ARGB_8888)
                    view.draw(Canvas(bitmap))
                    File(folder, "host_${name}_${if (night) "dark" else "light"}.png").outputStream().use { bitmap.compress(Bitmap.CompressFormat.PNG, 100, it) }
                }
                assertNotNull("$name без опису", view.findViewById<View>(android.R.id.background).contentDescription)
            }
            // Після розтягування картка зберігає пропорції, стоїть по центру, а навколо прозоро.
            manager.updateAppWidgetOptions(id, options(width * 5 / 4, height * 2))
            val view = create(provider, false, id)
            val size = kind.width * kind.scale(width * 5f / 4, height * 2f, context.resources.configuration.smallestScreenWidthDp.toFloat())
            waitFor("$name, новий розмір") { images(view).first?.drawable?.let { kotlin.math.abs(it.intrinsicWidth - size * density) < 3 } == true }
            instrumentation.runOnMainSync {
                val drawable = images(view).first.drawable
                assertEquals("$name, пропорції", width.toFloat() / height, drawable.intrinsicWidth.toFloat() / drawable.intrinsicHeight, 0.03f)
                val w = (width * 5 / 4 * density).toInt()
                val h = (height * 2 * density).toInt()
                view.setPadding(0, 0, 0, 0)
                view.measure(View.MeasureSpec.makeMeasureSpec(w, View.MeasureSpec.EXACTLY), View.MeasureSpec.makeMeasureSpec(h, View.MeasureSpec.EXACTLY))
                view.layout(0, 0, w, h)
                val bitmap = Bitmap.createBitmap(w, h, Bitmap.Config.ARGB_8888)
                view.draw(Canvas(bitmap))
                val rows = (0 until h).filter { Color.alpha(bitmap.getPixel(w / 2, it)) > 128 }
                val columns = (0 until w).filter { Color.alpha(bitmap.getPixel(it, h / 2)) > 128 }
                assertEquals("$name, натуральний розмір", drawable.intrinsicWidth.toFloat(), columns.size.toFloat(), 2f)
                assertEquals("$name, по центру вертикально", rows.first().toFloat(), (h - 1 - rows.last()).toFloat(), 2f)
                assertEquals("$name, по центру горизонтально", columns.first().toFloat(), (w - 1 - columns.last()).toFloat(), 2f)
                assertTrue("$name, навколо прозоро", rows.first() > 0)
            }
        }
        runBlocking { (context as io.github.jalexsir.ewidget.app.App).widgets.updateAll() }
    }
}
