package io.github.jalexsir.ewidget.core.schedule

import io.github.jalexsir.ewidget.core.net.Http
import io.github.jalexsir.ewidget.core.net.HttpReply
import io.github.jalexsir.ewidget.core.net.SourceException
import io.github.jalexsir.ewidget.core.place.Address
import io.github.jalexsir.ewidget.core.place.AddressParser
import io.github.jalexsir.ewidget.core.place.AddressProblem
import io.github.jalexsir.ewidget.core.place.Place
import io.github.jalexsir.ewidget.core.place.ProblemKind
import io.github.jalexsir.ewidget.core.place.StreetName
import io.github.jalexsir.ewidget.core.place.houseKey
import io.github.jalexsir.ewidget.core.place.normalizeText
import io.github.jalexsir.ewidget.core.time.DAY_MINUTES
import io.github.jalexsir.ewidget.core.time.KyivTime
import io.github.jalexsir.ewidget.core.time.MINUTE
import kotlinx.coroutines.async
import kotlinx.coroutines.awaitAll
import kotlinx.coroutines.coroutineScope
import kotlinx.serialization.SerializationException
import kotlinx.serialization.json.Json
import kotlinx.serialization.json.JsonArray
import kotlinx.serialization.json.JsonElement
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.JsonPrimitive
import kotlinx.serialization.json.intOrNull
import java.io.IOException
import java.net.URLEncoder

/** specs/003-kyiv-schedule/contracts/kyiv-api.md */
object KyivSchedule : ScheduleSource {
    private const val API = "https://pro.kyiv.ua/wp-json/pk-adresa/v1"
    private const val TIMEOUT = 10_000
    private const val LIST_LIMIT = 20 // сервіс не віддає більше рядків

    // Скільки літер назви відкинути на початку й у кінці. (1, 0) і (2, 1) не беремо: їх
    // робили попередні версії, і саме вони бувають у старому кеші.
    private val FRAGMENTS = listOf(3 to 0, 2 to 0, 1 to 1, 3 to 1, 1 to 2, 2 to 2, 3 to 2)
    private const val MAJORITY = 4

    private class Row(val id: String, val name: String, val district: String)
    private class Found(val street: Row, val house: Row, val answer: JsonObject)

    override suspend fun fetch(http: Http, place: Place, date: String, now: Long, saved: AddressRef?): FreshSchedule {
        val address = AddressParser.parse(place.input)
        val api = Api(http, date, now)
        if (saved?.placeId == place.id) {
            val answer = api.group(saved.streetId, saved.district, saved.houseId)
            if (answer?.text("group") == saved.group) return parse(answer, date).copy(address = saved)
        }
        val found = api.resolve(address)
        val ref = AddressRef(place.id, found.street.id, found.street.district, found.house.id, found.answer.text("group")!!)
        return parse(found.answer, date).copy(address = ref)
    }

    fun parse(answer: JsonObject, date: String): FreshSchedule {
        val days = daysOf(answer)
        val today = days.firstOrNull { it.text("date") == date } ?: throw SourceException("Київ: немає сьогоднішньої дати")
        val tomorrow = days.firstOrNull { it.text("date") == KyivTime.shiftDate(date, 1) }
        return FreshSchedule(
            today = parseDay(today, date) ?: Day.empty(date).copy(unknown = true),
            tomorrow = tomorrow?.let { parseDay(it, KyivTime.shiftDate(date, 1)) },
            group = answer.text("label")?.ifEmpty { null } ?: answer.text("group"),
        )
    }

    private fun daysOf(answer: JsonObject) = listOf("today", "tomorrow").mapNotNull { answer[it] as? JsonObject }

    // null означає, що графіка на цей день ще немає.
    private fun parseDay(day: JsonObject, date: String): Day? = when (day.text("status")) {
        "WaitingForSchedule" -> null
        "EmergencyShutdowns" -> Day(date, List(SLOTS) { Power.OFF }, published = true, emergency = true)
        "ScheduleApplies" -> {
            val off = day["off"] as? JsonArray ?: throw SourceException("Київ: невідомий статус дня")
            Day(date, fillCells(off.map(::interval)), published = true)
        }
        else -> throw SourceException("Київ: невідомий статус дня")
    }

    private fun interval(item: JsonElement): Interval {
        val parts = (item as? JsonArray).orEmpty()
        val start = (parts.getOrNull(0) as? JsonPrimitive)?.intOrNull
        val end = (parts.getOrNull(1) as? JsonPrimitive)?.intOrNull
        if (start == null || end == null || start < 0 || start >= end || end > DAY_MINUTES) {
            throw SourceException("Київ: невідомий інтервал")
        }
        val definite = (parts.getOrNull(2) as? JsonPrimitive)?.content == "Definite"
        return Interval(start, end, if (definite) Power.OFF else Power.POSSIBLE)
    }

    // Помилки не містять ні URL, ні відповіді: там адреса користувача.
    private class Api(private val http: Http, private val date: String, private val now: Long) {

        private suspend fun get(path: String, vararg params: Pair<String, String>): JsonElement = try {
            load(path, params)
        } catch (_: IOException) {
            load(path, params)
        }

