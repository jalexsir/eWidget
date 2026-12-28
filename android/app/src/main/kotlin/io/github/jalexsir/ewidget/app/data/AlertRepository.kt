package io.github.jalexsir.ewidget.app.data

import io.github.jalexsir.ewidget.app.BuildConfig
import io.github.jalexsir.ewidget.core.alert.AlertDecision
import io.github.jalexsir.ewidget.core.alert.AlertParser
import io.github.jalexsir.ewidget.core.alert.AlertPush
import io.github.jalexsir.ewidget.core.alert.AlertRules
import io.github.jalexsir.ewidget.core.alert.AlertState
import io.github.jalexsir.ewidget.core.alert.AlertUpdate
import io.github.jalexsir.ewidget.core.net.Http
import io.github.jalexsir.ewidget.core.place.where
import io.github.jalexsir.ewidget.core.time.MINUTE
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.sync.Mutex
import kotlinx.coroutines.sync.withLock
import java.io.IOException

/** Власна перевірка тривог у дзеркалі, яке не потребує ключа. */
class AlertRepository(
    private val store: JsonStore,
    private val settings: SettingsRepository,
    private val http: Http,
    private val clock: () -> Long = System::currentTimeMillis,
    private val notices: Boolean = BuildConfig.ALERT_NOTICES,
) {
    private val checking = Mutex()
    private var pausedUntil = 0L
    private val current = MutableStateFlow<AlertState?>(null)
    val state: StateFlow<AlertState?> = current

    suspend fun load(): AlertState? {
        val city = settings.get().place?.city
        return store.read(Files.ALERT, AlertState.serializer())?.takeIf { it.city == city }.also { current.value = it }
    }

    suspend fun check(): AlertDecision? = checking.withLock {
        val city = settings.get().place?.where ?: return null
        val now = clock()
        if (now < pausedUntil && pausedUntil - now <= MAX_PAUSE) return null
        try {
            val reply = http.get(MIRROR + city.alertRegion, mapOf("Accept" to "application/json"), TIMEOUT)
            if (reply.status == 429) pausedUntil = now + pauseOf(reply.body)
            val parsed = AlertParser.parse(reply)
            // Годинник телефона може помилятися, а стан від сервера має власний час.
            val checkedAt = (reply.date ?: clock()) - AlertParser.snapshotAge(reply)
            val saved = store.read(Files.ALERT, AlertState.serializer())
            accept(AlertRules.ownUpdate(saved, city.code, parsed, checkedAt))
        } catch (_: IOException) {
            store.update(Files.ALERT, AlertState.serializer()) { saved -> AlertRules.failed(saved, now).also { current.value = it } }
            null
        }
    }

    /** Повідомлення сервера. Невідомий формат або давній стан спершу перевіряється в джерелі. */
    suspend fun push(data: Map<String, String>): AlertDecision? {
        val update = AlertPush.parse(data) ?: return check()
        if (update.city != settings.get().place?.city) return null
        val own = if (AlertRules.needsConfirmation(update, clock())) check() else null
        return own ?: accept(update)
    }

    private suspend fun accept(update: AlertUpdate): AlertDecision? {
        val current = settings.get()
        val city = current.place?.city ?: return null
        var decision: AlertDecision? = null
        val saved = store.update(Files.ALERT, AlertState.serializer()) { old ->
            val next = AlertRules.accept(old, update, city, clock())
            // Показане записується до показу, щоб після збою не повторитися.
            decision = when {
                next?.notice == null -> next
                notices && current.alertNotices -> next.copy(state = next.state.copy(notified = next.state.key))
                else -> next.copy(notice = null)
            }
            // Той самий знімок ще раз підтверджує, що джерело відповідає.
            val state = decision?.state ?: old?.takeIf { it.city == city }?.let { if (update.pushed) it else it.copy(lastFailureAt = null) }
            state.also { this.current.value = it }
        }
        return if (saved) decision else decision?.copy(notice = null)
    }

    private fun pauseOf(body: String): Long {
        val seconds = SECONDS.find(body)?.groupValues?.get(1)?.toLongOrNull() ?: 0
        return maxOf(MINUTE, (seconds + 2) * 1000).coerceAtMost(MAX_PAUSE)
    }

    private companion object {
        const val MIRROR = "https://siren.pp.ua/api/v3/alerts/"
        const val TIMEOUT = 5_000
        const val MAX_PAUSE = 15 * MINUTE
        val SECONDS = Regex("""(\d+)\s*second""", RegexOption.IGNORE_CASE)
    }
}
