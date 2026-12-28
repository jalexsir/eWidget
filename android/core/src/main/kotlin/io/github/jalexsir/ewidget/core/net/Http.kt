package io.github.jalexsir.ewidget.core.net

import java.io.IOException

/** `date` — час сервера із заголовка `Date`: годинник телефона може помилятися. */
class HttpReply(val status: Int, val body: String, val headers: Map<String, String> = emptyMap(), val date: Long? = null) {
    fun header(name: String): String? = headers.entries.firstOrNull { it.key.equals(name, ignoreCase = true) }?.value
}

fun interface Http {
    @Throws(IOException::class)
    suspend fun get(url: String, headers: Map<String, String>, timeoutMs: Int): HttpReply
}

/** Джерело відповіло не так, як очікувалося. Повідомлення не містить адреси користувача. */
class SourceException(message: String) : IOException(message)
