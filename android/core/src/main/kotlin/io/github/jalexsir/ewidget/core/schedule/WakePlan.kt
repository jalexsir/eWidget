package io.github.jalexsir.ewidget.core.schedule

import io.github.jalexsir.ewidget.core.alert.AlertLevel
import io.github.jalexsir.ewidget.core.alert.AlertRules
import io.github.jalexsir.ewidget.core.alert.AlertState
import io.github.jalexsir.ewidget.core.time.DAY_MINUTES
import io.github.jalexsir.ewidget.core.time.KyivTime

/** Коли віджети треба перемалювати, навіть якщо даних не надходило. */
object WakePlan {
    const val SOON_MINUTES = 15

    fun next(state: ScheduleState?, alert: AlertState?, now: Long): Long {
        val (date, minute) = KyivTime.parts(now)
        val times = mutableListOf(KyivTime.moment(date, DAY_MINUTES))
        val today = state?.rolledTo(date)?.takeIf { it.today.date == date }
        if (today != null) {
            periodAt(today.today.cells, minute)?.let { times += KyivTime.moment(date, it.end) }
            today.shortening?.takeIf { it.date == date }?.let {
                times += KyivTime.moment(date, it.newEnd - SOON_MINUTES)
                times += KyivTime.moment(date, it.newEnd + SOON_MINUTES + 1)
            }
        }
        if (alert != null && alert.level != AlertLevel.NONE) times += alert.checkedAt + AlertRules.EXPIRES + 1
        return times.filter { it > now }.min()
    }
}
