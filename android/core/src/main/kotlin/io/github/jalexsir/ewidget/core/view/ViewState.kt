package io.github.jalexsir.ewidget.core.view

import io.github.jalexsir.ewidget.core.alert.AlertLevel
import io.github.jalexsir.ewidget.core.schedule.Power
import kotlinx.serialization.SerialName
import kotlinx.serialization.Serializable

@Serializable
enum class StatusIcon {
    @SerialName("bolt.fill") BOLT,
    @SerialName("bolt.slash.fill") BOLT_SLASH,
    @SerialName("questionmark") QUESTION,
    @SerialName("questionmark.circle") QUESTION_CIRCLE,
}

@Serializable
enum class StatusColor {
    @SerialName("34D058") GREEN,
    @SerialName("E5484D") RED,
    @SerialName("FFB020") AMBER,
    @SerialName("8E8E93") GRAY,
}

@Serializable
data class Status(val text: String, val color: StatusColor, val icon: StatusIcon)

@Serializable
data class AlertView(val level: AlertLevel, val title: String, val announced: String, val checked: String?)

@Serializable
data class TextPart(val text: String, val bold: Boolean)

@Serializable
data class RangeView(val from: String, val to: String, val length: String)

@Serializable
data class ChartRow(val name: String?, val cells: List<Power>)

/** Усе, що видно на екрані й віджетах. Поля збігаються з результатом buildView у eWidget.js. */
@Serializable
data class ViewState(
    val status: Status,
    val minute: Int,
    val alert: AlertView?,
    val total: String,
    val oldTotal: String?,
    val second: String,
    val checkedAt: String,
    val title: String,
    val countdown: String?,
    val soon: Boolean,
    val running: Boolean,
    val timeLeft: String?,
    val tomorrow: Boolean,
    val nextChange: String?,
    val headline: List<TextPart>,
    val range: RangeView?,
    val then: String?,
    val rows: List<ChartRow>,
    val emergency: Boolean = false,
    /** Тривога застаріла, і підтвердити її не вдалося. */
    val unconfirmed: Boolean = false,
)
