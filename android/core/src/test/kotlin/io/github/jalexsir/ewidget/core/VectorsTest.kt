package io.github.jalexsir.ewidget.core

import io.github.jalexsir.ewidget.core.alert.AlertLevel
import io.github.jalexsir.ewidget.core.alert.AlertParser
import io.github.jalexsir.ewidget.core.alert.ShownAlert
import io.github.jalexsir.ewidget.core.net.Http
import io.github.jalexsir.ewidget.core.net.HttpReply
import io.github.jalexsir.ewidget.core.place.AddressParser
import io.github.jalexsir.ewidget.core.place.AddressProblem
import io.github.jalexsir.ewidget.core.place.Place
import io.github.jalexsir.ewidget.core.place.where
import io.github.jalexsir.ewidget.core.schedule.AddressRef
import io.github.jalexsir.ewidget.core.schedule.IfSchedule
import io.github.jalexsir.ewidget.core.schedule.KyivSchedule
import io.github.jalexsir.ewidget.core.schedule.Notice
import io.github.jalexsir.ewidget.core.schedule.NoticePlan
import io.github.jalexsir.ewidget.core.schedule.Period
import io.github.jalexsir.ewidget.core.schedule.ScheduleMerger
import io.github.jalexsir.ewidget.core.schedule.ScheduleState
import io.github.jalexsir.ewidget.core.schedule.offMinutes
import io.github.jalexsir.ewidget.core.schedule.periodsOf
import io.github.jalexsir.ewidget.core.time.KyivTime
import io.github.jalexsir.ewidget.core.time.clock
import io.github.jalexsir.ewidget.core.time.countdownText
import io.github.jalexsir.ewidget.core.time.hoursText
import io.github.jalexsir.ewidget.core.view.ViewBuilder
import kotlinx.coroutines.runBlocking
import kotlinx.serialization.json.Json
import kotlinx.serialization.json.JsonArray
import kotlinx.serialization.json.JsonElement
import kotlinx.serialization.json.JsonNull
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.JsonPrimitive
import kotlinx.serialization.json.booleanOrNull
import kotlinx.serialization.json.buildJsonArray
import kotlinx.serialization.json.buildJsonObject
import kotlinx.serialization.json.contentOrNull
import kotlinx.serialization.json.decodeFromJsonElement
import kotlinx.serialization.json.encodeToJsonElement
import kotlinx.serialization.json.int
import kotlinx.serialization.json.intOrNull
import kotlinx.serialization.json.jsonArray
import kotlinx.serialization.json.jsonObject
import kotlinx.serialization.json.jsonPrimitive
import kotlinx.serialization.json.long
import kotlinx.serialization.json.put
import org.junit.Assert.assertTrue
import org.junit.Assert.fail
import org.junit.Test
import java.io.IOException

/** Приклади створює android/tools/export-vectors.js з eWidget.js. */
class VectorsTest {
    private val json = Json { encodeDefaults = true; ignoreUnknownKeys = true }

    private fun check(file: String, actual: (JsonElement) -> JsonElement) {
        val text = javaClass.getResource("/vectors/$file.json")!!.readText()
        val cases = Json.parseToJsonElement(text).jsonObject.getValue("cases").jsonArray
        assertTrue(cases.isNotEmpty())
        val failures = cases.map { it.jsonObject }.mapNotNull { case ->
            val name = case.getValue("name").jsonPrimitive.content
            val got = try {
                actual(case.getValue("input"))
            } catch (error: Exception) {
                return@mapNotNull "$name: $error"
            }
            difference(clean(case.getValue("expected")), clean(got), "")?.let { "$name: $it" }
        }
        if (failures.isNotEmpty()) fail("${failures.size} із ${cases.size}:\n" + failures.take(15).joinToString("\n"))
    }

    // Відсутнє поле, null і false в eWidget.js означають одне й те саме.
    private fun clean(value: JsonElement): JsonElement = when (value) {
        is JsonObject -> JsonObject(value.mapValues { clean(it.value) }.filterValues { it != JsonNull && it != JsonPrimitive(false) })
        is JsonArray -> JsonArray(value.map(::clean))
        else -> value
    }

