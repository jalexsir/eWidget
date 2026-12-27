package io.github.jalexsir.ewidget.app.data

import io.github.jalexsir.ewidget.core.net.Http
import io.github.jalexsir.ewidget.core.net.HttpReply
import io.github.jalexsir.ewidget.core.net.SourceException
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import java.io.ByteArrayOutputStream
import java.io.InputStream
import java.net.HttpURLConnection
import java.net.URL

/** Нічого не пише в журнал: адреса запиту може містити адресу користувача. */
object HttpClient : Http {
    private const val MAX_BYTES = 2_000_000

    override suspend fun get(url: String, headers: Map<String, String>, timeoutMs: Int): HttpReply = withContext(Dispatchers.IO) {
        val connection = URL(url).openConnection() as HttpURLConnection
        try {
            connection.connectTimeout = timeoutMs
            connection.readTimeout = timeoutMs
            connection.useCaches = false
            headers.forEach(connection::setRequestProperty)
            val status = connection.responseCode
            val body = (if (status < 400) connection.inputStream else connection.errorStream)?.use(::readText).orEmpty()
            val received = connection.headerFields.filterKeys { it != null }.mapValues { it.value.firstOrNull().orEmpty() }
            HttpReply(status, body, received, connection.date.takeIf { it > 0 })
        } finally {
            connection.disconnect()
        }
    }

    private fun readText(stream: InputStream): String {
        val result = ByteArrayOutputStream()
        val buffer = ByteArray(8192)
        while (true) {
            val count = stream.read(buffer)
            if (count < 0) return result.toString("UTF-8")
            result.write(buffer, 0, count)
            if (result.size() > MAX_BYTES) throw SourceException("Завелика відповідь")
        }
    }
}
