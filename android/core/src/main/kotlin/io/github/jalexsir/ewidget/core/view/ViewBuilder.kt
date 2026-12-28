package io.github.jalexsir.ewidget.core.view

import io.github.jalexsir.ewidget.core.alert.AlertLevel
import io.github.jalexsir.ewidget.core.alert.ShownAlert
import io.github.jalexsir.ewidget.core.place.Place
import io.github.jalexsir.ewidget.core.place.where
import io.github.jalexsir.ewidget.core.schedule.Period
import io.github.jalexsir.ewidget.core.schedule.Power
import io.github.jalexsir.ewidget.core.schedule.SLOT
import io.github.jalexsir.ewidget.core.schedule.ScheduleState
import io.github.jalexsir.ewidget.core.schedule.WakePlan
import io.github.jalexsir.ewidget.core.schedule.offMinutes
import io.github.jalexsir.ewidget.core.schedule.periodsOf
import io.github.jalexsir.ewidget.core.time.DAY_MINUTES
import io.github.jalexsir.ewidget.core.time.KyivTime
import io.github.jalexsir.ewidget.core.time.clock
import io.github.jalexsir.ewidget.core.time.clockAt
import io.github.jalexsir.ewidget.core.time.countdownText
import io.github.jalexsir.ewidget.core.time.hoursText
import kotlin.math.abs

object ViewBuilder {
    fun build(state: ScheduleState, now: Long, alert: ShownAlert?): ViewState {
        val (date, minute) = KyivTime.parts(now)
        val today = state.today
        val tomorrow = state.tomorrow
        val cells = today.cells + tomorrow?.cells.orEmpty()
        val periods = periodsOf(cells)
        val index = periods.indexOfFirst { it.end > minute && it.state != Power.ON }
        val main = periods.getOrNull(index)
        val following = main?.let { periods.getOrNull(index + 1) }
        val running = main != null && main.start <= minute
        val title = main?.let { titleFor(it, minute) } ?: "До кінця дня без відключень"
        val countdown = main?.let { countdownFor(it, minute, cells.size * SLOT) }
        val soon = state.shortening?.let { it.date == date && abs(minute - it.newEnd) <= WakePlan.SOON_MINUTES } == true
        val total = offMinutes(today.cells)
        val danger = alertView(alert)
        val change = state.change

        val view = ViewState(
            status = statusOf(today.cells[minute / SLOT], soon),
            minute = minute,
            alert = danger,
            total = if (total > 0) "Всього:${hoursText(total)}" else "Без відкл.",
            oldTotal = change?.fromHours?.let { hoursText((it * 60).toInt()) },
            second = when {
                alert?.unconfirmed == true -> UNCONFIRMED
                danger?.checked != null -> danger.checked
                tomorrow != null -> "Завтра:${hoursText(offMinutes(tomorrow.cells))}"
                change != null -> "Змінено ${clockAt(change.changedAt)}"
                else -> "Без змін"
            },
            checkedAt = clockAt(state.checkedAt),
            title = title,
            countdown = countdown,
            soon = soon,
            running = running,
            timeLeft = main?.takeIf { countdown != null }?.let { countdownText((if (running) it.end else it.start) - minute) },
            tomorrow = main != null && if (running) main.end > DAY_MINUTES else main.start >= DAY_MINUTES,
            nextChange = main?.let { clock(if (running) it.end else it.start) },
            headline = headline(title, countdown, running),
            range = main?.let { RangeView(clock(it.start), clock(it.end), "(${hoursText(it.end - it.start)})") },
            then = following?.takeIf { tomorrow == null }
                ?.let { "З ${clock(it.start)} до ${clock(it.end)} ${thenText(it.state)}" },
            rows = chartRows(today.cells, tomorrow?.cells),
            unconfirmed = alert?.unconfirmed == true,
        )
        return if (today.emergency) emergency(view, alert) else view
    }

