package io.github.jalexsir.ewidget.app.data

import io.github.jalexsir.ewidget.core.place.City
import io.github.jalexsir.ewidget.core.place.Place
import kotlinx.serialization.Serializable

/** specs/005-android-app/data-model.md, Settings. */
@Serializable
data class Settings(
    val version: Int = 1,
    val place: Place? = null,
    val themeColor: String? = null,
    val scheduleNotices: Boolean = true,
    val reminders: Boolean = true,
    val reminderMinutes: Int = 15,
    val quietFrom: Int = 23,
    val quietTo: Int = 7,
    val alertNotices: Boolean = true,
    val alertSound: Boolean = true,
    val noticesAsked: Boolean = false,
    val exactAlarmAsked: Boolean = false,
) {
    /** Значення поза межами замінюються типовими. */
    fun corrected(): Settings = copy(
        place = place?.takeIf { saved -> City.all.any { it.code == saved.city } },
        themeColor = themeColor?.uppercase()?.takeIf(HEX::matches),
        reminderMinutes = reminderMinutes.coerceIn(REMINDER_RANGE),
        quietFrom = quietFrom.takeIf { it in 0..23 } ?: 23,
        quietTo = quietTo.takeIf { it in 0..23 } ?: 7,
    )

    companion object {
        val REMINDER_RANGE = 5..60
        private val HEX = Regex("[0-9A-F]{6}")
    }
}
