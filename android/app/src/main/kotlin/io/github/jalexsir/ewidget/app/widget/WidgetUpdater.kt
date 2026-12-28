package io.github.jalexsir.ewidget.app.widget

import android.app.PendingIntent
import android.appwidget.AppWidgetManager
import android.content.ComponentName
import android.content.Intent
import android.content.res.Configuration
import android.os.Build
import android.os.Bundle
import android.util.SizeF
import android.widget.RemoteViews
import io.github.jalexsir.ewidget.app.App
import io.github.jalexsir.ewidget.app.BuildConfig
import io.github.jalexsir.ewidget.app.MainActivity
import io.github.jalexsir.ewidget.app.R
import io.github.jalexsir.ewidget.app.render.Palette
import io.github.jalexsir.ewidget.app.render.WidgetRenderer
import io.github.jalexsir.ewidget.app.render.WidgetSize
import io.github.jalexsir.ewidget.core.alert.AlertRules
import io.github.jalexsir.ewidget.core.view.Content
import kotlinx.coroutines.sync.Mutex
import kotlinx.coroutines.sync.withLock

class WidgetUpdater(private val app: App) {
    private val manager = AppWidgetManager.getInstance(app)
    private val drawing = Mutex()

    private val ids get() = PROVIDERS.flatMap { manager.getAppWidgetIds(ComponentName(app, it)).toList() }
    val count: Int get() = ids.size

    suspend fun updateAll() = update(ids.toIntArray())

    suspend fun update(ids: IntArray) {
        if (ids.isEmpty()) return
        // По черзі: пізніше малювання завжди має новіші дані.
        drawing.withLock {
            val settings = app.settings.get()
            val now = System.currentTimeMillis()
            val content = Content.of(settings.place, app.schedule.load(), AlertRules.shown(app.alerts.load(), now, inApp = false), now)
            for (id in ids) manager.updateAppWidget(id, views(id, content, settings.themeColor))
        }
    }

    // Обидві теми передаються одразу: layout і layout-night показують кожен своє зображення.
    private fun views(id: Int, content: Content, theme: String?): RemoteViews {
        val size = sizeOf(manager.getAppWidgetOptions(id))
        fun image(dark: Boolean) = WidgetRenderer(Palette(dark, theme), BuildConfig.VERSION_NAME).bitmap(content, size)
        val open = Intent(app, MainActivity::class.java).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
        return RemoteViews(app.packageName, R.layout.widget).apply {
            setImageViewBitmap(R.id.widget_light, image(false))
            setImageViewBitmap(R.id.widget_dark, image(true))
            setContentDescription(android.R.id.background, content.description)
            setOnClickPendingIntent(android.R.id.background, PendingIntent.getActivity(app, 1, open, PendingIntent.FLAG_IMMUTABLE))
        }
    }

    private fun sizeOf(options: Bundle): WidgetSize {
        val metrics = app.resources.displayMetrics
        val landscape = app.resources.configuration.orientation == Configuration.ORIENTATION_LANDSCAPE
        val exact = if (Build.VERSION.SDK_INT >= 33) options.getParcelableArrayList(AppWidgetManager.OPTION_APPWIDGET_SIZES, SizeF::class.java) else null
        val size = exact?.filter { it.width > 0 && it.height > 0 }?.let { sizes ->
            if (landscape) sizes.maxByOrNull { it.width } else sizes.minByOrNull { it.width }
        } ?: run {
            // Вертикально віджет має найменшу ширину й найбільшу висоту, горизонтально навпаки.
            val width = options.getInt(if (landscape) AppWidgetManager.OPTION_APPWIDGET_MAX_WIDTH else AppWidgetManager.OPTION_APPWIDGET_MIN_WIDTH)
            val height = options.getInt(if (landscape) AppWidgetManager.OPTION_APPWIDGET_MIN_HEIGHT else AppWidgetManager.OPTION_APPWIDGET_MAX_HEIGHT)
            if (width > 0 && height > 0) SizeF(width.toFloat(), height.toFloat()) else SizeF(329f, 155f)
        }
        val corner = if (Build.VERSION.SDK_INT >= 31) {
            app.resources.getDimension(android.R.dimen.system_app_widget_background_radius) / metrics.density
        } else 16f
        return WidgetSize(
            size.width, size.height, metrics.density, app.resources.configuration.fontScale, corner,
            // Android обмежує пам'ять двох зображень приблизно 1,5 розміру екрана.
            maxPixels = minOf(2_000_000, metrics.widthPixels * metrics.heightPixels * 7 / 10),
        )
    }

    private companion object {
        val PROVIDERS = listOf(ScheduleWidget::class.java, RingWidget::class.java, RowWidget::class.java, TinyWidget::class.java)
    }
}