        private suspend fun load(path: String, params: Array<out Pair<String, String>>): JsonElement {
            val query = (listOf("c" to "kyiv") + params).joinToString("&") { (key, value) -> "$key=${encode(value)}" }
            val reply: HttpReply = try {
                http.get("$API/$path?$query", mapOf("Accept" to "application/json"), TIMEOUT)
            } catch (_: IOException) {
                throw SourceException("Київ, $path: немає відповіді")
            }
            if (reply.status != 200) throw SourceException("Київ, $path: код ${reply.status}")
            return try {
                Json.parseToJsonElement(reply.body)
            } catch (_: SerializationException) {
                throw SourceException("Київ, $path: не JSON")
            }
        }

        private fun encode(value: String) = URLEncoder.encode(value, "UTF-8").replace("+", "%20")

        private suspend fun list(path: String, vararg params: Pair<String, String>): List<Row> {
            val rows = get(path, *params) as? JsonArray ?: throw SourceException("Київ, $path: невідомий формат")
            return rows.filterIsInstance<JsonObject>().mapNotNull { row ->
                val id = row.text("id") ?: return@mapNotNull null
                val name = row["v"] as? JsonPrimitive
                if (name?.isString != true) null else Row(id, name.content, row.text("d").orEmpty())
            }
        }

        /** Відповідь або null, якщо сервіс не знає такої пари id. */
        suspend fun group(street: String, district: String, house: String): JsonObject? {
            suspend fun load(t: Long): JsonObject? {
                val answer = get("group", "street" to street, "d" to district, "house" to house, "t" to "$t") as? JsonObject
                if (answer == null || "group" !in answer) throw SourceException("Київ, group: невідомий формат")
                return answer.takeUnless { it["group"].isMissing }
            }
            val answer = load(now / (5 * MINUTE)) ?: return null
            return if (daysOf(answer).any { it.text("date") == date }) answer else load(now)
        }

        private fun matches(address: Address, name: StreetName): Boolean {
            val typed = address.type == null || name.type == address.type
            // «Набережна» буває і типом, і частиною назви.
            val asWord = address.typeWord != null && address.typeWord.length > 3 &&
                name.words.any { it.startsWith(address.typeWord) }
            return (typed || asWord) && address.words.all { wanted -> name.words.any { it.startsWith(wanted) } }
        }

        // Повна назва вулиці за введеними словами. Id звідси не береться: він може бути застарілим.
        private suspend fun findStreetName(address: Address): String {
            val found = LinkedHashMap<String, Pair<String, Boolean>>()
            val wanted = address.words.sorted()
            for (word in address.queries) {
                if (word.length < 2) continue
                val rows = list("streets", "q" to word)
                for (row in rows) {
                    val name = AddressParser.streetName(row.name)
                    val key = normalizeText(row.name)
                    if (key !in found && matches(address, name)) found[key] = row.name to (name.words.sorted() == wanted)
                }
                if (found.isNotEmpty() && rows.size < LIST_LIMIT) break
            }
            val streets = found.values.filter { it.second }.ifEmpty { found.values }.map { it.first }
            if (streets.isEmpty()) throw AddressProblem(ProblemKind.STREET_UNKNOWN)
            if (streets.size > 1) throw AddressProblem(ProblemKind.STREET_AMBIGUOUS, streets.take(3))
            return streets.first()
        }

        // Список будинків теж буває застарілим: тоді будинку в ньому немає або /group
        // не знає його id. У такому разі пробуємо коротші запити, які дають інший список.
        private suspend fun findHouse(address: Address, street: Row): Found? {
            val wanted = houseKey(address.house)
            val digits = address.house.dropWhile { !it.isDigit() }.takeWhile { it.isDigit() }
            var seen = false
            for (q in linkedSetOf(address.house, digits, digits.dropLast(1), digits.drop(1), "")) {
                val rows = list("houses", "street" to street.id, "d" to street.district, "q" to q)
                val house = rows.firstOrNull { houseKey(it.name) == wanted }
                if (house != null) {
                    seen = true
                    group(street.id, street.district, house.id)?.let { return Found(street, house, it) }
                    continue
                }
                val entrances = rows.filter { houseKey(it.name).startsWith("${wanted}ввод") }
                if (entrances.isNotEmpty()) throw AddressProblem(ProblemKind.ENTRANCE_NEEDED, entrances.take(3).map { it.name })
            }
            if (!seen) throw AddressProblem(ProblemKind.HOUSE_UNKNOWN)
            return null
        }

        // Сервіс переналічує id, а відповіді на деякі запити довго віддає зі старого кешу.
        // Під старим id буде інша вулиця: там або немає будинку, або чужа група. Тому назва
        // шукається різними фрагментами, і один id мають дати чотири із семи
        // (specs/003-kyiv-schedule/research.md, R3).
        private suspend fun findStreet(name: String): Row? = coroutineScope {
            val votes = mutableMapOf<Pair<String, String>, Int>()
            // По два запити: на багато одночасних сервіс відповідає повільно.
            for (pair in FRAGMENTS.chunked(2)) {
                val lists = pair.map { (start, end) -> async { list("streets", "q" to name.drop(start).dropLast(end)) } }.awaitAll()
                for (rows in lists) {
                    val street = rows.firstOrNull { normalizeText(it.name) == normalizeText(name) } ?: continue
                    val count = votes.merge(street.id to street.district, 1, Int::plus)
                    if (count == MAJORITY) return@coroutineScope street
                }
            }
            null
        }

        suspend fun resolve(address: Address): Found {
            val street = findStreet(findStreetName(address))
            return street?.let { findHouse(address, it) } ?: throw AddressProblem(ProblemKind.UNCONFIRMED)
        }
    }
}
