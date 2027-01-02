package io.github.jalexsir.ewidget.app.notify

import android.Manifest
import android.app.Notification
import android.app.NotificationManager
import android.os.Build
import androidx.test.core.app.ApplicationProvider
import androidx.test.ext.junit.runners.AndroidJUnit4
import androidx.test.platform.app.InstrumentationRegistry
import io.github.jalexsir.ewidget.app.App
import io.github.jalexsir.ewidget.app.BuildConfig
import io.github.jalexsir.ewidget.app.data.Files
import io.github.jalexsir.ewidget.app.data.Settings
import io.github.jalexsir.ewidget.core.alert.AlertState
import io.github.jalexsir.ewidget.core.place.Place
import io.github.jalexsir.ewidget.core.time.MINUTE
import kotlinx.coroutines.runBlocking
import org.junit.After
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Assume.assumeTrue
import org.junit.Before
import org.junit.Test
import org.junit.runner.RunWith

/** Від даних повідомлення сервера до сповіщення на екрані. Потрібна збірка з Firebase або -Palerts. */
@RunWith(AndroidJUnit4::class)
class AlertNoticeTest {
    private val app = ApplicationProvider.getApplicationContext<App>()
    private val manager = app.getSystemService(NotificationManager::class.java)
    private var saved: Settings? = null

    private fun shown(): Notification? {
        Thread.sleep(400)
        return manager.activeNotifications.singleOrNull { it.tag == "alert" }?.notification
    }

    /** Система показує сповіщення не одразу, а повільний емулятор — іноді за кілька секунд. */
    private fun assertShown(channel: String, title: String? = null) {
        val end = System.currentTimeMillis() + 10_000
        while (true) {
            val now = shown()
            val text = now?.extras?.getString(Notification.EXTRA_TITLE)
            if (now?.channelId == channel && (title == null || text == title)) return
            if (System.currentTimeMillis() >= end) {
                assertEquals(title ?: text, text)
                assertEquals(channel, now?.channelId)
            }
        }
    }

    /** Зникає сповіщення теж не одразу. */
    private fun assertGone() {
        val end = System.currentTimeMillis() + 10_000
        while (shown() != null) assertTrue("Сповіщення не зникло", System.currentTimeMillis() < end)
    }

    private suspend fun push(level: String, city: String = "if") {
        val now = System.currentTimeMillis()
        // Знімок трохи з майбутнього: справжня фонова перевірка джерела старша, тому не втрутиться в тест.
        val checkedAt = now + 2 * MINUTE
        app.refresher.pushed(mapOf("v" to "1", "city" to city, "level" to level, "since" to "$now", "checkedAt" to "$checkedAt"))
    }

    @Before
    fun prepare() = runBlocking {
        assumeTrue(BuildConfig.ALERT_NOTICES)
        if (Build.VERSION.SDK_INT >= 33) {
            InstrumentationRegistry.getInstrumentation().uiAutomation.grantRuntimePermission(app.packageName, Manifest.permission.POST_NOTIFICATIONS)
        }
        saved = app.settings.get()
        app.settings.setPlace(Place.of("4.2")!!)
        app.settings.update { it.copy(alertNotices = true, alertSound = true) }
        app.store.update(Files.ALERT, AlertState.serializer()) { null }
        app.alertNotifier.cancel()
        Unit
    }

    /** Тест працює в справжньому застосунку, тому місце й перемикачі власника повертаються. */
    @After
    fun restore() = runBlocking {
        val before = saved ?: return@runBlocking
        app.store.update(Files.ALERT, AlertState.serializer()) { null }
        app.alertNotifier.cancel()
        before.place?.let { app.settings.setPlace(it) }
        app.settings.update { before }
        Unit
    }

    @Test
    fun alertLevelAndClearReplaceEachOther() = runBlocking {
        push("yellow")
        assertShown(AlertNotifier.SOUND, "Дронова небезпека! · Івано-Франківськ")
        push("red")
        assertShown(AlertNotifier.SOUND, "Ракетна небезпека! · Івано-Франківськ")
        push("none")
        assertShown(AlertNotifier.CLEAR_SOUND, "Відбій тривоги · Івано-Франківськ")
    }

    @Test
    fun switchesAreRespected() = runBlocking {
        app.settings.update { it.copy(alertSound = false) }
        push("red")
        assertShown(AlertNotifier.SILENT)
        // Сповіщення вимкнено під час тривоги: стара тривога в шторці не лишається.
        app.settings.update { it.copy(alertNotices = false) }
        push("none")
        assertGone()
        push("red")
        assertNull(shown())
        app.settings.update { it.copy(alertNotices = true, alertSound = true) }
        Unit
    }

    @Test
    fun otherCityIsSilent() = runBlocking {
        push("red", city = "kyiv")
        assertNull(shown())
    }

    @Test
    fun channelSoundsExist() {
        for (id in listOf(AlertNotifier.SOUND, AlertNotifier.CLEAR_SOUND)) {
            val sound = manager.getNotificationChannel(id).sound
            app.contentResolver.openAssetFileDescriptor(sound, "r").use { assertNotNull(it) }
        }
        assertNull(manager.getNotificationChannel(AlertNotifier.SILENT).sound)
    }
}
