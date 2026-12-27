package io.github.jalexsir.ewidget.app

import io.github.jalexsir.ewidget.app.data.Files
import io.github.jalexsir.ewidget.app.update.Release
import io.github.jalexsir.ewidget.app.update.UpdateChecker
import io.github.jalexsir.ewidget.app.update.UpdateState
import io.github.jalexsir.ewidget.core.time.MINUTE
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import java.io.IOException

/** Раз на добу шукає нову версію; про кожну сповіщає один раз. */
class UpdateCenter(private val app: App) {
    private val found = MutableStateFlow<Release?>(null)
    val available: StateFlow<Release?> = found

    suspend fun check() {
        if (!UpdateChecker.SUPPORTED) return
        val now = System.currentTimeMillis()
        val saved = app.store.read(Files.UPDATE, UpdateState.serializer()) ?: UpdateState()
        var release = saved.latest
        if (now - saved.checkedAt !in 0 until DAY) {
            try {
                release = UpdateChecker.latest(app.http)
            } catch (_: IOException) {
                return
            }
        }
        val newer = release?.takeIf { it.code > BuildConfig.VERSION_CODE }
        found.value = newer
        val notify = newer != null && newer.version != saved.notifiedVersion && app.notifier.allowed
        val stored = app.store.update(Files.UPDATE, UpdateState.serializer()) {
            UpdateState(if (release == saved.latest && now - saved.checkedAt in 0 until DAY) saved.checkedAt else now, release, if (notify) newer?.version else saved.notifiedVersion)
        }
        if (notify && stored) app.notifier.update(newer!!.version, newer.url)
    }

    private companion object {
        const val DAY = 24 * 60 * MINUTE
    }
}
