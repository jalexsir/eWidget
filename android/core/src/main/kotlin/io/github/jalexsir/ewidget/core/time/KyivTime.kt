package io.github.jalexsir.ewidget.core.time

import java.time.DateTimeException
import java.time.Instant
import java.time.LocalDate
import java.time.ZoneId
import java.time.ZoneOffset
import java.util.Locale

const val MINUTE = 60_000L
const val DAY_MINUTES = 1440

/** Київська дата `РРРР-ММ-ДД` і хвилина доби. */
data class KyivParts(val date: String, val minute: Int)

object KyivTime {
    // Старі версії Android не знають нової назви поясу.
    private val zone: ZoneId = try {
        ZoneId.of("Europe/Kyiv")
    } catch (_: DateTimeException) {
        ZoneId.of("Europe/Kiev")
    }

    fun parts(ms: Long): KyivParts {
        val time = Instant.ofEpochMilli(ms).atZone(zone)
        return KyivParts(time.toLocalDate().toString(), time.hour * 60 + time.minute)
    }

    fun shiftDate(date: String, days: Int): String = LocalDate.parse(date).plusDays(days.toLong()).toString()

    /** Момент, коли годинник у Києві показує вказану хвилину доби. */
    fun moment(date: String, minute: Int): Long {
        val wanted = wallClock(date, minute)
        var moment = wanted - 120 * MINUTE
        repeat(2) {
            val shown = parts(moment)
            moment += wanted - wallClock(shown.date, shown.minute)
        }
        return moment
    }

    private fun wallClock(date: String, minute: Int): Long =
        LocalDate.parse(date).atStartOfDay().toInstant(ZoneOffset.UTC).toEpochMilli() + minute * MINUTE
}

fun clock(minute: Int): String = String.format(Locale.ROOT, "%02d:%02d", minute / 60 % 24, minute % 60)

fun clockAt(ms: Long): String = clock(KyivTime.parts(ms).minute)

/** «6г», «2,5г» або «30хв». */
fun hoursText(minutes: Int): String {
    if (minutes in 1..59) return "${minutes}хв"
    val tenths = (minutes + 3) / 6
    return if (tenths % 10 == 0) "${tenths / 10}г" else "${tenths / 10},${tenths % 10}г"
}

/** «6г 50хв». */
fun countdownText(minutes: Int): String = listOfNotNull(
    (minutes / 60).takeIf { it > 0 }?.let { "${it}г" },
    (minutes % 60).takeIf { it > 0 }?.let { "${it}хв" },
).joinToString(" ")
