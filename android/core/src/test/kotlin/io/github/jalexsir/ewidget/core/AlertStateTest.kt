package io.github.jalexsir.ewidget.core

import io.github.jalexsir.ewidget.core.alert.AlertLevel.NONE
import io.github.jalexsir.ewidget.core.alert.AlertLevel.RED
import io.github.jalexsir.ewidget.core.alert.AlertLevel.YELLOW
import io.github.jalexsir.ewidget.core.alert.AlertLevel
import io.github.jalexsir.ewidget.core.alert.AlertNotice
import io.github.jalexsir.ewidget.core.alert.AlertParser
import io.github.jalexsir.ewidget.core.alert.AlertPush
import io.github.jalexsir.ewidget.core.alert.AlertRules
import io.github.jalexsir.ewidget.core.alert.AlertState
import io.github.jalexsir.ewidget.core.alert.AlertUpdate
import io.github.jalexsir.ewidget.core.alert.ParsedAlert
import io.github.jalexsir.ewidget.core.net.HttpReply
import io.github.jalexsir.ewidget.core.time.MINUTE
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

class AlertStateTest {
    private val now = 1_798_186_200_000

    private fun state(level: AlertLevel, since: Long = now - 5 * MINUTE, checkedAt: Long = now - MINUTE, notified: Boolean = level != NONE) =
        AlertState("kyiv", level, since, checkedAt).let { if (notified) it.copy(notified = it.key) else it }

    private fun update(level: AlertLevel, since: Long = now - 5 * MINUTE, checkedAt: Long = now, pushed: Boolean = true) =
        AlertUpdate("kyiv", level, since, checkedAt, pushed)

    private fun notice(saved: AlertState?, update: AlertUpdate) = AlertRules.accept(saved, update, "kyiv", now)!!.notice

    @Test
    fun rejectsForeignFutureAndOld() {
        assertNull(AlertRules.accept(null, update(RED).copy(city = "if"), "kyiv", now))
        assertNull(AlertRules.accept(null, update(RED, checkedAt = now + 6 * MINUTE), "kyiv", now))
        assertNotNull(AlertRules.accept(null, update(RED, checkedAt = now + 4 * MINUTE), "kyiv", now))
        assertNull(AlertRules.accept(state(RED), update(NONE, checkedAt = now - MINUTE), "kyiv", now))
        assertNull(AlertRules.accept(state(RED), update(NONE, checkedAt = now - 2 * MINUTE), "kyiv", now))
    }

    @Test
    fun noticesFollowTheTable() {
        assertEquals(AlertNotice.STARTED, notice(state(NONE), update(YELLOW)))
        assertEquals(AlertNotice.LEVEL_CHANGED, notice(state(YELLOW), update(RED)))
        assertEquals(AlertNotice.LEVEL_CHANGED, notice(state(RED), update(YELLOW)))
        assertEquals(AlertNotice.CLEARED, notice(state(RED), update(NONE)))
        assertNull(notice(state(RED, notified = false), update(NONE)))
        assertNull(notice(state(RED), update(RED)))
        assertEquals(AlertNotice.STARTED, notice(null, update(RED)))
        assertNull(notice(null, update(NONE)))
    }

    @Test
    fun missedClearIsANewAlert() {
        val saved = state(RED, since = now - 60 * MINUTE, checkedAt = now - 40 * MINUTE)
        assertEquals(AlertNotice.STARTED, notice(saved, update(RED, since = now - MINUTE)))
        assertNull(notice(saved, update(RED, since = now - 41 * MINUTE)))
    }

    @Test
    fun snapshotSlightlyOlderThanTheAlertIsNotANewAlert() {
        val first = AlertRules.accept(null, update(RED, since = now - 1000, checkedAt = now - 2000), "kyiv", now)!!
        assertEquals(AlertNotice.STARTED, first.notice)
        assertNull(notice(first.state, update(RED, since = now - 1000)))
    }

    @Test
    fun pushMessage() {
        val data = mapOf("v" to "1", "city" to "kyiv", "level" to "red", "since" to "5", "checkedAt" to "7")
        assertEquals(AlertUpdate("kyiv", RED, 5, 7, pushed = true), AlertPush.parse(data + ("extra" to "x")))
        assertNull(AlertPush.parse(data + ("v" to "2")))
        assertNull(AlertPush.parse(data + ("level" to "blue")))
        for (name in data.keys) assertNull(AlertPush.parse(data - name))
    }

    @Test
    fun clearIsShownOnce() {
        val cleared = state(NONE).copy(notified = "kyiv:none:${now - 5 * MINUTE}")
        assertNull(notice(cleared, update(NONE)))
    }

    @Test
    fun otherCityStateDoesNotCount() {
        val decision = AlertRules.accept(state(RED).copy(city = "if"), update(NONE, checkedAt = now - 5 * MINUTE), "kyiv", now)!!
        assertNull(decision.notice)
        assertNull(decision.state.notified)
    }

