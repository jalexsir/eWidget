package io.github.jalexsir.ewidget.core.alert

/** Повідомлення сервера: specs/005-android-app/contracts/push-message.md. */
object AlertPush {
    /** null, якщо формат невідомий: тоді телефон питає джерело сам. */
    fun parse(data: Map<String, String>): AlertUpdate? {
        if (data["v"] != "1") return null
        return AlertUpdate(
            city = data["city"] ?: return null,
            level = AlertLevel.of(data["level"]) ?: return null,
            since = data["since"]?.toLongOrNull() ?: return null,
            checkedAt = data["checkedAt"]?.toLongOrNull() ?: return null,
            pushed = true,
        )
    }
}
