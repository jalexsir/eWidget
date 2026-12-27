package io.github.jalexsir.ewidget.core.place

import io.github.jalexsir.ewidget.core.schedule.IfSchedule
import io.github.jalexsir.ewidget.core.schedule.KyivSchedule
import io.github.jalexsir.ewidget.core.schedule.ScheduleSource

/** Усе, що залежить від міста. Нове місто — це ще одна реалізація й рядок у [all]. */
interface City {
    val code: String
    val title: String
    val site: String

    /** Регіон Ukraine Alarm. */
    val alertRegion: String
    val source: ScheduleSource

    /** Чи треба знайти введений текст у джерелі, перш ніж зберегти місце. */
    val needsLookup: Boolean

    /** «черга 4.2» під назвою міста. */
    fun caption(place: Place, group: String?): String

    /** Короткий підпис у куті квадратного віджета. */
    fun corner(place: Place, group: String?): String

    /** Підпис у сповіщеннях. */
    fun notice(place: Place, group: String?): String

    companion object {
        val all: List<City> = listOf(IvanoFrankivsk, Kyiv)

        fun byCode(code: String): City = all.first { it.code == code }
    }
}

object IvanoFrankivsk : City {
    override val code = "if"
    override val title = "Івано-Франківськ"
    override val site = "https://svitlo.oe.if.ua"
    override val alertRegion = "632"
    override val source: ScheduleSource get() = IfSchedule
    override val needsLookup = false
    override fun caption(place: Place, group: String?) = "черга ${place.id}"
    override fun corner(place: Place, group: String?) = place.id
    override fun notice(place: Place, group: String?) = place.id
}

object Kyiv : City {
    override val code = "kyiv"
    override val title = "Київ"
    override val site = "https://pro.kyiv.ua/grafik-vidklyuchennya-svitla/"
    override val alertRegion = "31"
    override val source: ScheduleSource get() = KyivSchedule
    override val needsLookup = true
    override fun caption(place: Place, group: String?) = "група ${group ?: "?"}"
    override fun corner(place: Place, group: String?) = "гр. ${group ?: "?"}"
    override fun notice(place: Place, group: String?) = caption(place, group)
}
