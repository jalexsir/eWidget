package io.github.jalexsir.ewidget.core

import io.github.jalexsir.ewidget.core.place.Place
import io.github.jalexsir.ewidget.core.schedule.Day
import io.github.jalexsir.ewidget.core.schedule.NoticePlan
import io.github.jalexsir.ewidget.core.schedule.Power
import io.github.jalexsir.ewidget.core.schedule.ScheduleState
import io.github.jalexsir.ewidget.core.time.KyivTime
import io.github.jalexsir.ewidget.core.view.Messages
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

/** Тексти, повтори та екстрений режим звіряє VectorsTest.sequence. */
class NoticePlanTest {
    private val date = "2026-12-25"
    private val place = Place.of("4.2")!!
    private fun at(minute: Int) = KyivTime.moment(date, minute)
    private fun state(vararg off: Int) = ScheduleState("4.2", Day(date, List(48) { if (it in off) Power.OFF else Power.ON }, true), null, at(0))

    @Test
    fun quietHours() {
        assertTrue(NoticePlan.isQuiet(at(23 * 60), 23, 7))
        assertTrue(NoticePlan.isQuiet(at(6 * 60 + 59), 23, 7))
        assertFalse(NoticePlan.isQuiet(at(7 * 60), 23, 7))
        assertFalse(NoticePlan.isQuiet(at(12 * 60), 5, 5))
        assertTrue(NoticePlan.isQuiet(at(13 * 60), 13, 15))
        assertFalse(NoticePlan.isQuiet(at(15 * 60), 13, 15))
    }

    @Test
    fun pastRemindersAreDropped() {
        val state = state(20, 21)
        assertEquals(2, NoticePlan.reminders(place, state, 15, at(584)).size)
        assertEquals(1, NoticePlan.reminders(place, state, 15, at(585)).size)
        assertEquals(0, NoticePlan.reminders(place, state, 15, at(650)).size)
    }

    @Test
    fun remindersBelongToThePlace() {
        val other = Place.of("5.1")!!
        val ids = { p: Place -> NoticePlan.reminders(p, state(20), 15, at(0)).map { it.id }.toSet() }
        assertTrue(ids(place).intersect(ids(other)).isEmpty())
    }

    @Test
    fun inputMessages() {
        assertEquals(Messages.EMPTY, Messages.forInput("  "))
        assertEquals(Messages.ONLY_NUMBER, Messages.forInput("3"))
        assertNull(Messages.forInput("4.2"))
        assertNull(Messages.forInput("Хрещатик, 12"))
    }
}
