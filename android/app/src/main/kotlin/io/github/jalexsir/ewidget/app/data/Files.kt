package io.github.jalexsir.ewidget.app.data

import kotlinx.serialization.Serializable

object Files {
    const val SCHEDULE = "schedule.json"
    const val ADDRESS = "address.json"
    const val ALERT = "alert.json"
    const val NOTICES = "notices.json"
    const val UPDATE = "update.json"
}

/** Нагадування, заплановані раніше за [since], не показуються; [shown] — уже показані. */
@Serializable
data class NoticeLog(val since: Long = 0, val shown: List<String> = emptyList())
