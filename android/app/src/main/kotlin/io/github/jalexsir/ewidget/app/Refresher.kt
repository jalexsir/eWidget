package io.github.jalexsir.ewidget.app

import io.github.jalexsir.ewidget.app.data.FetchResult
import io.github.jalexsir.ewidget.core.place.Place
import kotlinx.coroutines.async
import kotlinx.coroutines.coroutineScope

/** Усе, що відбувається після нових даних або на межі стану: сповіщення, віджети, наступний будильник. */
class Refresher(private val app: App) {

    /** Перевіряє графік і тривогу. */
    suspend fun refresh(): FetchResult = coroutineScope {
        val alert = async { app.alerts.check() }
        val result = app.schedule.refresh()
        alert.await()
        announce(result)
        redraw()
        result
    }

    /** Перше налаштування або зміна місця. */
    suspend fun choose(place: Place): FetchResult {
        val result = app.schedule.choose(place)
        if (app.settings.get().place == place) {
            app.notifier.placeChanged(System.currentTimeMillis())
            app.alerts.load()
            app.alerts.check()
        }
        announce(result)
        redraw()
        return result
    }

    suspend fun checkAlert() {
        val before = app.alerts.state.value
        app.alerts.check()
        val after = app.alerts.state.value
        if (before?.level != after?.level || before?.lastFailureAt != after?.lastFailureAt) redraw()
    }

    /** Межа відключення, північ, нагадування, перезавантаження: мережа не потрібна. */
    suspend fun wake() {
        app.schedule.load()
        app.alerts.load()
        redraw()
    }

    private suspend fun announce(result: FetchResult) {
        val settings = app.settings.get()
        val place = settings.place ?: return
        if (result is FetchResult.Success && result.state.placeId == place.id) app.notifier.changes(settings, place, result.state, result.events)
    }

    suspend fun redraw() {
        app.notifier.dueReminders(app.settings.get(), app.schedule.load())
        app.widgets.updateAll()
        app.alarms.schedule()
    }
}
