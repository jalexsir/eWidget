package io.github.jalexsir.ewidget.app.data

import io.github.jalexsir.ewidget.core.alert.AlertState
import io.github.jalexsir.ewidget.core.place.Place
import io.github.jalexsir.ewidget.core.schedule.AddressRef
import io.github.jalexsir.ewidget.core.schedule.ScheduleState
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.filterNotNull

class SettingsRepository(private val store: JsonStore) {
    private val latest = MutableStateFlow<Settings?>(null)

    /** Останнє прочитане значення. */
    val current: Settings? get() = latest.value

    /** Перше значення надходить після читання файлу. */
    val settings: Flow<Settings> = latest.filterNotNull()

    suspend fun get(): Settings = latest.value ?: read().also { latest.compareAndSet(null, it) }

    suspend fun update(change: (Settings) -> Settings): Boolean {
        var saved: Settings? = null
        val success = store.update(FILE, Settings.serializer()) { old ->
            change((old ?: Settings()).corrected()).corrected().also { saved = it }
        }
        if (success) latest.value = saved
        return success
    }

    /**
     * Місце рівно одне, тому дані попереднього видаляються. Тривога стосується міста,
     * а не адреси, і лишається, якщо місто те саме.
     */
    suspend fun setPlace(place: Place): Boolean {
        val old = get().place
        if (old?.id == place.id) return update { it.copy(place = place) }
        if (!update { it.copy(place = place) }) return false
        store.update(Files.SCHEDULE, ScheduleState.serializer()) { null }
        store.update(Files.ADDRESS, AddressRef.serializer()) { null }
        store.update(Files.NOTICES, NoticeLog.serializer()) { null }
        if (old?.city != place.city) store.update(Files.ALERT, AlertState.serializer()) { null }
        return true
    }

    private suspend fun read() = (store.read(FILE, Settings.serializer()) ?: Settings()).corrected()

    private companion object {
        const val FILE = "settings.json"
    }
}
