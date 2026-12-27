package io.github.jalexsir.ewidget.app.ui

import android.app.Application
import androidx.lifecycle.AndroidViewModel
import androidx.lifecycle.viewModelScope
import io.github.jalexsir.ewidget.app.app
import io.github.jalexsir.ewidget.app.data.FetchResult
import io.github.jalexsir.ewidget.app.data.Settings
import io.github.jalexsir.ewidget.app.debug.SampleData
import io.github.jalexsir.ewidget.core.alert.AlertLevel
import io.github.jalexsir.ewidget.core.alert.AlertRules
import io.github.jalexsir.ewidget.core.alert.ShownAlert
import io.github.jalexsir.ewidget.core.place.AddressParser
import io.github.jalexsir.ewidget.core.place.AddressProblem
import io.github.jalexsir.ewidget.core.place.Place
import io.github.jalexsir.ewidget.core.place.ProblemKind
import io.github.jalexsir.ewidget.core.time.MINUTE
import io.github.jalexsir.ewidget.core.view.Content
import io.github.jalexsir.ewidget.core.view.Messages
import kotlinx.coroutines.delay
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.SharingStarted
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.combine
import kotlinx.coroutines.flow.stateIn
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.launch

data class SetupState(val text: String = "", val busy: Boolean = false, val error: String? = null, val options: List<String> = emptyList())

data class MainState(val settings: Settings, val content: Content, val refreshing: Boolean)

class MainViewModel(application: Application) : AndroidViewModel(application) {
    private val app = application.app
    private val clock = MutableStateFlow(System.currentTimeMillis())
    private val refreshing = MutableStateFlow(false)
    private var refreshedAt = 0L

    /** Перегляд вигляду тривоги: лише на екрані, без сповіщень і віджетів. */
    val preview = MutableStateFlow<AlertLevel?>(null)
    val setup = MutableStateFlow(SetupState())

    /** Порада звірити чергу або групу після зміни місця. */
    val verify = MutableStateFlow(false)
    val update = app.updates.available

    /** null, доки не прочитано налаштування. */
    val state: StateFlow<MainState?> = combine(app.settings.settings, app.schedule.state, app.alerts.state, clock, combine(preview, refreshing, ::Pair)) {
            settings, schedule, alert, now, (preview, refreshing) ->
        val shown = preview?.let { ShownAlert(it, now - 10 * MINUTE, now) } ?: AlertRules.shown(alert, now, inApp = true)
        MainState(settings, Content.of(settings.place, schedule, shown, now), refreshing)
    }.stateIn(viewModelScope, SharingStarted.Eagerly, null)

    init {
        viewModelScope.launch {
            app.schedule.load()
            app.alerts.load()
            app.settings.get()
        }
    }

    /** Працює, доки екран видно: щохвилини оновлює відлік і перевіряє тривогу. */
    suspend fun watch() {
        clock.value = System.currentTimeMillis()
        refresh()
        while (true) {
            delay(MINUTE - System.currentTimeMillis() % MINUTE + 50)
            clock.value = System.currentTimeMillis()
            if (System.currentTimeMillis() - refreshedAt >= 15 * MINUTE) refresh() else app.scope.launch { app.refresher.checkAlert() }
        }
    }

    fun refresh() {
        val now = System.currentTimeMillis()
        if (refreshing.value || now - refreshedAt in 0 until 1000) return
        refreshedAt = now
        app.scope.launch {
            if (app.settings.get().place == null) return@launch
            refreshing.value = true
            try {
                app.refresher.refresh()
            } finally {
                refreshing.value = false
                clock.value = System.currentTimeMillis()
            }
        }
        app.scope.launch { app.updates.check() }
    }

    fun type(text: String) = setup.update { SetupState(text) }

    fun openPlace() = setup.update { SetupState(state.value?.settings?.place?.input.orEmpty()) }

    /** Запропонована назва замінює в тексті те, що треба було уточнити. */
    fun pick(option: String) {
        val text = setup.value.text
        val address = try {
            AddressParser.parse(text)
        } catch (_: AddressProblem) {
            return
        }
        val isStreet = !option.first().isDigit()
        val street = if (',' in text) text.substringBefore(',') else (listOfNotNull(address.typeWord) + address.words).joinToString(" ")
        type(if (isStreet) "$option, ${address.house}" else "$street, $option")
        submit()
    }

    fun submit() {
        val text = setup.value.text
        if (setup.value.busy) return
        val place = Place.of(text)
        val problem = Messages.forInput(text)
        if (problem != null || place == null) return setup.update { it.copy(error = problem ?: Messages.EMPTY) }
        verify.value = false
        setup.update { it.copy(busy = true, error = null, options = emptyList()) }
        app.scope.launch {
            val result = app.refresher.choose(place)
            clock.value = System.currentTimeMillis()
            when (result) {
                is FetchResult.Success -> {
                    verify.value = true
                    setup.value = SetupState(text)
                }
                is FetchResult.Problem -> setup.update {
                    val options = result.problem.options.takeIf {
                        result.problem.kind == ProblemKind.STREET_AMBIGUOUS || result.problem.kind == ProblemKind.ENTRANCE_NEEDED
                    }
                    it.copy(busy = false, error = Messages.forProblem(result.problem), options = options.orEmpty())
                }
                FetchResult.Offline -> setup.update { it.copy(busy = false, error = Messages.OFFLINE) }
            }
        }
    }

    fun change(change: (Settings) -> Settings) {
        app.scope.launch {
            val old = app.settings.get()
            app.settings.update(change)
            val new = app.settings.get()
            if (old.reminders != new.reminders || old.reminderMinutes != new.reminderMinutes) app.notifier.remindersChanged(System.currentTimeMillis())
            app.refresher.redraw()
        }
    }

    fun sample(mode: Int) {
        SampleData.mode = mode
        refreshedAt = 0
        refresh()
    }
}
