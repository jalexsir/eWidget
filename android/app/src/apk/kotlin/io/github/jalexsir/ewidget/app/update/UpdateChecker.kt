package io.github.jalexsir.ewidget.app.update

import io.github.jalexsir.ewidget.core.net.Http
import io.github.jalexsir.ewidget.core.net.SourceException
import kotlinx.serialization.SerialName
import kotlinx.serialization.Serializable
import kotlinx.serialization.SerializationException
import kotlinx.serialization.json.Json

/** Випуски Android у спільному репозиторії мають мітку `android-vX.Y`. */
object UpdateChecker {
    const val SUPPORTED = true
    private const val RELEASES = "https://api.github.com/repos/jalexsir/eWidget/releases?per_page=30"
    private val TAG = Regex("""android-v(\d{1,4})\.(\d{1,3})""")
    private val json = Json { ignoreUnknownKeys = true }

    @Serializable
    private data class Item(@SerialName("tag_name") val tag: String, @SerialName("html_url") val url: String, val draft: Boolean = false)

    suspend fun latest(http: Http): Release? {
        val reply = http.get(RELEASES, mapOf("Accept" to "application/vnd.github+json", "User-Agent" to "eWidget"), 10_000)
        if (reply.status != 200) throw SourceException("Випуски: код ${reply.status}")
        return parse(reply.body)
    }

    fun parse(body: String): Release? {
        val items = try {
            json.decodeFromString<List<Item>>(body)
        } catch (_: SerializationException) {
            throw SourceException("Випуски: невідомий формат")
        }
        return items.filterNot { it.draft }.mapNotNull { item ->
            val (major, minor) = TAG.matchEntire(item.tag)?.destructured ?: return@mapNotNull null
            Release("$major.$minor", major.toInt() * 1000 + minor.toInt(), item.url)
        }.maxByOrNull { it.code }
    }
}
