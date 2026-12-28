package io.github.jalexsir.ewidget.app.push

import com.google.firebase.messaging.FirebaseMessagingService
import com.google.firebase.messaging.RemoteMessage
import io.github.jalexsir.ewidget.app.app
import kotlinx.coroutines.launch
import kotlinx.coroutines.runBlocking
import kotlinx.coroutines.withTimeoutOrNull

class AlertMessagingService : FirebaseMessagingService() {
    /** Система дає близько 20 секунд і чекає на завершення цього методу. */
    override fun onMessageReceived(message: RemoteMessage) = runBlocking {
        withTimeoutOrNull(15_000) { app.refresher.pushed(message.data) }
        Unit
    }

    override fun onNewToken(token: String) {
        app.scope.launch { app.topics.renew() }
    }
}
