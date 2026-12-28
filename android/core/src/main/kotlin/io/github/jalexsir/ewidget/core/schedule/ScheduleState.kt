package io.github.jalexsir.ewidget.core.schedule

import io.github.jalexsir.ewidget.core.place.Place
import io.github.jalexsir.ewidget.core.time.MINUTE
import kotlinx.serialization.SerialName
import kotlinx.serialization.Serializable

const val SLOT = 30
const val SLOTS = 48

@Serializable
enum class Power {
    @SerialName("on") ON,
    @SerialName("off") OFF,
    @SerialName("possible") POSSIBLE,
}

/** Доба з 48 півгодин. [unknown] — графіка ще немає, [emergency] — екстрені відключення. */
@Serializable
data class Day(
    val date: String,
    val cells: List<Power>,
    val published: Boolean = false,
    val sourceAt: Long? = null,
    val unknown: Boolean = false,
    val emergency: Boolean = false,
) {
    val isValid: Boolean get() = DATE.matches(date) && cells.size == SLOTS

    /** День екстрених відключень або без даних не має годин, які можна порівнювати. */
    val isComparable: Boolean get() = !emergency && !unknown

    companion object {
        private val DATE = Regex("""\d{4}-\d{2}-\d{2}""")

        fun empty(date: String) = Day(date, List(SLOTS) { Power.ON })
    }
}

/** Зміна графіка; діє до півночі. */
@Serializable
data class Change(val date: String, val fromHours: Double?, val changedAt: Long)

/** Поточне відключення стало коротшим: [newEnd] раніше за [oldEnd]. */
@Serializable
data class Shortening(val date: String, val oldEnd: Int, val newEnd: Int, val detectedAt: Long)

/** Відколи опублікований графік зник із відповідей. */
@Serializable
data class MissingSince(val today: Long? = null, val tomorrow: Long? = null)

@Serializable
data class ScheduleState(
    val placeId: String,
    val today: Day,
    val tomorrow: Day?,
    val checkedAt: Long,
    val change: Change? = null,
    val shortening: Shortening? = null,
    val missingSince: MissingSince = MissingSince(),
    val group: String? = null,
    val emergencyNotified: Boolean = false,
    val version: Int = VERSION,
) {
    fun isValid(place: Place, now: Long): Boolean = version == VERSION && placeId == place.id &&
        checkedAt <= now + CLOCK_SKEW && now - checkedAt <= CACHE_LIFE && today.isValid && tomorrow?.isValid != false

    /** Після опівночі відомий графік на завтра стає сьогоднішнім. */
    fun rolledTo(date: String): ScheduleState {
        if (today.date == date || tomorrow?.date != date) return this
        return copy(
            today = tomorrow, tomorrow = null, change = null, shortening = null,
            missingSince = MissingSince(today = missingSince.tomorrow),
        )
    }

    companion object {
        const val VERSION = 1
        const val CACHE_LIFE = 24 * 60 * MINUTE
        const val CLOCK_SKEW = 5 * MINUTE
    }
}

/** Визначена київська адреса. Група підтверджує, що id досі вказують на неї. */
@Serializable
data class AddressRef(val placeId: String, val streetId: String, val district: String, val houseId: String, val group: String)

/** Відповідь джерела; [address] є лише в Києва. */
data class FreshSchedule(val today: Day, val tomorrow: Day?, val group: String? = null, val address: AddressRef? = null)
