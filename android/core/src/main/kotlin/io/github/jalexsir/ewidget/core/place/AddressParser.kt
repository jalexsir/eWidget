package io.github.jalexsir.ewidget.core.place

enum class ProblemKind(val code: String) {
    STREET_MISSING("street-missing"),
    HOUSE_MISSING("house-missing"),
    STREET_UNKNOWN("street-unknown"),
    STREET_AMBIGUOUS("street-ambiguous"),
    HOUSE_UNKNOWN("house-unknown"),
    ENTRANCE_NEEDED("entrance-needed"),
    UNCONFIRMED("unconfirmed"),
}

/** Проблема, яку може виправити користувач. */
class AddressProblem(val kind: ProblemKind, val options: List<String> = emptyList()) : Exception(kind.code)

enum class StreetType(val key: String, vararg val names: String) {
    STREET("вул", "вул", "вулиця"),
    LANE("пров", "пров", "провулок"),
    AVENUE("просп", "просп", "проспект"),
    BOULEVARD("бул", "бул", "бульв", "бульвар"),
    SQUARE("пл", "пл", "площа"),
    EMBANKMENT("наб", "наб", "набережна"),
    DESCENT("узвіз", "узвіз"),
    HIGHWAY("шосе", "шосе"),
    MAIDAN("майдан", "майдан"),
    DEAD_END("туп", "туп", "тупик"),
    SETTLEMENT("сел", "сел", "селище"),
    ROAD("дорога", "дорога"),
    ALLEY("алея", "алея");

    companion object {
        private val byName = entries.flatMap { type -> type.names.map { it to type } }.toMap()

        fun of(word: String): StreetType? = byName[word]
    }
}

data class Address(
    val type: StreetType?,
    val typeWord: String?,
    val words: List<String>,
    /** Слова для пошуку, від найдовшого. */
    val queries: List<String>,
    val house: String,
)

data class StreetName(val type: StreetType?, val words: List<String>)

object AddressParser {
    private val FLAT = Regex("""[\s,]*(^|[\s,])кв(артира)?\.?\s*\d+$""")
    private val BUILDING = Regex("""(^|[\s,])буд(инок)?\.?\s*(?=\d)""")
    private val ENTRANCE = Regex("""[\s,]+вв[оі]д\s*(\d+)$""")
    private val HOUSE_AFTER_COMMA = Regex("""^\s*\d""")
    private val ORDINAL = Regex("""\d+-(й|я|а|ша|га|та|го)""")
    private val LETTER = Regex("""\p{L}""")
    private val SEPARATORS = Regex("""[^\p{L}\p{N}']+""")
    private val WORD_CHAR = Regex("""[\p{L}\p{N}]""")

    fun parse(value: String): Address {
        var text = normalizeText(value).replace("пр-т", "просп").replace("б-р", "бул")
            .replaceFirst(FLAT, "").replaceFirst(BUILDING, ", ")
        val entrance = ENTRANCE.find(text)
        if (entrance != null) text = text.substring(0, entrance.range.first)
        val (street, number) = splitHouse(text)
        var words = wordsOf(street)
        if (words.none { LETTER.containsMatchIn(it) }) throw AddressProblem(ProblemKind.STREET_MISSING)
        if (number.isBlank()) throw AddressProblem(ProblemKind.HOUSE_MISSING)
        val at = if (StreetType.of(words.first()) != null) 0 else words.lastIndex
        val typeWord = words[at].takeIf { StreetType.of(it) != null && words.size > 1 }
        if (typeWord != null) words = words.filterIndexed { i, _ -> i != at }
        return Address(
            type = typeWord?.let(StreetType::of),
            typeWord = typeWord,
            words = words.map(::plainWord),
            queries = words.map { word -> word.split("'").sortedByDescending { it.length }.first() }.sortedByDescending { it.length },
            house = number.trim() + (entrance?.let { " ввод ${it.groupValues[1]}" } ?: ""),
        )
    }

    /** Тип у назві від сервісу може стояти не на початку: «Дарницький,пров.1-й Садовий». */
    fun streetName(value: String): StreetName {
        val words = wordsOf(value).map(::plainWord)
        val at = words.indexOfFirst { StreetType.of(it) != null }
        return if (at < 0) StreetName(null, words) else StreetName(StreetType.of(words[at]), words.filterIndexed { i, _ -> i != at })
    }

    private fun wordsOf(value: String) = normalizeText(value).split(SEPARATORS).filter { WORD_CHAR.containsMatchIn(it) }

    private fun plainWord(word: String) = word.replace("'", "")

    // Будинок стоїть після коми або є останнім словом, що починається з цифри.
    private fun splitHouse(text: String): Pair<String, String> {
        text.forEachIndexed { at, char ->
            if (char == ',' && HOUSE_AFTER_COMMA.containsMatchIn(text.substring(at + 1))) {
                return text.substring(0, at) to text.substring(at + 1)
            }
        }
        val parts = text.split(" ")
        val at = parts.withIndex().lastOrNull { (i, part) ->
            i > 0 && part.firstOrNull() in '0'..'9' && !ORDINAL.matches(part)
        }?.index ?: return text to ""
        val end = at + if (parts.getOrNull(at + 1)?.let(LETTER::matches) == true) 2 else 1 // «12 Б»
        return (parts.subList(0, at) + parts.drop(end)).joinToString(" ") to parts.subList(at, end).joinToString(" ")
    }
}

private operator fun CharRange.contains(char: Char?): Boolean = char != null && char >= first && char <= last
