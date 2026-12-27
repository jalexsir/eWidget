package io.github.jalexsir.ewidget.app

import android.app.Application
import android.content.Context
import io.github.jalexsir.ewidget.app.background.AlarmScheduler
import io.github.jalexsir.ewidget.app.background.RefreshWorker
import io.github.jalexsir.ewidget.app.data.AlertRepository
import io.github.jalexsir.ewidget.app.data.HttpClient
import io.github.jalexsir.ewidget.app.data.JsonStore
import io.github.jalexsir.ewidget.app.data.ScheduleRepository
import io.github.jalexsir.ewidget.app.data.SettingsRepository
import io.github.jalexsir.ewidget.app.debug.SampleData
import io.github.jalexsir.ewidget.app.notify.AlertNotifier
import io.github.jalexsir.ewidget.app.notify.Notifier
import io.github.jalexsir.ewidget.app.push.TopicSubscription
import io.github.jalexsir.ewidget.app.widget.WidgetUpdater
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.launch

class App : Application() {
    /** Переживає екрани: перевірка й запис мають закінчитися. */
    val scope = CoroutineScope(SupervisorJob() + Dispatchers.Default)

    val store by lazy { JsonStore(filesDir) }
    val http by lazy { SampleData.wrap(HttpClient) }
    val settings by lazy { SettingsRepository(store) }
    val schedule by lazy { ScheduleRepository(store, settings, http) }
    val alerts by lazy { AlertRepository(store, settings, http) }
    val notifier by lazy { Notifier(this, store) }
    val alertNotifier by lazy { AlertNotifier(this) }
    val topics by lazy { TopicSubscription(this) }
    val widgets by lazy { WidgetUpdater(this) }
    val alarms by lazy { AlarmScheduler(this) }
    val updates by lazy { UpdateCenter(this) }
    val refresher by lazy { Refresher(this) }

    override fun onCreate() {
        super.onCreate()
        notifier.createChannels()
        alertNotifier.createChannels()
        scope.launch { topics.sync() }
        RefreshWorker.schedule(this)
    }
}

val Context.app: App get() = applicationContext as App
