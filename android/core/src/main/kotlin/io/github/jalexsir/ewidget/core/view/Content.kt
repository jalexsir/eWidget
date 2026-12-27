package io.github.jalexsir.ewidget.core.view

import io.github.jalexsir.ewidget.core.alert.ShownAlert
import io.github.jalexsir.ewidget.core.place.Place
import io.github.jalexsir.ewidget.core.schedule.ScheduleState
import io.github.jalexsir.ewidget.core.time.KyivTime

/** Що показувати на екрані й віджетах. */
sealed interface Content {
    val description: String

    data object NoPlace : Content {
        const val TITLE = "Налаштуйте eWidget"
        const val DETAILS = "Вкажіть чергу або адресу"
        override val description = "$TITLE. $DETAILS."
    }

    data class Message(val title: String, val details: String, val alert: AlertView?) : Content {
        override val description = listOfNotNull(alert?.title?.trimEnd('!'), title, details).joinToString(". ", postfix = ".")
    }

    data class Schedule(val place: Place, val group: String?, val view: ViewState) : Content {
        override val description = ViewBuilder.describe(place, group, view)
    }

    companion object {
        fun of(place: Place?, saved: ScheduleState?, alert: ShownAlert?, now: Long): Content {
            if (place == null) return NoPlace
            val date = KyivTime.parts(now).date
            val state = saved?.takeIf { it.isValid(place, now) }?.rolledTo(date)
            val danger = ViewBuilder.alertView(alert)
            return when {
                state == null -> Message("Немає даних", "Торкніться, щоб перевірити", danger)
                state.today.date != date -> {
                    val shown = state.today.date.split("-").reversed().joinToString(".")
                    Message("Немає графіка на сьогодні", "Останні дані: $shown", danger)
                }
                state.today.unknown -> Message("Немає графіка на сьогодні", "Ще не опубліковано", danger)
                else -> Schedule(place, state.group, ViewBuilder.build(state, now, alert))
            }
        }
    }
}