    // Години екстрених відключень невідомі, тож жодних часів і сум.
    private fun emergency(view: ViewState, alert: ShownAlert?) = view.copy(
        // Невідомо, чи є світло.
        status = Status("Невідомо", StatusColor.GRAY, StatusIcon.QUESTION_CIRCLE),
        emergency = true, total = "Всього:-", oldTotal = null, title = NO_SCHEDULES, countdown = null, soon = false,
        timeLeft = null, tomorrow = false, nextChange = null, range = null, then = null,
        headline = listOf(TextPart(NO_SCHEDULES, false)),
        second = if (alert?.unconfirmed == true) UNCONFIRMED else view.alert?.checked ?: " ",
    )

    fun alertView(alert: ShownAlert?): AlertView? {
        if (alert == null || alert.unconfirmed || alert.level == AlertLevel.NONE) return null
        return AlertView(
            level = alert.level,
            title = alertTitle(alert.level),
            announced = alert.announcedAt?.let { "Оголошено ${clockAt(it)}" } ?: "Повітряна тривога",
            checked = alert.checkedAt?.takeIf { alert.stale }?.let { "Перевірено ${clockAt(it)}" },
        )
    }

    fun alertTitle(level: AlertLevel): String = if (level == AlertLevel.YELLOW) "Дронова небезпека!" else "Ракетна небезпека!"

    private fun statusOf(cell: Power, soon: Boolean): Status = when {
        soon -> Status("Зараз буде", StatusColor.RED, StatusIcon.BOLT)
        cell == Power.OFF -> Status("Відсутнє", StatusColor.RED, StatusIcon.BOLT_SLASH)
        cell == Power.POSSIBLE -> Status("Можливо", StatusColor.AMBER, StatusIcon.QUESTION)
        else -> Status("Є світло", StatusColor.GREEN, StatusIcon.BOLT)
    }

    private fun titleFor(period: Period, minute: Int): String {
        val running = period.start <= minute
        val name = when {
            period.state == Power.POSSIBLE -> "Можливе відключення"
            running -> "Відключення триває"
            else -> "Наступне відключення"
        }
        return name + when {
            period.start >= DAY_MINUTES -> " завтра"
            period.end > DAY_MINUTES -> " до завтра"
            else -> ""
        }
    }

    private fun countdownFor(period: Period, minute: Int, known: Int): String? = when {
        period.start > minute -> "~ через ${countdownText(period.start - minute)}"
        period.end < known -> "залишилось ~ ${countdownText(period.end - minute)}"
        else -> null
    }

    private fun headline(title: String, countdown: String?, running: Boolean): List<TextPart> = when {
        countdown == null -> listOf(TextPart(title, false))
        running -> listOf(TextPart("$title (", false), TextPart(countdown, true), TextPart(")", false))
        else -> listOf(TextPart("$title ", false), TextPart(countdown, true))
    }

    private fun thenText(state: Power) = when (state) {
        Power.ON -> "буде світло"
        Power.OFF -> "не буде світла"
        Power.POSSIBLE -> "можливе відключення"
    }

    private fun chartRows(today: List<Power>, tomorrow: List<Power>?): List<ChartRow> = when {
        tomorrow == null -> listOf(ChartRow(null, today))
        (today + tomorrow).all { it == Power.ON } -> listOf(ChartRow("Сьогодні та завтра без відключень", today))
        else -> listOf(ChartRow("Сьогодні", today), ChartRow("Завтра", tomorrow))
    }

    /** Усе важливе одним реченням для програм читання з екрана. */
    fun describe(place: Place, group: String?, view: ViewState): String = buildList {
        add("${place.where.title}, ${place.where.caption(place, group)}")
        view.alert?.let { alert ->
            add(alert.title.trimEnd('!'))
            add(alert.announced)
            alert.checked?.let(::add)
        }
        if (view.unconfirmed) add(UNCONFIRMED)
        add(if (view.emergency) "Невідомо, чи є світло" else if (view.status.text == "Відсутнє") "Світла немає" else if (view.soon) "Світло зараз буде" else view.status.text)
        if (view.emergency) add("Екстрені відключення, графіки не діють")
        else add(view.title + (view.range?.let { " ${it.from} — ${it.to}" } ?: ""))
        add("Перевірено ${view.checkedAt}")
    }.joinToString(". ", postfix = ".")

    private const val NO_SCHEDULES = "Наразі графіки не діють"
    private const val UNCONFIRMED = "Тривогу не підтверджено"
}
