package io.github.jalexsir.ewidget.app.ui

/** Стан застосунку без адреси, черги й групи: цей текст користувач надсилає сам. */
data class Diagnostics(
    val version: String,
    val android: String,
    val device: String,
    val city: String?,
    val scheduleCheckedAt: String?,
    val alertCheckedAt: String?,
    val alertFailedAt: String?,
    val push: String,
    val notifications: Boolean,
    val exactAlarms: Boolean,
    val backgroundRestricted: Boolean,
    val widgets: Int,
    val fontScale: Float,
) {
    fun text(): String {
        fun yes(value: Boolean) = if (value) "так" else "ні"
        return listOf(
            "eWidget $version, Android $android, $device",
            "Місто: ${city ?: "не вказано"}",
            "Графік перевірено: ${scheduleCheckedAt ?: "ніколи"}",
            "Тривогу перевірено: ${alertCheckedAt ?: "ніколи"}; збій: ${alertFailedAt ?: "немає"}",
            "Миттєві повідомлення: $push",
            "Сповіщення дозволено: ${yes(notifications)}",
            "Точний час дозволено: ${yes(exactAlarms)}",
            "Роботу у фоні обмежено: ${yes(backgroundRestricted)}",
            "Віджетів: $widgets, розмір шрифту: $fontScale",
        ).joinToString("\n")
    }
}
