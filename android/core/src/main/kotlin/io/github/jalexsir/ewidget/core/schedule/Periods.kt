package io.github.jalexsir.ewidget.core.schedule

/** Відрізок з однаковим станом у хвилинах; 1440 і більше — наступна доба. */
data class Period(val start: Int, val end: Int, val state: Power)

fun periodsOf(cells: List<Power>): List<Period> {
    val periods = mutableListOf<Period>()
    cells.forEachIndexed { i, state ->
        val last = periods.lastOrNull()
        if (last?.state == state) periods[periods.lastIndex] = last.copy(end = last.end + SLOT)
        else periods += Period(i * SLOT, (i + 1) * SLOT, state)
    }
    return periods
}

fun periodAt(cells: List<Power>, minute: Int): Period? = periodsOf(cells).firstOrNull { minute < it.end }

fun offMinutes(cells: List<Power>): Int = cells.count { it == Power.OFF } * SLOT

internal data class Interval(val start: Int, val end: Int, val state: Power)

/** «Можливо» не перезаписує «відключення». */
internal fun fillCells(intervals: List<Interval>): List<Power> {
    val cells = MutableList(SLOTS) { Power.ON }
    for ((start, end, state) in intervals) {
        for (i in start / SLOT until (end + SLOT - 1) / SLOT) if (cells[i] != Power.OFF) cells[i] = state
    }
    return cells
}
