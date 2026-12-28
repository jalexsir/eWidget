package io.github.jalexsir.ewidget.app.update

import io.github.jalexsir.ewidget.core.net.Http

/** Google Play оновлює застосунок сам, і перевіряти версію повз нього заборонено. */
object UpdateChecker {
    const val SUPPORTED = false

    @Suppress("UNUSED_PARAMETER")
    suspend fun latest(http: Http): Release? = null
}