    private fun difference(wanted: JsonElement, got: JsonElement, path: String): String? = when {
        wanted is JsonObject && got is JsonObject -> (wanted.keys + got.keys).firstNotNullOfOrNull {
            difference(wanted[it] ?: JsonNull, got[it] ?: JsonNull, "$path.$it")
        }
        wanted is JsonArray && got is JsonArray && wanted.size == got.size ->
            wanted.indices.firstNotNullOfOrNull { difference(wanted[it], got[it], "$path[$it]") }
        wanted is JsonPrimitive && got is JsonPrimitive && sameNumber(wanted, got) -> null
        wanted == got -> null
        else -> "$path: має бути $wanted, є $got"
    }

    private fun sameNumber(a: JsonPrimitive, b: JsonPrimitive) =
        !a.isString && !b.isString && a.content.toDoubleOrNull() != null && a.content.toDoubleOrNull() == b.content.toDoubleOrNull()

    private fun JsonElement.at(name: String): JsonElement = jsonObject.getValue(name)
    private fun JsonElement.text(name: String): String = at(name).jsonPrimitive.content
    private fun JsonElement.int(name: String): Int = at(name).jsonPrimitive.int
    private fun JsonElement.long(name: String): Long = at(name).jsonPrimitive.long

    @Test
    fun time() = check("time") { input ->
        when (input.text("kind")) {
            "parts" -> KyivTime.parts(input.long("ms")).let { buildJsonObject { put("date", it.date); put("minute", it.minute) } }
            "moment" -> JsonPrimitive(KyivTime.moment(input.text("date"), input.int("minute")))
            "shift" -> JsonPrimitive(KyivTime.shiftDate(input.text("date"), input.int("days")))
            else -> input.int("minute").let {
                buildJsonObject { put("clock", clock(it)); put("hours", hoursText(it)); put("countdown", countdownText(it)) }
            }
        }
    }

    @Test
    fun place() = check("place") { input ->
        Place.of(input.jsonPrimitive.content)?.let {
            buildJsonObject { put("city", it.city); put("id", it.id); put("value", it.input); put("region", it.where.alertRegion) }
        } ?: JsonNull
    }

    @Test
    fun address() = check("address") { input ->
        try {
            val address = AddressParser.parse(input.jsonPrimitive.content)
            buildJsonObject {
                put("type", address.type?.key)
                put("typeWord", address.typeWord)
                put("words", json.encodeToJsonElement(address.words))
                put("queries", json.encodeToJsonElement(address.queries))
                put("house", address.house)
            }
        } catch (problem: AddressProblem) {
            buildJsonObject { put("problem", problem.kind.code) }
        }
    }

    private fun periods(periods: List<Period>) = buildJsonArray {
        for (period in periods) add(buildJsonObject {
            put("start", period.start); put("end", period.end); put("state", json.encodeToJsonElement(period.state))
        })
    }

    @Test
    fun schedule() = check("schedule") { input ->
        try {
            val fresh = IfSchedule.parse(input.at("body"), input.text("queue"), input.text("date"))
            buildJsonObject {
                put("today", json.encodeToJsonElement(fresh.today))
                put("tomorrow", json.encodeToJsonElement(fresh.tomorrow))
                put("periods", periods(periodsOf(fresh.today.cells)))
                put("off", offMinutes(fresh.today.cells))
            }
        } catch (_: IOException) {
            buildJsonObject { put("error", true) }
        }
    }

