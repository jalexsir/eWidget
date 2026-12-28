package io.github.jalexsir.ewidget.app.widget

import android.appwidget.AppWidgetHost
import android.appwidget.AppWidgetHostView
import android.appwidget.AppWidgetManager
import android.content.ComponentName
import android.content.Context
import android.content.res.Configuration
import android.graphics.Bitmap
import android.graphics.Canvas
import android.os.Bundle
import android.view.View
import android.widget.ImageView
import androidx.test.core.app.ApplicationProvider
import androidx.test.ext.junit.runners.AndroidJUnit4
import androidx.test.platform.app.InstrumentationRegistry
import io.github.jalexsir.ewidget.app.R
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
        instrumentation.uiAutomation.executeShellCommand("appwidget grantbind --package ${context.packageName} --user 0").close()
        Thread.sleep(500)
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
            Triple(ScheduleWidget::class.java, 329, 155), Triple(RingWidget::class.java, 155, 155),
            Triple(RowWidget::class.java, 300, 72), Triple(TinyWidget::class.java, 150, 72),
        )
        for ((provider, width, height) in providers) {
            val name = provider.simpleName
            val id = host.allocateAppWidgetId()
            assertTrue("$name не прив'язано", manager.bindAppWidgetIdIfAllowed(id, ComponentName(context, provider), options(width, height)))
            for (night in listOf(false, true)) {
                val view = create(provider, night, id)
                waitFor("$name, зображення") { images(view).let { (light, dark) -> light?.drawable != null && dark?.drawable != null } }
                val (light, dark) = images(view)
                assertEquals("$name, світла тема", if (night) View.GONE else View.VISIBLE, light.visibility)
                assertEquals("$name, темна тема", if (night) View.VISIBLE else View.GONE, dark.visibility)
                val density = context.resources.displayMetrics.density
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
            // Нові пропорції після зміни розміру.
            manager.updateAppWidgetOptions(id, options(width + 60, height + 60))
            val view = create(provider, false, id)
            waitFor("$name, новий розмір") {
                val drawable = images(view).first?.drawable
                drawable != null && kotlin.math.abs(drawable.intrinsicWidth.toFloat() / drawable.intrinsicHeight - (width + 60f) / (height + 60f)) < 0.03f
            }
        }
        runBlocking { (context as io.github.jalexsir.ewidget.app.App).widgets.updateAll() }
    }
}