    @Test
    fun latePushNeedsConfirmation() {
        assertTrue(AlertRules.needsConfirmation(update(RED, checkedAt = now - 11 * MINUTE), now))
        assertFalse(AlertRules.needsConfirmation(update(RED, checkedAt = now - 9 * MINUTE), now))
        assertFalse(AlertRules.needsConfirmation(update(NONE, checkedAt = now - 11 * MINUTE), now))
        assertNull(notice(null, update(RED, checkedAt = now - 11 * MINUTE)))
    }

    @Test
    fun ownCheckDoesNotAnnounceOldAlerts() {
        assertEquals(AlertNotice.STARTED, notice(null, update(RED, since = now - 29 * MINUTE, pushed = false)))
        assertNull(notice(null, update(RED, since = now - 31 * MINUTE, pushed = false)))
        assertEquals(AlertNotice.STARTED, notice(null, update(RED, since = now - 31 * MINUTE)))
    }

    @Test
    fun sinceOfClearIsTheFirstSnapshotWithoutAlert() {
        val clear = ParsedAlert(NONE, null)
        assertEquals(now, AlertRules.ownUpdate(state(RED), "kyiv", clear, now).since)
        assertEquals(now - 5 * MINUTE, AlertRules.ownUpdate(state(NONE), "kyiv", clear, now).since)
        assertEquals(now, AlertRules.ownUpdate(state(NONE).copy(city = "if"), "kyiv", clear, now).since)
        assertEquals(7L, AlertRules.ownUpdate(state(RED), "kyiv", ParsedAlert(RED, 7), now).since)
    }

    @Test
    fun laggingMirrorDoesNotCancelTheServerState() {
        val pushed = AlertRules.accept(state(NONE), update(RED, since = now - 1000, checkedAt = now), "kyiv", now)!!.state.let { it.copy(notified = it.key) }
        assertEquals(now, pushed.pushedAt)
        fun own(level: AlertLevel, since: Long, seconds: Int) =
            AlertRules.accept(pushed, update(level, since, checkedAt = now + seconds * 1000L, pushed = false), "kyiv", now + seconds * 1000L)
        assertNull(own(NONE, now + 1000, 10))
        assertNull(own(YELLOW, now - 5 * MINUTE, 59))
        assertEquals(AlertNotice.CLEARED, own(NONE, now + 61_000, 60)!!.notice)
        assertEquals(AlertNotice.LEVEL_CHANGED, own(YELLOW, now + 20_000, 30)!!.notice)
        // Дзеркало дає трохи інший час тієї самої тривоги.
        val same = own(RED, now + 500, 10)!!
        assertNull(same.notice)
        assertEquals(now - 1000, same.state.since)
        assertEquals(now, same.state.pushedAt)
    }

    @Test
    fun laggingMirrorDoesNotRepeatAFinishedAlert() {
        val cleared = AlertRules.accept(state(RED), update(NONE, since = now, checkedAt = now), "kyiv", now)!!.state
        assertNull(AlertRules.accept(cleared, update(RED, checkedAt = now + 10_000, pushed = false), "kyiv", now + 10_000))
        assertNotNull(AlertRules.accept(cleared, update(RED, since = now + 5000, checkedAt = now + 10_000, pushed = false), "kyiv", now + 10_000))
        assertNotNull(AlertRules.accept(cleared, update(RED, checkedAt = now + 1000), "kyiv", now + 1000))
    }

    @Test
    fun stateFileWithoutPushTimeIsReadable() {
        val old = """{"city":"kyiv","level":"red","since":1,"checkedAt":2}"""
        assertNull(kotlinx.serialization.json.Json.decodeFromString(AlertState.serializer(), old).pushedAt)
    }

    @Test
    fun snapshotAgeHasFractions() {
        fun age(value: String?) = AlertParser.snapshotAge(HttpReply(200, "[]", if (value == null) emptyMap() else mapOf("x-snapshot-age" to value)))
        assertEquals(3256L, age("3.256"))
        assertEquals(121_000L, age("121"))
        for (value in listOf(null, "", "abc", "-5", "NaN")) assertEquals(0L, age(value))
    }

    @Test
    fun ageing() {
        fun aged(minutes: Int, failed: Boolean) = state(RED, checkedAt = now - minutes * MINUTE)
            .let { if (failed) AlertRules.failed(it, now)!! else it }
        fun app(minutes: Int, failed: Boolean) = AlertRules.shown(aged(minutes, failed), now, inApp = true)
        fun widget(minutes: Int, failed: Boolean) = AlertRules.shown(aged(minutes, failed), now, inApp = false)
        assertFalse(app(2, true)!!.stale)
        assertFalse(widget(2, true)!!.stale)
        assertNotNull(app(10, false))
        assertNull(app(10, true))
        assertFalse(widget(10, false)!!.stale)
        assertTrue(widget(10, true)!!.stale)
        assertNull(app(31, false))
        assertTrue(widget(31, false)!!.unconfirmed)
        assertNull(AlertRules.shown(state(NONE), now, inApp = false))
    }
}
