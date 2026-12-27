package io.github.jalexsir.ewidget.app.push

import com.google.android.gms.tasks.Task
import com.google.firebase.FirebaseApp
import com.google.firebase.messaging.FirebaseMessaging
import io.github.jalexsir.ewidget.app.App
import io.github.jalexsir.ewidget.app.BuildConfig
import io.github.jalexsir.ewidget.app.data.Files
import io.github.jalexsir.ewidget.app.data.TopicState
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.suspendCancellableCoroutine
import kotlinx.coroutines.sync.Mutex
import kotlinx.coroutines.sync.withLock
import kotlinx.coroutines.withTimeout
import kotlinx.coroutines.TimeoutCancellationException
import java.io.IOException
import kotlin.coroutines.resume
import kotlin.coroutines.resumeWithException

enum class PushStatus { UNAVAILABLE, WAITING, WORKING }

/** Підписка на тему свого міста. Невдала спроба повторюється з кожною фоновою перевіркою. */
class TopicSubscription(private val app: App) {
    private val mutex = Mutex()
    private val current = MutableStateFlow(PushStatus.UNAVAILABLE)
    val status: StateFlow<PushStatus> = current

    suspend fun sync() = mutex.withLock {
        if (FirebaseApp.getApps(app).isEmpty()) return@withLock
        val saved = app.store.read(Files.TOPIC, TopicState.serializer())?.topic
        val wanted = app.settings.get().place?.city?.let { PREFIX + it }
        if (saved != wanted) current.value = PushStatus.WAITING
        try {
            val messaging = FirebaseMessaging.getInstance()
            if (saved != null && saved != wanted) {
                messaging.unsubscribeFromTopic(saved).await()
                save(null)
            }
            if (wanted != null && saved != wanted) {
                messaging.subscribeToTopic(wanted).await()
                save(wanted)
            }
            current.value = if (wanted != null) PushStatus.WORKING else PushStatus.WAITING
        } catch (_: IOException) {
            current.value = PushStatus.WAITING
        }
    }

    /** Після зміни адреси телефона у Firebase підписка створюється наново. */
    suspend fun renew() {
        mutex.withLock { save(null) }
        sync()
    }

    private suspend fun save(topic: String?) {
        app.store.update(Files.TOPIC, TopicState.serializer()) { TopicState(topic) }
    }

    private suspend fun Task<Void>.await(): Unit = try {
        withTimeout(TIMEOUT) {
            suspendCancellableCoroutine<Unit> { next ->
                addOnCompleteListener { task ->
                    if (task.isSuccessful) next.resume(Unit) else next.resumeWithException(IOException("Firebase", task.exception))
                }
            }
        }
    } catch (error: TimeoutCancellationException) {
        throw IOException("Firebase", error)
    }

    private companion object {
        // Налагоджувальна збірка слухає лише тестові теми.
        val PREFIX = if (BuildConfig.DEBUG) "alerts-test-" else "alerts-"
        const val TIMEOUT = 15_000L
    }
}
