package io.github.jalexsir.ewidget.core.place

import kotlinx.serialization.Serializable
import java.text.Normalizer

/**
 * Єдине місце користувача. [input] — введений текст, [id] — черга або відбиток адреси,
 * який саму адресу не розкриває.
 */
@Serializable
data class Place(val city: String, val input: String, val id: String) {
    companion object {
        private val QUEUE = Regex("""\d{1,2}\.\d{1,2}""")

        /** Номер черги означає Івано-Франківськ, будь-який інший текст є адресою в Києві. */
        fun of(value: String): Place? {
            val text = value.trim(::isSpace)
            if (text.isEmpty()) return null
            val queue = text.replaceFirst(',', '.')
            if (QUEUE.matches(queue)) return Place(IvanoFrankivsk.code, queue, queue)
            return Place(Kyiv.code, text, addressId(text))
        }

        // Різні записи однієї адреси мають спільний ідентифікатор.
        private fun addressId(text: String): String = "kyiv-" + textHash(
            try {
                val address = AddressParser.parse(text)
                (listOf(address.type?.key ?: "") + address.words.sorted() + houseKey(address.house)).joinToString("|")
            } catch (_: AddressProblem) {
                normalizeText(text)
            },
        )
    }
}

val Place.where: City get() = City.byCode(city)

internal fun textHash(text: String): String {
    var hash = 5381L
    var i = 0
    while (i < text.length) {
        // Як і в JavaScript: перебираються символи, а береться перша половина сурогатної пари.
        hash = (hash * 33 + text[i].code) % 4294967296L
        i += Character.charCount(text.codePointAt(i))
    }
    return hash.toString(36)
}

private const val LATIN = "abcehikmoptxy"
private const val CYRILLIC = "авсенікмортху"
private val APOSTROPHES = Regex("[’‘ʼ`′]")
private val SPACES = Regex("""[\s\u000B\u00A0\u1680\u2000-\u200A\u2028\u2029\u202F\u205F\u3000\uFEFF]+""")

private fun isSpace(char: Char): Boolean = SPACES.matches(char.toString())

internal fun normalizeText(value: String): String = Normalizer.normalize(value, Normalizer.Form.NFC).lowercase()
    .map { char -> LATIN.indexOf(char).let { if (it < 0) char else CYRILLIC[it] } }.joinToString("")
    .replace(APOSTROPHES, "'").replace(SPACES, " ").trim()

internal fun houseKey(value: String): String = normalizeText(value).replace("ввід", "ввод").replace(" ", "")
