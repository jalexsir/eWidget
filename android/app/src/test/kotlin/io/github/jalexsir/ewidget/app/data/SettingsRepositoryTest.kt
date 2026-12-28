package io.github.jalexsir.ewidget.app.data

import io.github.jalexsir.ewidget.core.alert.AlertLevel
import io.github.jalexsir.ewidget.core.net.Http
import io.github.jalexsir.ewidget.core.net.HttpReply
import io.github.jalexsir.ewidget.core.place.Place
import kotlinx.coroutines.runBlocking
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Rule
import org.junit.Test
import org.junit.rules.TemporaryFolder
import java.io.File
import java.io.IOException

class SettingsRepositoryTest {
    @get:Rule
    val folder = TemporaryFolder()
    private val now = 1_798_186_200_000
    private var online = true
    private val http = Http { url, _, _ ->
        if (!online) throw IOException("offline")
        if ("/alerts/" in url) HttpReply(200, """[{"activeAlerts":[{"type":"AIR","activeAlertLevels":[{"alertLevel":"Red"}]}]}]""")
        else HttpReply(200, "[]")
    }
    private val store by lazy { JsonStore(folder.root) }
    private val settings by lazy { SettingsRepository(store) }
    private val schedule by lazy { ScheduleRepository(store, settings, http) { now } }
    private val alerts by lazy { AlertRepository(store, settings, http, clock = { now }) }

    @Test
    fun defaults() = runBlocking {
        assertEquals(Settings(), settings.get())
        assertNull(settings.get().place)
        assertEquals(15, settings.get().reminderMinutes)
    }

    @Test
    fun limits() = runBlocking {
        settings.update { it.copy(reminderMinutes = 500, quietFrom = 24, quietTo = -1, themeColor = "жовтий") }
        assertEquals(Settings(reminderMinutes = 60), settings.get())
        settings.update { it.copy(themeColor = "34c759") }
        assertEquals("34C759", SettingsRepository(store).get().themeColor)
    }

    @Test
    fun changedPlaceRemovesOldData() = runBlocking {
        assertTrue(schedule.choose(Place.of("4.2")!!) is FetchResult.Success)
        alerts.check()
        assertEquals("4.2", schedule.load()!!.placeId)
        assertEquals(AlertLevel.RED, alerts.load()!!.level)

        schedule.choose(Place.of("5.1")!!)
        assertEquals("5.1", schedule.load()!!.placeId)
        assertNotNull("місто те саме", alerts.load())

        settings.setPlace(Place.of("Хрещатик, 12")!!)
        assertNull(schedule.load())
        assertNull(alerts.load())
        assertEquals(listOf("settings.json"), folder.root.list()!!.toList())
    }

    @Test
    fun offlineSavesOnlyTheQueue() = runBlocking {
        schedule.choose(Place.of("4.2")!!)
        online = false
        assertEquals(FetchResult.Offline, schedule.choose(Place.of("Хрещатик, 12")!!))
        assertEquals("4.2", settings.get().place!!.id)
        assertEquals("4.2", schedule.load()!!.placeId)
        assertEquals(FetchResult.Offline, schedule.choose(Place.of("5.1")!!))
        assertEquals("5.1", settings.get().place!!.id)
        assertNull(schedule.load())
    }

    @Test
    fun failedAlertCheckIsRemembered() = runBlocking {
        schedule.choose(Place.of("4.2")!!)
        alerts.check()
        online = false
        alerts.check()
        assertEquals(now, alerts.load()!!.lastFailureAt)
        online = true
        alerts.check()
        assertNull(alerts.load()!!.lastFailureAt)
    }
}
