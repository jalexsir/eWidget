package io.github.jalexsir.ewidget.core.view

import io.github.jalexsir.ewidget.core.place.AddressProblem
import io.github.jalexsir.ewidget.core.place.ProblemKind

/** Пояснення під полем місця: specs/005-android-app/contracts/app-ui.md. */
object Messages {
    const val EMPTY = "Вкажіть чергу, напр. 4.2, або адресу в Києві, напр. Хрещатик, 12"
    const val ONLY_NUMBER = "Вкажіть повну чергу, напр. 4.2, або адресу з вулицею"
    const val OFFLINE = "Немає зв'язку. Спробуйте ще раз"

    fun forInput(text: String): String? = when {
        text.isBlank() -> EMPTY
        text.trim().all { it.isDigit() } -> ONLY_NUMBER
        else -> null
    }

    fun forProblem(problem: AddressProblem): String = when (problem.kind) {
        ProblemKind.STREET_MISSING -> EMPTY
        ProblemKind.HOUSE_MISSING -> "Додайте номер будинку, напр. Хрещатик, 12"
        ProblemKind.STREET_UNKNOWN -> "Вулицю не знайдено. Перевірте назву"
        ProblemKind.STREET_AMBIGUOUS -> "Уточніть вулицю"
        ProblemKind.HOUSE_UNKNOWN -> "Будинок не знайдено. Перевірте номер"
        ProblemKind.ENTRANCE_NEEDED -> "Уточніть ввід"
        ProblemKind.UNCONFIRMED -> "Адресу ще не підтверджено. Спробуйте за кілька хвилин"
    }
}