    @Test
    fun sequence() = check("sequence") { input ->
        val place = Place.of(input.text("place"))!!
        val config = input.at("config").jsonObject
        fun option(name: String, default: Int) = config[name]?.jsonPrimitive?.intOrNull ?: default
        fun enabled(name: String) = config[name]?.jsonPrimitive?.booleanOrNull ?: true
        val saved = AddressRef(place.id, "997", "902", "107", "3.1")
        var state: ScheduleState? = null
        fun push(notice: Notice, now: Long) = buildJsonObject {
            put("id", notice.id); put("title", notice.title); put("body", notice.body); put("at", notice.at)
            put("sound", !NoticePlan.isQuiet(notice.at ?: now, option("QUIET_FROM", 23), option("QUIET_TO", 7)))
        }
        buildJsonArray {
            var stored: ScheduleState? = null
            var planned = emptyList<Notice>()
            for (step in input.at("steps").jsonArray) {
                val now = step.long("now")
                val date = KyivTime.parts(now).date
                val body = step.at("body")
                val http = Http { _, _, _ -> if (body is JsonNull) throw IOException("offline") else HttpReply(200, body.toString()) }
                val previous = stored?.takeIf { it.isValid(place, now) }?.rolledTo(date)
                var notices = emptyList<Notice>()
                state = try {
                    val fresh = runBlocking { place.where.source.fetch(http, place, date, now, saved) }
                    val merged = ScheduleMerger.merge(previous, fresh, place, now)
                    stored = merged.state
                    if (enabled("NOTIFICATIONS")) notices = NoticePlan.changes(place, merged.state, merged.events)
                    merged.state
                } catch (_: IOException) {
                    previous
                }
                planned = planned.filter { it.at!! > now }
                // Без графіка на сьогодні iPhone показує повідомлення й нагадувань не чіпає.
                state?.takeIf { it.today.date == date }?.let {
                    planned = if (enabled("REMINDERS")) NoticePlan.reminders(place, it, option("REMINDER_MINUTES", 15), now) else emptyList()
                }
                add(buildJsonObject {
                    val fields = stored?.let { json.encodeToJsonElement(it).jsonObject - "version" - "placeId" }
                    put("state", fields?.let(::JsonObject) ?: JsonNull)
                    put("notices", JsonArray(notices.map { push(it, now) }))
                    put("reminders", JsonArray(planned.sortedBy { it.at }.map { push(it, now) }))
                })
            }
        }
    }

    @Test
    fun resolve() = check("resolve") { input ->
        val replies = input.at("replies").jsonObject.mapValues { ArrayDeque(it.value.jsonArray) }
        val http = Http { url, _, _ ->
            val (path, query) = url.substringAfterLast("/").split("?")
            val params = query.split("&").map { java.net.URLDecoder.decode(it, "UTF-8") }
                .filterNot { it.startsWith("c=") || it.startsWith("t=") }.sortedBy { it.substringBefore("=") }
            val reply = synchronized(replies) { replies["$path?${params.joinToString("&")}"]?.removeFirstOrNull() }
                ?: throw AssertionError("Неочікуваний запит: $path?$params")
            HttpReply(reply.jsonObject["status"]?.jsonPrimitive?.intOrNull ?: 200, reply.jsonObject["body"].toString())
        }
        val place = Place.of(input.text("address"))!!
        val now = input.long("now")
        try {
            val fresh = runBlocking { KyivSchedule.fetch(http, place, KyivTime.parts(now).date, now, null) }
            buildJsonObject {
                put("group", fresh.group)
                put("address", fresh.address!!.let { buildJsonObject { put("street", it.streetId); put("house", it.houseId); put("group", it.group) } })
            }
        } catch (problem: AddressProblem) {
            buildJsonObject {
                put("problem", buildJsonObject { put("kind", problem.kind.code); put("options", json.encodeToJsonElement(problem.options)) })
            }
        } catch (_: IOException) {
            JsonObject(emptyMap())
        }
    }

    @Test
    fun alert() = check("alert") { input ->
        try {
            val body = input.at("body").jsonPrimitive.contentOrNull ?: throw IOException("timeout")
            val headers = input.at("headers").jsonObject.mapValues { it.value.jsonPrimitive.content }
            val parsed = AlertParser.parse(HttpReply(input.int("status"), body, headers))
            buildJsonObject {
                put("level", parsed.level.code.takeUnless { parsed.level == AlertLevel.NONE })
                put("announcedAt", parsed.announcedAt)
            }
        } catch (_: IOException) {
            buildJsonObject { put("error", true) }
        }
    }

    @Test
    fun view() = check("view") { input ->
        val state = JsonObject(input.at("state").jsonObject + ("placeId" to JsonPrimitive("4.2")))
        val alert = input.at("alert").takeUnless { it is JsonNull }?.let {
            ShownAlert(
                AlertLevel.of(it.text("level"))!!, it.at("announcedAt").jsonPrimitive.contentOrNull?.toLong(),
                it.long("checkedAt"), it.text("stale").toBoolean(),
            )
        }
        json.encodeToJsonElement(ViewBuilder.build(json.decodeFromJsonElement(state), input.long("now"), alert))
    }
}
