package io.github.jalexsir.ewidget.core.schedule

import io.github.jalexsir.ewidget.core.place.Place
import io.github.jalexsir.ewidget.core.place.where
import io.github.jalexsir.ewidget.core.time.DAY_MINUTES
import io.github.jalexsir.ewidget.core.time.KyivTime
import io.github.jalexsir.ewidget.core.time.MINUTE
import io.github.jalexsir.ewidget.core.time.clock
import io.github.jalexsir.ewidget.core.time.hoursText

/** [at] null — показати зараз. */
data class Notice(val id: String, val title: String, val body: String, val at: Long? = null)

object NoticePlan {
    /** З [from] до [to] години сповіщення без звуку; однакові години — тиші немає. */
    fun isQuiet(at: Long, from: Int, to: Int): Boolean {
        val hour = KyivTime.parts(at).minute / 60
        return if (from > to) hour >= from || hour < to else hour in from until to
    }

    fun changes(place: Place, state: ScheduleState, events: ScheduleEvents): List<Notice> = buildList {
        val label = place.where.notice(place, state.group)
        val date = state.today.date
        fun add(name: String, title: String, body: String) = add(Notice(idOf(place, name), title, body))
        when (events.emergency) {
            true -> add("emergency-on-$date", "⚡❌ Екстрені відключення", "Графіки не діють ($label)")
            false -> {
                val total = offMinutes(state.today.cells)
                val body = if (total > 0) "Сьогодні ${hoursText(total)} без світла" else "Сьогодні без відключень"
                add("emergency-off-$date", "⚡ Графіки знову діють · $label", body)
            }
            null -> Unit
        }
        events.today?.let { add(it.id, "Графік змінено · $label", changeText(it)) }
        events.tomorrow?.let {
            val appeared = if (it.to > 0) "Завтра ${hoursText(it.to)} без світла" else "Завтра без відключень 🎉"
            if (it.from == null) add(it.id, "Графік на завтра · $label", appeared)
            else add(it.id, "Завтра змінено · $label", changeText(it))
        }
    }

    private fun changeText(event: DayEvent): String {
        val from = event.from ?: 0
        val text = if (from == event.to) "Відключення перенесено, всього ${hoursText(from)}" else {
            val was = if (from > 0) hoursText(from) else "без відключень"
            val now = if (event.to > 0) "стало ${hoursText(event.to)}" else "тепер без відключень"
            "Було $was, $now"
        }
        return event.returnAt?.let { "$text. Світло о ${clock(it)}" } ?: text
    }

    /** Нагадування за [lead] хвилин до кожного точного вимкнення й повернення світла. */
    fun reminders(place: Place, state: ScheduleState, lead: Int, now: Long): List<Notice> {
        if (!state.today.isComparable) return emptyList()
        val label = place.where.notice(place, state.group)
        val cells = state.today.cells + state.tomorrow?.cells.orEmpty()
        return cells.zipWithNext().mapIndexedNotNull { i, (before, cell) ->
            if (before == cell || before == Power.POSSIBLE || cell == Power.POSSIBLE) return@mapIndexedNotNull null
            val minute = (i + 1) * SLOT
            val date = (if (minute < DAY_MINUTES) state.today else state.tomorrow!!).date
            val at = KyivTime.moment(date, minute % DAY_MINUTES) - lead * MINUTE
            if (at - now <= MINUTE / 2) return@mapIndexedNotNull null
            val off = cell == Power.OFF
            Notice(
                id = idOf(place, "reminder-$date-${minute % DAY_MINUTES}-${if (off) "off" else "on"}"),
                title = "${if (off) "Відключення" else "Світло"} за $lead хв · $label",
                body = "Світло ${if (off) "зникне" else "увімкнуть"} о ${clock(minute)}",
                at = at,
            )
        }
    }

    private fun idOf(place: Place, name: String) = "ewidget-${place.id}-$name"
}
