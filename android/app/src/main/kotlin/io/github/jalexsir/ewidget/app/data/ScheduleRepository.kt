package io.github.jalexsir.ewidget.app.data

import io.github.jalexsir.ewidget.core.net.Http
import io.github.jalexsir.ewidget.core.place.AddressProblem
import io.github.jalexsir.ewidget.core.place.Place
import io.github.jalexsir.ewidget.core.place.where
import io.github.jalexsir.ewidget.core.schedule.AddressRef
import io.github.jalexsir.ewidget.core.schedule.FreshSchedule
import io.github.jalexsir.ewidget.core.schedule.Merged
import io.github.jalexsir.ewidget.core.schedule.ScheduleEvents
import io.github.jalexsir.ewidget.core.schedule.ScheduleMerger
import io.github.jalexsir.ewidget.core.schedule.ScheduleState
import io.github.jalexsir.ewidget.core.time.KyivTime
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.sync.Mutex
import kotlinx.coroutines.sync.withLock
import java.io.IOException

sealed interface FetchResult {
    data class Success(val state: ScheduleState, val events: ScheduleEvents) : FetchResult
    data class Problem(val problem: AddressProblem) : FetchResult
    data object Offline : FetchResult
}

class ScheduleRepository(
    private val store: JsonStore,
    private val settings: SettingsRepository,
    private val http: Http,
    private val clock: () -> Long = System::currentTimeMillis,
) {
    private val fetching = Mutex()
    private val current = MutableStateFlow<ScheduleState?>(null)
    val state: StateFlow<ScheduleState?> = current

    /** Збережений стан, якщо він ще чинний. */
    suspend fun load(): ScheduleState? {
        val place = settings.get().place
        val now = clock()
        val saved = place?.let { store.read(Files.SCHEDULE, ScheduleState.serializer()) }
            ?.takeIf { it.isValid(place, now) }?.rolledTo(KyivTime.parts(now).date)
        current.value = saved
        return saved
    }

    suspend fun refresh(): FetchResult = fetching.withLock {
        val place = settings.get().place ?: return FetchResult.Offline
        val fresh = when (val answer = fetch(place)) {
            is Answer.Fresh -> answer.schedule
            is Answer.Failed -> return answer.result
        }
        save(place, fresh)
    }

    /** Адреса стає чинною, лише коли справді знайшлася; черга зберігається й без зв'язку. */
    suspend fun choose(place: Place): FetchResult = fetching.withLock {
        when (val answer = fetch(place)) {
            is Answer.Fresh -> {
                settings.setPlace(place)
                save(place, answer.schedule)
            }
            is Answer.Failed -> {
                if (answer.result == FetchResult.Offline && !place.where.needsLookup && settings.setPlace(place)) load()
                answer.result
            }
        }
    }

    private sealed interface Answer {
        class Fresh(val schedule: FreshSchedule) : Answer
        class Failed(val result: FetchResult) : Answer
    }

    private suspend fun fetch(place: Place): Answer {
        val saved = store.read(Files.ADDRESS, AddressRef.serializer())
        val now = clock()
        return try {
            Answer.Fresh(place.where.source.fetch(http, place, KyivTime.parts(now).date, now, saved))
        } catch (problem: AddressProblem) {
            Answer.Failed(FetchResult.Problem(problem))
        } catch (_: IOException) {
            Answer.Failed(FetchResult.Offline)
        }
    }

    // Стан зберігається до сповіщень: інакше та сама подія надходила б щоразу.
    private suspend fun save(place: Place, fresh: FreshSchedule): FetchResult {
        val now = clock()
        fresh.address?.let { address -> store.update(Files.ADDRESS, AddressRef.serializer()) { address } }
        var merged: Merged? = null
        val saved = store.update(Files.SCHEDULE, ScheduleState.serializer()) { old ->
            val previous = old?.takeIf { it.isValid(place, now) }?.rolledTo(KyivTime.parts(now).date)
            ScheduleMerger.merge(previous, fresh, place, now).also { merged = it }.state
        }
        val (state, events) = merged ?: return FetchResult.Offline
        current.value = state
        return FetchResult.Success(state, if (saved) events else ScheduleEvents())
    }
}
