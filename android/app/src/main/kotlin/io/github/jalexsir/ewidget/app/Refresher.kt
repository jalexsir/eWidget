package io.github.jalexsir.ewidget.app

import io.github.jalexsir.ewidget.app.data.FetchResult
import io.github.jalexsir.ewidget.core.place.Place
import kotlinx.coroutines.async
import kotlinx.coroutines.coroutineScope
import kotlinx.coroutines.launch

/** Усе, що відбувається після нових даних або на межі стану: сповіщення, віджети, наступний будильник. */
class Refresher(private val app: App) {

    /** Перевіряє графік і тривогу. */
    suspend fun refresh(): FetchResult = coroutineScope {
        val alert = async { checkedAlert() }
        val result = app.schedule.refresh()
        alert.await()
        app.topics.sync()
        announce(result)
        redraw()
        result
    }

    /** Перше налаштування або зміна місця. */
    suspend fun choose(place: Place): FetchResult {
        val city = app.settings.get().place?.city
        val result = app.schedule.choose(place)
        if (app.settings.get().place == place) {
            app.notifier.placeChanged(System.currentTimeMillis())
            app.alerts.load()
            if (city != place.city) app.alertNotifier.cancel()
            checkedAlert()
            app.scope.launch { app.topics.sync() }
        }
        announce(result)
        redraw()
        return result
    }

    suspend fun checkAlert() {
        val before = app.alerts.state.value
        checkedAlert()
        val after = app.alerts.state.value
        if (before?.level != after?.level || before?.lastFailureAt != after?.lastFailureAt) redraw()
    }

    /** Повідомлення сервера про тривогу; застосунок може бути закрито. */
    suspend fun pushed(data: Map<String, String>) {
        app.alerts.load()
        app.alerts.push(data)?.let { app.alertNotifier.show(it, app.settings.get()) }
        redraw()
    }

    private suspend fun checkedAlert() {
        app.alerts.check()?.let { app.alertNotifier.show(it, app.settings.get()) }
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
