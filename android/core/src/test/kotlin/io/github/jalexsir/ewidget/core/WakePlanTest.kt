package io.github.jalexsir.ewidget.core

import io.github.jalexsir.ewidget.core.alert.AlertLevel
import io.github.jalexsir.ewidget.core.alert.AlertState
import io.github.jalexsir.ewidget.core.schedule.Day
import io.github.jalexsir.ewidget.core.schedule.Power
import io.github.jalexsir.ewidget.core.schedule.ScheduleState
import io.github.jalexsir.ewidget.core.schedule.Shortening
import io.github.jalexsir.ewidget.core.schedule.WakePlan
import io.github.jalexsir.ewidget.core.time.KyivTime
import io.github.jalexsir.ewidget.core.time.MINUTE
import org.junit.Assert.assertEquals
import org.junit.Test

class WakePlanTest {
    private val date = "2026-12-25"
    private fun at(minute: Int, day: String = date) = KyivTime.moment(day, minute)
    private fun day(date: String, vararg off: IntRange) = Day(date, List(48) { if (off.any { r -> it in r }) Power.OFF else Power.ON }, true)
    private fun state(today: Day, tomorrow: Day? = null) = ScheduleState("4.2", today, tomorrow, at(0))

    @Test
    fun nearestBoundaryThenMidnight() {
        val state = state(day(date, 18..22))
        assertEquals(at(540), WakePlan.next(state, null, at(500)))
        assertEquals(at(690), WakePlan.next(state, null, at(540)))
        assertEquals(at(1440), WakePlan.next(state, null, at(690)))
        assertEquals(at(1440), WakePlan.next(null, null, at(690)))
    }

    @Test
    fun tomorrowBecomesTodayWithoutNetwork() {
        val state = state(day(date), day("2026-12-26", 0..5))
        assertEquals(at(180, "2026-12-26"), WakePlan.next(state, null, at(1, "2026-12-26")))
    }

    @Test
    fun oldScheduleWaitsForMidnight() {
        assertEquals(at(1440, "2026-12-27"), WakePlan.next(state(day(date, 18..22)), null, at(1, "2026-12-27")))
    }

    @Test
    fun soonWindow() {
        val state = state(day(date, 18..21)).copy(shortening = Shortening(date, 690, 660, at(600)))
        assertEquals(at(645), WakePlan.next(state, null, at(600)))
        assertEquals(at(660), WakePlan.next(state, null, at(645)))
        assertEquals(at(676), WakePlan.next(state, null, at(660)))
    }

    @Test
    fun alertExpires() {
        val alert = AlertState("if", AlertLevel.RED, at(600), at(605))
        assertEquals(at(605) + 30 * MINUTE + 1, WakePlan.next(state(day(date)), alert, at(610)))
        assertEquals(at(1440), WakePlan.next(state(day(date)), alert.copy(level = AlertLevel.NONE), at(610)))
        assertEquals(at(1440), WakePlan.next(state(day(date)), alert, at(700)))
    }

    @Test
    fun clockChange() {
        val spring = state(day("2027-03-28", 8..9))
        assertEquals(KyivTime.moment("2027-03-28", 240), WakePlan.next(spring, null, KyivTime.moment("2027-03-28", 60)))
        assertEquals(23 * 60 * MINUTE, KyivTime.moment("2027-03-28", 1440) - KyivTime.moment("2027-03-28", 0))
    }
}
