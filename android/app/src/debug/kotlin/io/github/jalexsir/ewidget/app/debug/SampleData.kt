package io.github.jalexsir.ewidget.app.debug

import io.github.jalexsir.ewidget.core.net.Http
import io.github.jalexsir.ewidget.core.net.HttpReply
import io.github.jalexsir.ewidget.core.time.KyivTime
import kotlinx.serialization.json.Json
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.JsonPrimitive
import kotlinx.serialization.json.jsonObject

/** Підміняє відповіді джерел, щоб перевірити зміну графіка, завтра, екстрені відключення й тривогу. */
object SampleData {
    val modes = listOf("Справжні", "Графік А", "Графік Б", "Графік Б і завтра", "Екстрені (Київ)", "Ракетна", "Дронова", "Без зв'язку", "Скоро вимкнуть")

    @Volatile
    var mode = 0

    fun wrap(http: Http): Http = Http { url, headers, timeout ->
        when {
            mode == 7 -> throw java.io.IOException("offline")
            mode == 0 -> http.get(url, headers, timeout)
            "/alerts/" in url -> HttpReply(200, alerts())
            "schedule-by-queue" in url -> HttpReply(200, queue(url.substringAfter("queue=")))
            "/group" in url -> http.get(url, headers, timeout).let { HttpReply(it.status, kyiv(it.body), it.headers, it.date) }
            else -> http.get(url, headers, timeout)
        }
    }

    private val today get() = KyivTime.parts(System.currentTimeMillis()).date

    private fun alerts(): String {
        val level = when (mode) { 5 -> "Red"; 6 -> "Yellow"; else -> return """[{"activeAlerts":[]}]""" }
        val since = java.time.Instant.now().minusSeconds(60)
        return """[{"activeAlerts":[{"type":"AIR","activeAlertLevels":[{"alertLevel":"$level","createdAt":"$since"}]}]}]"""
    }

    private fun queue(queue: String): String {
        fun day(date: String, vararg ranges: Pair<String, String>): String {
            val (year, month, day) = date.split("-")
            val intervals = ranges.joinToString(",") { """{"from":"${it.first}","to":"${it.second}","status":1}""" }
            return """{"eventDate":"$day.$month.$year","queues":{"$queue":[$intervals]}}"""
        }
        if (mode == 8) {
            val soon = (KyivTime.parts(System.currentTimeMillis()).minute / 30 + 1) * 30
            fun time(minute: Int) = "%02d:%02d".format(minute / 60, minute % 60)
            return "[" + day(today, time(soon) to time(soon + 60)) + "]"
        }
        val second = if (mode == 1) "17:00" to "20:30" else "18:00" to "22:30"
        val days = listOf(day(today, "09:00" to "11:30", second)) +
            if (mode == 3) listOf(day(KyivTime.shiftDate(today, 1), "03:00" to "06:30", "15:00" to "19:00")) else emptyList()
        return days.toString()
    }

    private fun kyiv(body: String): String {
        val answer = try {
            Json.parseToJsonElement(body).jsonObject
        } catch (_: IllegalArgumentException) {
            return body
        }
        fun day(date: String, status: String, off: String) = Json.parseToJsonElement("""{"date":"$date","status":"$status","off":$off}""")
        val tomorrow = KyivTime.shiftDate(today, 1)
        val first = when (mode) {
            4 -> day(today, "EmergencyShutdowns", "[]")
            1 -> day(today, "ScheduleApplies", """[[540,690,"Definite"],[1020,1230,"Definite"]]""")
            else -> day(today, "ScheduleApplies", """[[540,690,"Definite"],[1080,1350,"Definite"]]""")
        }
        val second = if (mode == 3) day(tomorrow, "ScheduleApplies", """[[180,390,"Definite"]]""") else day(tomorrow, "WaitingForSchedule", "[]")
        val group = answer["group"] ?: JsonPrimitive("3.1")
        return JsonObject(answer + mapOf("group" to group, "today" to first, "tomorrow" to second)).toString()
    }
}
