package io.github.jalexsir.ewidget.app.render

import kotlin.random.Random

/** Вишиванка замість годин, коли відключень немає. [seed] лишає візерунок сталим протягом дня. */
class OrnamentRenderer(private val painter: Painter, private val palette: Palette) {

    fun draw(centerX: Float, top: Float, step: Float, seed: Int) {
        val lines = lines(Random(seed))
        val left = centerX - lines.first().length * step / 2
        lines.forEachIndexed { row, line ->
            line.forEachIndexed { column, mark ->
                val color = when (mark) {
                    'o' -> palette.ornamentRed
                    '#' -> palette.ornament
                    else -> return@forEachIndexed
                }
                painter.cube(left + column * step + 0.3f, top + row * step + 0.3f, step - 0.6f, step - 0.6f, color)
            }
        }
    }

    private fun lines(random: Random): List<String> {
        val columns = listOf(STITCH) + List(5) { listOf(MOTIFS.random(random), STITCH) }.flatten()
        return List(ROWS) { row -> columns.joinToString("") { it[row] } }
    }

    companion object {
        const val ROWS = 5
        const val COLUMNS = 31

        // # чорний піксель, o червоний.
        private val STITCH = listOf(".", ".", "o", ".", ".")
        private val MOTIFS = listOf(
            listOf("..#..", ".o.o.", "#...#", ".o.o.", "..#.."),
            listOf("..#..", ".ooo.", "#o#o#", ".ooo.", "..#.."),
            listOf("..#..", "..o..", "#o#o#", "..o..", "..#.."),
            listOf("#...#", ".o.o.", "..#..", ".o.o.", "#...#"),
            listOf("#.#.#", ".ooo.", "#o#o#", ".ooo.", "#.#.#"),
            listOf("#o#o#", "o...o", "#...#", "o...o", "#o#o#"),
            listOf("#.#.#", ".o.o.", "#.#.#", ".o.o.", "#.#.#"),
        )
    }
}
