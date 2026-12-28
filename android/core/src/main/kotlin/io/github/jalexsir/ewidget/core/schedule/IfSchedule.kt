package io.github.jalexsir.ewidget.core.schedule

import io.github.jalexsir.ewidget.core.net.Http
import io.github.jalexsir.ewidget.core.net.SourceException
import io.github.jalexsir.ewidget.core.place.IvanoFrankivsk
import io.github.jalexsir.ewidget.core.place.Place
import io.github.jalexsir.ewidget.core.time.DAY_MINUTES
import io.github.jalexsir.ewidget.core.time.KyivTime
import kotlinx.serialization.SerializationException
import kotlinx.serialization.json.Json
import kotlinx.serialization.json.JsonArray
import kotlinx.serialization.json.JsonElement
import kotlinx.serialization.json.JsonObject
import java.io.IOException

/** specs/001-outage-alert-widget/contracts/external-apis.md */
object IfSchedule : ScheduleSource {
    private const val API = "https://be-svitlo.oe.if.ua/schedule-by-queue?queue="
    private const val TIMEOUT = 10_000
    private val CLOCK = Regex("""(\d{1,2}):(\d{2})""")
    private val DATE = Regex("""^(\d{2})\.(\d{2})\.(\d{4})""")

    override suspend fun fetch(http: Http, place: Place, date: String, now: Long, saved: AddressRef?): FreshSchedule = try {
        load(http, place.id, date)
    } catch (_: IOException) {
        load(http, place.id, date)
    }

    private suspend fun load(http: Http, queue: String, date: String): FreshSchedule {
        val headers = mapOf("Origin" to IvanoFrankivsk.site, "Referer" to "${IvanoFrankivsk.site}/")
        val reply = http.get(API + queue, headers, TIMEOUT)
        if (reply.status != 200) throw SourceException("Графік: код ${reply.status}")
        val json = try {
            Json.parseToJsonElement(reply.body)
        } catch (_: SerializationException) {
            throw SourceException("Графік: не JSON")
        }
        return parse(json, queue, date)
    }

    /**
     * Успішна відповідь без графіка на сьогодні означає, що світло є.
     * Нерозпізнана відповідь є помилкою: тоді діє збережений графік.
     */
    fun parse(json: JsonElement, queue: String, date: String): FreshSchedule {
        if (json !is JsonArray) throw SourceException("Невідомий формат графіка")
        val days = json.filterIsInstance<JsonObject>().filter { parseDate(it.text("eventDate")) != null && it["queues"] is JsonObject }
        if (json.isNotEmpty() && days.isEmpty()) throw SourceException("Невідомий формат графіка")
        fun find(wanted: String): Day? {
            val item = days.firstOrNull { parseDate(it.text("eventDate")) == wanted } ?: return null
            val intervals = (item["queues"] as JsonObject)[queue]
            if (intervals.isMissing) return null
            if (intervals !is JsonArray) throw SourceException("Невідомий формат інтервалів")
            return Day(
                wanted, fillCells(intervals.map(::interval)), published = true,
                sourceAt = parsePublished(item.text("scheduleApprovedSince")) ?: parsePublished(item.text("createdAt")),
            )
        }
        return FreshSchedule(find(date) ?: Day.empty(date), find(KyivTime.shiftDate(date, 1)))
    }

    private fun interval(json: JsonElement): Interval {
        if (json !is JsonObject) throw SourceException("Невідомий формат інтервалів")
        val start = parseClock(json.text("from"))
        val end = parseClock(json.text("to"))
        val state = if (json.text("status")?.toDoubleOrNull() == 1.0) Power.OFF else Power.POSSIBLE
        return Interval(start, if (end <= start) DAY_MINUTES else end, state)
    }

    private fun parseClock(value: String?): Int {
        val (hour, minute) = value?.trim()?.let(CLOCK::matchEntire)?.destructured ?: throw SourceException("Невідомий час")
        val result = hour.toInt() * 60 + minute.toInt()
        if (result > DAY_MINUTES || minute.toInt() > 59) throw SourceException("Невідомий час")
        return result
    }

    private fun parseDate(value: String?): String? =
        value?.let(DATE::find)?.destructured?.let { (day, month, year) -> "$year-$month-$day" }

    private fun parsePublished(value: String?): Long? {
        val date = parseDate(value) ?: return null
        val (hour, minute) = CLOCK.find(value!!)?.destructured ?: return null
        return KyivTime.moment(date, hour.toInt() * 60 + minute.toInt())
    }
}
