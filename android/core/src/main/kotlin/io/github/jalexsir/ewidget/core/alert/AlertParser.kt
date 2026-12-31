package io.github.jalexsir.ewidget.core.alert

import io.github.jalexsir.ewidget.core.net.HttpReply
import io.github.jalexsir.ewidget.core.net.SourceException
import kotlinx.serialization.SerialName
import kotlinx.serialization.Serializable
import kotlinx.serialization.SerializationException
import kotlinx.serialization.json.Json
import kotlinx.serialization.json.JsonArray
import kotlinx.serialization.json.JsonElement
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.JsonPrimitive
import kotlinx.serialization.json.contentOrNull
import java.time.DateTimeException
import java.time.OffsetDateTime

@Serializable
enum class AlertLevel(val code: String) {
    @SerialName("none") NONE("none"),
    @SerialName("yellow") YELLOW("yellow"),
    @SerialName("red") RED("red");

    companion object {
        fun of(code: String?): AlertLevel? = entries.firstOrNull { it.code == code }
    }
}

/** [announcedAt] — час оголошення, якщо джерело його назвало. */
data class ParsedAlert(val level: AlertLevel, val announcedAt: Long?)

object AlertParser {
    /** Старіший знімок дзеркала вважається збоєм. */
    private const val MAX_AGE = 120_000L
    private val ZONE = Regex("""(Z|[+-]\d{2}:?\d{2})$""")
    private val SHORT_OFFSET = Regex("""([+-]\d{2})(\d{2})$""")

    /** Вік знімка в мілісекундах; дзеркало повідомляє його саме, секундами з дробом. */
    fun snapshotAge(reply: HttpReply): Long = reply.header("X-Snapshot-Age")?.trim()?.toDoubleOrNull()?.takeIf { it > 0 }?.times(1000)?.toLong() ?: 0

    fun parse(reply: HttpReply): ParsedAlert {
        if (reply.status != 200) throw SourceException("Тривоги: код ${reply.status}")
        if (snapshotAge(reply) > MAX_AGE) throw SourceException("Тривоги: застарілі дані")
        val json = try {
            Json.parseToJsonElement(reply.body)
        } catch (_: SerializationException) {
            throw SourceException("Тривоги: не JSON")
        }
        return parse(json)
    }

    // Лише type = AIR. Тривога без відомого рівня вважається ракетною.
    private fun parse(json: JsonElement): ParsedAlert {
        if (json !is JsonArray) throw SourceException("Тривоги: невідомий формат")
        val levels = json.filterIsInstance<JsonObject>()
            .flatMap { objects(it["activeAlerts"]) }
            .filter { it.string("type") == "AIR" }
            .flatMap { alert ->
                objects(alert["activeAlertLevels"]).map { levelOf(it.string("alertLevel")) to parseMoment(it.string("createdAt")) }
                    .ifEmpty { listOf(AlertLevel.RED to parseMoment(alert.string("lastUpdate"))) }
            }
        val level = levels.maxOfOrNull { it.first } ?: return ParsedAlert(AlertLevel.NONE, null)
        return ParsedAlert(level, levels.filter { it.first == level }.mapNotNull { it.second }.minOrNull())
    }

    private fun objects(json: JsonElement?) = (json as? JsonArray).orEmpty().filterIsInstance<JsonObject>()

    private fun JsonObject.string(name: String) = (this[name] as? JsonPrimitive)?.contentOrNull

    private fun levelOf(value: String?) = if (value?.lowercase() == "yellow") AlertLevel.YELLOW else AlertLevel.RED

    private fun parseMoment(value: String?): Long? {
        if (value == null) return null
        val text = (if (ZONE.containsMatchIn(value)) value else "${value}Z").replace(SHORT_OFFSET, "$1:$2")
        return try {
            OffsetDateTime.parse(text).toInstant().toEpochMilli()
        } catch (_: DateTimeException) {
            null
        }
    }
}
