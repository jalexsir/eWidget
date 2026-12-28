package io.github.jalexsir.ewidget.app.widget

import android.appwidget.AppWidgetManager
import android.appwidget.AppWidgetProvider
import android.content.Context
import android.os.Bundle
import io.github.jalexsir.ewidget.app.app
import kotlinx.coroutines.launch

/** Чотири віджети відрізняються лише початковим розміром; розкладку вибирає фактичний. */
abstract class EWidgetProvider : AppWidgetProvider() {
    override fun onUpdate(context: Context, manager: AppWidgetManager, ids: IntArray) = update(context, ids)

    override fun onAppWidgetOptionsChanged(context: Context, manager: AppWidgetManager, id: Int, options: Bundle) =
        update(context, intArrayOf(id))

    private fun update(context: Context, ids: IntArray) {
        val pending = goAsync()
        context.app.scope.launch {
            try {
                context.app.widgets.update(ids)
                context.app.alarms.schedule()
            } finally {
                pending.finish()
            }
        }
    }
}

class ScheduleWidget : EWidgetProvider()

class RingWidget : EWidgetProvider()

class RowWidget : EWidgetProvider()

class TinyWidget : EWidgetProvider()
