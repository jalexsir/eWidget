package io.github.jalexsir.ewidget.core.schedule

import io.github.jalexsir.ewidget.core.place.Place
import io.github.jalexsir.ewidget.core.place.textHash
import io.github.jalexsir.ewidget.core.time.DAY_MINUTES
import io.github.jalexsir.ewidget.core.time.KyivTime
import io.github.jalexsir.ewidget.core.time.MINUTE

/** Нова сума відключень; [from] null — графік з'явився вперше. */
data class DayEvent(val id: String, val from: Int?, val to: Int, val returnAt: Int? = null)

/** Що змінилося порівняно з попередньою перевіркою. Перша перевірка подій не має. */
data class ScheduleEvents(val today: DayEvent? = null, val tomorrow: DayEvent? = null, val emergency: Boolean? = null)

data class Merged(val state: ScheduleState, val events: ScheduleEvents)

object ScheduleMerger {
    private const val CONFIRM_MISSING = 5 * MINUTE

    private class Confirmed(val day: Day?, val since: Long?)
    private class Outage(val oldEnd: Int, val newEnd: Int?)

    fun merge(previous: ScheduleState?, fresh: FreshSchedule, place: Place, now: Long): Merged {
        val (date, minute) = KyivTime.parts(now)
        val oldToday = previous?.today?.takeIf { it.date == date }
        val oldTomorrow = previous?.tomorrow?.takeIf { it.date == KyivTime.shiftDate(date, 1) }
        val confirmedToday = confirm(oldToday, fresh.today, previous?.missingSince?.today, now)
        val today = confirmedToday.day!!
        // Під час екстрених відключень графік на завтра не діє, тож відкидається одразу.
        val halted = today.emergency || fresh.tomorrow?.emergency == true
        val tomorrow = if (halted) Confirmed(null, null) else confirm(oldTomorrow, fresh.tomorrow, previous?.missingSince?.tomorrow, now)
        val before = oldToday?.takeIf { today.isComparable && it.isComparable }
        val events = if (previous == null) ScheduleEvents() else findEvents(before, oldTomorrow, today, tomorrow.day, minute)
        val state = ScheduleState(
            placeId = place.id,
            today = today,
            tomorrow = tomorrow.day,
            checkedAt = now,
            change = if (today.isComparable) findChange(before, previous?.change, today, now) else null,
            shortening = if (today.isComparable) findShortening(before, previous?.shortening, today, minute, now) else null,
            missingSince = MissingSince(confirmedToday.since, tomorrow.since),
            group = fresh.group,
        )
        // Про початок екстрених відключень і про графік після них сповіщаємо по одному разу.
        val notified = previous?.emergencyNotified == true
        return when {
            today.emergency -> Merged(state.copy(emergencyNotified = true), events.copy(emergency = true.takeUnless { notified }))
            notified && today.published -> Merged(state, events.copy(emergency = false))
            else -> Merged(state.copy(emergencyNotified = notified), events)
        }
    }

    // Опублікований графік зникає лише після двох відповідей без нього.
    private fun confirm(previous: Day?, fresh: Day?, missingSince: Long?, now: Long): Confirmed = when {
        fresh?.published == true || previous?.published != true -> Confirmed(fresh, null)
        missingSince != null && now - missingSince >= CONFIRM_MISSING -> Confirmed(fresh, null)
        else -> Confirmed(previous, missingSince ?: now)
    }

    // Відключення, яке триває за старим графіком, і його новий кінець.
    private fun currentOutage(before: Day, after: Day, minute: Int): Outage? {
        val old = periodAt(before.cells, minute)?.takeIf { it.state == Power.OFF } ?: return null
        val fresh = periodsOf(after.cells).lastOrNull {
            it.state == Power.OFF && it.start <= minute && it.start < old.end && it.end > old.start
        }
        return Outage(old.end, fresh?.end)
    }

    private fun findShortening(previous: Day?, saved: Shortening?, today: Day, minute: Int, now: Long): Shortening? {
        val outage = previous?.let { currentOutage(it, today, minute) }
        if (outage?.newEnd != null && outage.newEnd < outage.oldEnd) {
            return Shortening(today.date, outage.oldEnd, outage.newEnd, now)
        }
        return saved?.takeIf { it.date == today.date && periodsOf(today.cells).any { p -> p.state == Power.OFF && p.end == it.newEnd } }
    }

    private fun findChange(previous: Day?, saved: Change?, today: Day, now: Long): Change? {
        if (previous != null && previous.cells != today.cells) {
            val before = offMinutes(previous.cells)
            return Change(today.date, if (before == offMinutes(today.cells)) null else before / 60.0, now)
        }
        return saved?.takeIf { it.date == today.date }
    }

    private fun findEvents(oldToday: Day?, oldTomorrow: Day?, today: Day, tomorrow: Day?, minute: Int): ScheduleEvents {
        val todayEvent = oldToday?.takeIf { offPattern(it) != offPattern(today) }?.let {
            val newEnd = currentOutage(it, today, minute)?.run { newEnd?.takeIf { end -> end != oldEnd } }
            val returns = newEnd != null && (newEnd < DAY_MINUTES || tomorrow?.cells?.first() == Power.ON)
            DayEvent(
                "today-${today.date}-${fingerprint(it, today)}",
                offMinutes(it.cells), offMinutes(today.cells), newEnd.takeIf { returns },
            )
        }
        val tomorrowEvent = tomorrow?.takeUnless { oldTomorrow != null && offPattern(oldTomorrow) == offPattern(it) }?.let {
            DayEvent(
                "tomorrow-${it.date}-${fingerprint(oldTomorrow, it)}",
                oldTomorrow?.let { old -> offMinutes(old.cells) }, offMinutes(it.cells),
            )
        }
        return ScheduleEvents(todayEvent, tomorrowEvent)
    }

    // Однакова зміна дає однаковий відбиток, тож повторне сповіщення замінить попереднє.
    private fun fingerprint(vararg days: Day?) = textHash(days.joinToString("|") { it?.let(::offPattern) ?: "none" })

    private fun offPattern(day: Day) = day.cells.joinToString(",") { "${it == Power.OFF}" }
}
