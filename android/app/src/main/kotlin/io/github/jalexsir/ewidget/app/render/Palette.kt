package io.github.jalexsir.ewidget.app.render

import android.graphics.Color
import io.github.jalexsir.ewidget.core.alert.AlertLevel
import io.github.jalexsir.ewidget.core.schedule.Power
import io.github.jalexsir.ewidget.core.view.StatusColor
import io.github.jalexsir.ewidget.core.view.ViewState
import kotlin.math.roundToInt

/** Кольори EWIDGET.md, розділ 7. [theme] — власний колір або null для жовтого. */
class Palette(val dark: Boolean, themeHex: String?) {
    private val theme: Int? = themeHex?.let { hex(it) }

    val background = pick("FFFFFF", "2B2B2D")
    val card = pick("F4F4F6", "363639")
    val main = pick("14141E", "FFFFFF")
    val muted = pick("4C566B", "AEB6C8")
    val divider = pick("D1D1D6", "4A4A4D")
    val ornament = pick("000000", "F2F2F4")
    val ornamentRed = hex("D22B2B")
    val headerMain = hex("2B2100")
    val headerSecond = if (theme == null) hex("5E4A00") else pick("4C566B", "3C4557")
    val headerTop = theme?.let { mix(it, 0.2f) } ?: hex("FADE4C")
    val headerBottom = theme?.let { mix(it, -0.1f) } ?: hex("F0BC44")
    val headerStatus = Color.BLACK
    val on = theme ?: hex("FFD60A")
    val off = Color.BLACK
    /** Екстрені відключення: години невідомі, тож шкала темно-сіра. */
    val offUnknown = hex("545458")
    val offEdge = hex("77777C")
    val possible = hex("FFB020")

    fun power(state: Power, emergency: Boolean): Int = when (state) {
        Power.ON -> on
        Power.OFF -> if (emergency) offUnknown else off
        Power.POSSIBLE -> possible
    }

    fun status(color: StatusColor): Int = when (color) {
        StatusColor.GREEN -> hex("34D058")
        StatusColor.RED -> hex("E5484D")
        StatusColor.AMBER -> hex("FFB020")
        StatusColor.GRAY -> hex("8E8E93")
    }

    /** Позначка часу. На сірій шкалі сірий індикатор загубився б, тому вона червона. */
    fun marker(view: ViewState): Int = status(if (view.emergency) StatusColor.RED else view.status.color)

    /** Колір годин під час тривоги. */
    fun danger(level: AlertLevel): Int = if (level == AlertLevel.YELLOW) pick("000000", "FFD60A") else hex("FF3B30")

    /** Чіткий контур годин під час дронової тривоги: у світлій темі чорні цифри інакше не відрізнити від звичайних. */
    fun outline(level: AlertLevel?): Int? = if (level == AlertLevel.YELLOW && !dark) hex("FFD60A") else null

    private fun pick(light: String, night: String) = hex(if (dark) night else light)

    companion object {
        fun hex(value: String): Int = Color.parseColor("#$value")

        /** Змішує з білим (share > 0) або чорним. */
        private fun mix(color: Int, share: Float): Int {
            val target = if (share > 0) 255 else 0
            fun channel(value: Int) = (value + (target - value) * kotlin.math.abs(share)).roundToInt()
            return Color.rgb(channel(Color.red(color)), channel(Color.green(color)), channel(Color.blue(color)))
        }
    }
}
