package io.github.jalexsir.ewidget.app.data

import io.github.jalexsir.ewidget.core.alert.AlertLevel
import io.github.jalexsir.ewidget.core.alert.AlertNotice
import io.github.jalexsir.ewidget.core.net.Http
import io.github.jalexsir.ewidget.core.net.HttpReply
import io.github.jalexsir.ewidget.core.place.Place
import io.github.jalexsir.ewidget.core.time.MINUTE
import kotlinx.coroutines.runBlocking
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Rule
import org.junit.Test
import org.junit.rules.TemporaryFolder
import java.io.IOException

class AlertRepositoryTest {
    @get:Rule
    val folder = TemporaryFolder()
    private var now = 1_798_186_200_000
    private var mirror: String? = CLEAR
    private var requests = 0
    private val store by lazy { JsonStore(folder.root) }
    private val settings by lazy { SettingsRepository(store) }
    private val http = Http { _, _, _ ->
        requests++
        HttpReply(200, mirror ?: throw IOException("offline"))
    }

    private fun run(notices: Boolean = true, test: suspend (AlertRepository) -> Unit) = runBlocking {
        settings.setPlace(Place.of("4.2")!!)
        test(AlertRepository(store, settings, http, { now }, notices))
    }

    private fun data(level: String, since: Long = now, checkedAt: Long = now, city: String = "if") =
        mapOf("v" to "1", "city" to city, "level" to level, "since" to "$since", "checkedAt" to "$checkedAt")

    @Test
    fun startAndClearAreShownOnce() = run { alerts ->
        assertEquals(AlertNotice.STARTED, alerts.push(data("red"))?.notice)
        assertNull(alerts.push(data("red"))?.notice)
        val since = now
        now += 5 * MINUTE
        assertNull(alerts.push(data("red", since = since))?.notice)
        assertEquals(AlertNotice.CLEARED, alerts.push(data("none", checkedAt = now + 1))?.notice)
        assertNull(alerts.push(data("none", checkedAt = now + 2))?.notice)
        assertEquals(0, requests)
    }

    @Test
    fun otherCityIsIgnored() = run { alerts ->
        assertNull(alerts.push(data("red", city = "kyiv")))
        assertNull(alerts.load())
    }

    @Test
    fun unknownFormatAsksTheSource() = run { alerts ->
        mirror = RED
        assertEquals(AlertNotice.STARTED, alerts.push(mapOf("v" to "2"))?.notice)
        assertEquals(1, requests)
    }

    @Test
    fun lateMessageIsConfirmedFirst() = run { alerts ->
        val late = data("red", since = now - 12 * MINUTE, checkedAt = now - 11 * MINUTE)
        // Тривога вже минула: ні сповіщення, ні тривоги.
        assertNull(alerts.push(late)?.notice)
        assertEquals(AlertLevel.NONE, alerts.load()?.level)
    }

    @Test
    fun lateMessageWithoutConfirmationIsSilent() = run { alerts ->
        mirror = null
        val decision = alerts.push(data("red", since = now - 12 * MINUTE, checkedAt = now - 11 * MINUTE))
        assertNull(decision?.notice)
        assertEquals(AlertLevel.RED, alerts.load()?.level)
    }

    @Test
    fun switchedOffNoticesStillUpdateTheState() {
        run(notices = false) { alerts ->
            assertNull(alerts.push(data("red"))?.notice)
            assertEquals(AlertLevel.RED, alerts.load()?.level)
        }
        run { alerts ->
            settings.update { it.copy(alertNotices = false) }
            now += MINUTE
            assertNull(alerts.push(data("yellow"))?.notice)
            // Про початок не сповіщали, тож і відбій зайвий.
            settings.update { it.copy(alertNotices = true) }
            now += MINUTE
            assertNull(alerts.push(data("none"))?.notice)
        }
    }

    private companion object {
        const val CLEAR = """[{"activeAlerts":[]}]"""
        const val RED = """[{"activeAlerts":[{"type":"AIR","activeAlertLevels":[{"alertLevel":"Red"}]}]}]"""
    }
}
