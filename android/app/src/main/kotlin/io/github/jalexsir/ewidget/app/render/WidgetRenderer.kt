package io.github.jalexsir.ewidget.app.render

import android.graphics.Bitmap
import android.graphics.Canvas
import android.graphics.Path
import android.graphics.RectF
import io.github.jalexsir.ewidget.core.alert.AlertLevel
import io.github.jalexsir.ewidget.core.place.Kyiv
import io.github.jalexsir.ewidget.core.place.where
import io.github.jalexsir.ewidget.core.schedule.Power
import io.github.jalexsir.ewidget.core.schedule.SLOTS
import io.github.jalexsir.ewidget.core.time.DAY_MINUTES
import io.github.jalexsir.ewidget.core.view.AlertView
import io.github.jalexsir.ewidget.core.view.Content
import io.github.jalexsir.ewidget.core.view.RangeView
import io.github.jalexsir.ewidget.core.view.ViewState
import kotlin.math.abs
import kotlin.math.roundToInt
import kotlin.math.sqrt

/**
 * Види віджетів: specs/006-android-widget-design/contracts/widget-layout.md.
 * Картка має сталі пропорції [width]×[height] і займає не більше [share] ширини екрана.
 */
enum class WidgetLayout(val width: Float, val height: Float, val share: Float) {
    MEDIUM(329f, 155f, 0.88f),
    SQUARE(155f, 155f, 0.42f),
    ROW(300f, 72f, 0.88f),
    TINY(150f, 72f, 0.42f);

    /** Замість надто вузького «Графіка» — кільце. */
    fun fitting(width: Float): WidgetLayout = if (this == MEDIUM && width < 230) SQUARE else this

    /** Масштаб картки для місця [width]×[height] на екрані завширшки [screen]. */
    fun scale(width: Float, height: Float, screen: Float): Float {
        val limit = share * screen
        // Місце, помітно ширше за типове, означає, що користувач сам розтягнув малий віджет.
        val stretched = share < 0.5f && width > 1.25f * limit
        val room = if (stretched) width else minOf(width, limit)
        return minOf(room / this.width, height / this.height)
    }
}

/** [width] і [height] — місце на головному екрані в dp, [screen] — ширина екрана вертикально. */
class WidgetSize(
    val width: Float, val height: Float, val screen: Float,
    val density: Float, val fontScale: Float, val corner: Float, val maxPixels: Int,
)

/** Малює картку віджета одним зображенням; те саме робить на всіх версіях Android. */
class WidgetRenderer(
    private val palette: Palette,
    private val fonts: Fonts,
    private val version: String,
    private val inspect: ((String, RectF) -> Unit)? = null,
) {

    fun bitmap(content: Content, kind: WidgetLayout, size: WidgetSize): Bitmap {
        val layout = kind.fitting(size.width)
        val scale = layout.scale(size.width, size.height, size.screen)
        val width = layout.width * scale
        val height = layout.height * scale
        val wanted = width * height * size.density * size.density
        val density = if (wanted > size.maxPixels) size.density * sqrt(size.maxPixels / wanted) else size.density
        val bitmap = Bitmap.createBitmap(
            (width * density).toInt().coerceAtLeast(1), (height * density).toInt().coerceAtLeast(1), Bitmap.Config.ARGB_8888,
        )
        // За цією щільністю віджет показує зображення в натуральному розмірі.
        bitmap.density = (160 * density).roundToInt()
        val canvas = Canvas(bitmap)
        canvas.scale(density, density)
        canvas.clipPath(Path().apply { addRoundRect(RectF(0f, 0f, width, height), size.corner, size.corner, Path.Direction.CW) })
        canvas.drawColor(palette.background)
        canvas.scale(scale, scale)
        val report = inspect?.let { { text: String, box: RectF -> it(text, RectF(box.left * scale, box.top * scale, box.right * scale, box.bottom * scale)) } }
        Sheet(Painter(canvas, fonts, report), layout, size.fontScale.coerceAtLeast(1f)).draw(content)
        return bitmap
    }

    /** Елемент стовпчика; [draw] отримує верхній край. */
    private class Block(val height: Float, val draw: (Float) -> Unit)

    /** Елемент рядка; [draw] отримує лівий край, базову лінію та масштаб. */
    private class Piece(val width: Float, val draw: (x: Float, y: Float, scale: Float) -> Unit)

    private inner class Sheet(val painter: Painter, val layout: WidgetLayout, val fontScale: Float) {
        val icons = IconRenderer(painter)
        val width = layout.width
        val height = layout.height
        val centerX = width / 2
        val small = fontScale.coerceAtMost(1.15f)

        fun draw(content: Content) = when (content) {
            is Content.Schedule -> when (layout) {
                WidgetLayout.MEDIUM -> medium(content)
                WidgetLayout.SQUARE -> square(content)
                WidgetLayout.ROW -> row(content)
                WidgetLayout.TINY -> tiny(content)
            }
            else -> when (layout) {
                WidgetLayout.MEDIUM, WidgetLayout.SQUARE -> message(content)
                WidgetLayout.ROW, WidgetLayout.TINY -> shortMessage(content)
            }
        }

        // ---------- Спільне ----------

        private fun cap(size: Float) = painter.capHeight(size)

        /** Малює стовпчик із [top] з однаковими проміжками [gap]; повертає нижній край. */
        private fun column(blocks: List<Block>, top: Float, gap: Float): Float {
            var y = top
            for (block in blocks) {
                block.draw(y)
                y += block.height + gap
            }
            return y - gap
        }

        private fun heightOf(blocks: List<Block>) = blocks.sumOf { it.height.toDouble() }.toFloat()

        private fun colorOf(alert: AlertView?) = alert?.let { palette.danger(it.level) } ?: palette.main

        private fun line(text: String, size: Float, color: Int, bold: Boolean = false, room: Float = width - 2 * SIDE, outline: Int? = null): Block {
            val fitted = painter.fitted(text, size, room, bold)
            return Block(cap(fitted)) { painter.text(text, centerX, it + cap(fitted) / 2, fitted, color, bold, Align.CENTER, outline = outline) }
        }

        private fun words(text: String, size: Float, color: Int, bold: Boolean = false, before: Float = 0f, outline: Int? = null) =
            Piece(before + painter.textWidth(text, size, bold)) { x, y, scale ->
                painter.text(text, x + before * scale, y - cap(size * scale) / 2, size * scale, color, bold, outline = outline)
            }

        /** Рядок частин, відцентрований цілком; завеликий зменшується. [ink] — видима висота, якщо значок вищий за текст. */
        private fun group(size: Float, room: Float, pieces: List<Piece>, ink: Float = cap(size)): Block {
            val total = pieces.sumOf { it.width.toDouble() }.toFloat()
            val scale = minOf(1f, room / total)
            return Block(ink * scale) { top ->
                var x = centerX - total * scale / 2
                val y = top + (ink + cap(size)) / 2 * scale
                for (piece in pieces) {
                    piece.draw(x, y, scale)
                    x += piece.width * scale
                }
            }
        }

        // ---------- «Графік» ----------

        private inner class Body(val blocks: List<Block>, val chart: TimelineRenderer, rows: Int) {
            val ink = chart.inkBottom(rows) - chart.inkTop
            val gap = (height - HEADER - heightOf(blocks) - 1 - ink) / (blocks.size + 1 + CHART_GAP + BOTTOM_GAP)
        }

        private fun body(content: Content.Schedule, k: Float): Body {
            val view = content.view
            val range = view.range
            val blocks = listOfNotNull(
                headline(view, 12.4f * k),
                when {
                    view.emergency -> line("Екстрені відключення", 24 * k, colorOf(view.alert), bold = true, outline = palette.outline(view.alert?.level))
                    range != null -> range(range, view.alert, k.coerceAtMost(1.3f))
                    else -> Block(OrnamentRenderer.ROWS * STEP) {
                        OrnamentRenderer(painter, palette).draw(centerX, it, STEP, content.place.id.hashCode() + view.rows.size)
                    }
                },
                view.then?.let { line(it, 11 * k, palette.muted) },
            )
            return Body(blocks, TimelineRenderer(painter, palette, text = k.coerceAtMost(1.25f)), view.rows.size)
        }

        // Найбільший текст, за якого проміжки лишаються помітними.
        private fun medium(content: Content.Schedule) {
            var k = fontScale.coerceAtMost(1.6f)
            while (k > 1f && body(content, k).gap < MIN_GAP) k -= 0.05f
            val body = body(content, k.coerceAtLeast(1f))
            header(content)
            val line = column(body.blocks, HEADER + body.gap, body.gap) + body.gap
            painter.rect(SIDE, line, width - 2 * SIDE, 1f, palette.divider)
            body.chart.draw(content.view, 10f, line + 1 + CHART_GAP * body.gap - body.chart.inkTop, width - 20)
        }

        private fun headline(view: ViewState, wanted: Float): Block {
            fun total(size: Float) = view.headline.sumOf { painter.textWidth(it.text, size, it.bold).toDouble() }.toFloat()
            val size = wanted * minOf(1f, (width - 2 * SIDE) / total(wanted))
            return Block(cap(size)) { top ->
                var x = centerX - total(size) / 2
                for (part in view.headline) x += painter.text(part.text, x, top + cap(size) / 2, size, palette.muted, bold = part.bold)
            }
        }

        // Період центрується разом із тривалістю.
        private fun range(range: RangeView, alert: AlertView?, k: Float): Block {
            val size = 29 * k
            fun time(text: String, before: Float) = words(text, size, colorOf(alert), bold = true, before = before, outline = palette.outline(alert?.level))
            val dash = Piece(5 + painter.textWidth("–", 22 * k)) { x, y, scale ->
                painter.text("–", x + 5 * scale, y - cap(size * scale) / 2, 22 * k * scale, palette.muted)
            }
            return group(size, width - 2 * SIDE, listOf(time(range.from, 0f), dash, time(range.to, 5f), words(range.length, 13 * k, palette.muted, before = 5f)))
        }

        private fun header(content: Content.Schedule) {
            val view = content.view
            val alert = view.alert
            painter.gradient(0f, 0f, width, HEADER, palette.headerTop, palette.headerBottom)
            // Коротка назва «Київ» лишає більше місця сумі ліворуч.
            val center = if (alert != null) 118f else if (content.place.where == Kyiv) 110f else 143f
            val side = (width - 2 * SIDE - center) / 2
            if (alert != null) {
                painter.baseline(alert.announced, SIDE, FIRST, 11f, palette.headerMain, bold = true, room = side)
            } else {
                val old = view.oldTotal
                val oldWidth = old?.let { painter.textWidth(it, 7.5f) + 3 } ?: 0f
                val used = painter.baseline(view.total, SIDE, FIRST, 11f, palette.headerMain, bold = true, room = side - oldWidth)
                if (old != null) painter.baseline(old, SIDE + used + 3, FIRST, 7.5f, palette.headerSecond, strike = true)
            }

            if (alert != null) {
                painter.baseline(view.second, SIDE, SECOND, 10f, palette.headerSecond, room = side)
                icons.badge(alert.level, centerX, 12.5f, 18f)
                painter.baseline(alert.title, centerX, SECOND + 1, 10.5f, palette.headerMain, bold = true, align = Align.CENTER, room = center - 4)
            } else {
                painter.baseline(content.place.where.title, centerX, FIRST, 14.5f, palette.headerMain, bold = true, align = Align.CENTER, room = center - 4)
                val caption = content.place.where.caption(content.place, content.group)
                val mark = if (fontScale <= 1.15f) " (v$version)" else ""
                val total = painter.textWidth(caption, 10.5f) + painter.textWidth(mark, 8f)
                val left = centerX - total / 2
                // Підпис коротший за назву міста, тож довгому тексту ліворуч лишається більше місця.
                painter.baseline(view.second, SIDE, SECOND, 10f, palette.headerSecond, room = left - SIDE - 6)
                val used = painter.baseline(caption, left, SECOND, 10.5f, palette.headerSecond)
                painter.baseline(mark, left + used, SECOND, 8f, palette.headerSecond)
            }

            // Два стовпчики: значок над індикатором, стан над часом перевірки.
            val status = view.status
            val size = painter.fitted(status.text, 11f, side - 17, bold = true)
            val left = width - SIDE - maxOf(painter.textWidth(status.text, size, bold = true), painter.textWidth(view.checkedAt, 10f))
            painter.baseline(status.text, left, FIRST, size, palette.headerStatus, bold = true)
            painter.baseline(view.checkedAt, left, SECOND, 10f, palette.headerSecond)
            icons.status(status.icon, left - 9, FIRST - cap(size) / 2, 0.55f, palette.headerStatus)
            icons.led(left - 9, SECOND - cap(10f) / 2, 11f, palette.status(status.color))
        }

        // ---------- «Кільце» ----------

        private fun square(content: Content.Schedule) {
            val view = content.view
            RingRenderer(painter, palette).draw(view, centerX, height / 2, 1f)
            icons.led(17f, 17f, 12f, palette.status(view.status.color))
            val corner = content.place.where.corner(content.place, content.group)
            painter.text(corner, width - 12, 17f, (if (corner.length > 5) 10 else 12) * small, palette.muted, bold = true, align = Align.RIGHT, room = CORNER)
            view.alert?.let { icons.badge(it.level, 19f, height - 19, 17f) }
                ?: if (view.unconfirmed) unconfirmed(19f, height - 19) else if (fontScale <= 1.15f) version() else Unit
            painter.text(view.checkedAt, width - 12, height - 17, 9.5f * small, palette.muted, align = Align.RIGHT, room = CORNER)

            val lines = squareLines(view)
            val sizes = lines.map { if (it.text == null) ICON else cap(it.size) }
            val gap = minOf(7f, (RING_ROOM - sizes.sum()) / (lines.size - 1))
            var top = (height - sizes.sum() - gap * (lines.size - 1)) / 2
            lines.forEachIndexed { i, line ->
                val middle = top + sizes[i] / 2
                if (line.text == null) icons.status(view.status.icon, centerX, middle, ICON / 20, palette.main) else {
                    // Рядок не виходить за внутрішнє коло, де рухається трикутник часу.
                    val far = abs(middle - height / 2) + sizes[i] / 2
                    val room = 2 * sqrt(INNER * INNER - far * far)
                    painter.text(line.text, centerX, middle, line.size, line.color, line.bold, Align.CENTER, room, outline = line.outline)
                }
                top += sizes[i] + gap
            }
        }

        private fun version() {
            painter.text("v$version", 12f, height - 17, 9f, palette.muted, room = CORNER)
        }

        private fun unconfirmed(x: Float, y: Float) {
            painter.circle(x, y, 8f, palette.muted)
            painter.text("?", x, y, 12f, palette.background, bold = true, align = Align.CENTER)
        }

        private fun squareLines(view: ViewState): List<RingLine> = buildList {
            add(RingLine(null, 0f, palette.main))
            if (view.emergency) {
                for (text in listOf("Екстрені", "відключення")) add(RingLine(text, 14 * small, palette.main, bold = true))
                add(RingLine("графіки не діють", 9.5f * small, palette.muted))
                return@buildList
            }
            add(RingLine(view.status.text, 12 * small, palette.main, bold = true))
            val range = view.range
            if (range == null) {
                for (text in listOf("до кінця дня", "без відключень")) add(RingLine(text, 10 * small, palette.muted))
                return@buildList
            }
            add(RingLine("${range.from}–${range.to}", 14.5f * small, colorOf(view.alert), bold = true, outline = palette.outline(view.alert?.level)))
            left(view)?.let { add(RingLine(it, 10.5f * small, palette.muted)) }
            if (view.tomorrow) add(RingLine(if (view.running) "до завтра" else "завтра", 9 * small, palette.muted, bold = true))
        }

        private fun left(view: ViewState) = view.timeLeft?.let { "${if (view.running) "ще" else "через"} $it" }

        // ---------- «Рядок» і «Малий» ----------

        // Є світло — високі, немає — низькі, можливе відключення — середні.
        private fun bar(view: ViewState, x: Float, bottom: Float) {
            val length = width - 2 * x
            val pitch = length / SLOTS
            view.rows.first().cells.forEachIndexed { slot, cell ->
                val tick = when (cell) { Power.ON -> 10f; Power.OFF -> 5f; Power.POSSIBLE -> 7.5f }
                val left = x + slot * pitch + pitch * 0.12f
                val side = pitch * 0.76f
                if (cell == Power.OFF) painter.round(left - 0.4f, bottom - tick - 0.4f, side + 0.8f, tick + 0.8f, 0.9f, palette.offEdge)
                painter.round(left, bottom - tick, side, tick, 0.6f, palette.power(cell, view.emergency))
            }
            val now = x + view.minute.toFloat() / DAY_MINUTES * length
            painter.shape(floatArrayOf(0f, 0f, -2.6f, -3.4f, 2.6f, -3.4f), now, bottom - 10.8f, 1f, palette.marker(view))
        }

        /** Стовпчик і шкала під ним з однаковими проміжками, зокрема зверху й знизу. */
        private fun withBar(view: ViewState, side: Float, blocks: List<Block>) {
            val gap = (height - heightOf(blocks) - BAR) / (blocks.size + 2)
            column(blocks, gap, gap)
            bar(view, side, height - gap)
        }

        private fun row(content: Content.Schedule) {
            val view = content.view
            val alert = view.alert
            val room = width - 2 * SIDE
            val first = 13 * small
            val main = 19 * small
            fun status(size: Float) = Piece(18f) { x, y, scale -> icons.status(view.status.icon, x + 6 * scale, y - cap(size * scale) / 2, 0.7f * scale, palette.main) }
            val range = view.range?.let { words("${it.from} – ${it.to}", main, colorOf(alert), bold = true, outline = palette.outline(alert?.level)) }
            val left = left(view)?.let { words(it, 12 * small, palette.muted, before = 8f) }
            val blocks = when {
                alert != null -> listOf(
                    group(first, room, listOf(
                        Piece(22f) { x, y, scale -> icons.badge(alert.level, x + 8 * scale, y - cap(first * scale) / 2, 16 * scale) },
                        words(alert.title, first, palette.main, bold = true),
                    ), ink = 16f),
                    if (range != null) group(main, room, listOfNotNull(status(main), range, left), ink = 14f)
                    else group(16 * small, room, listOf(status(16 * small), words(if (view.emergency) "Екстрені відключення" else "Без відключень", 16 * small, palette.main, bold = true)), ink = 14f),
                )
                view.emergency -> listOf(
                    group(16 * small, room, listOf(status(16 * small), words("Екстрені відключення", 16 * small, palette.main, bold = true)), ink = 14f),
                    line("Графіки не діють", 13 * small, palette.muted),
                )
                else -> {
                    val corner = if (view.unconfirmed) "тривога?" else if (view.tomorrow && !view.running) "завтра" else content.place.where.corner(content.place, content.group)
                    listOf(
                        group(first, room, listOf(status(first), words(view.status.text, first, palette.main, bold = true), words("· $corner", 12 * small, palette.muted, before = 5f)), ink = 14f),
                        if (range != null) group(main, room, listOfNotNull(range, left)) else line("До кінця дня без відключень", 14 * small, palette.muted),
                    )
                }
            }
            withBar(view, SIDE, blocks)
        }

        private fun tiny(content: Content.Schedule) {
            val view = content.view
            val alert = view.alert
            val time = view.nextChange.takeIf { !view.emergency && !view.soon }
            val label = if (view.emergency) "екстр." else if (view.soon) "зараз" else time ?: view.status.text
            withBar(view, 12f, listOf(
                Block(ICON) { top ->
                    val middle = top + ICON / 2
                    if (alert == null) icons.status(view.status.icon, centerX, middle, ICON / 20, palette.main) else {
                        icons.status(view.status.icon, centerX - 11, middle, ICON / 20, palette.main)
                        icons.badge(alert.level, centerX + 11, middle, 17f)
                    }
                },
                line(
                    label, (if (time == null) 15 else 20) * small, if (time != null) colorOf(alert) else palette.main,
                    bold = true, room = width - 24, outline = if (time != null) palette.outline(alert?.level) else null,
                ),
            ))
        }

        // ---------- Повідомлення ----------

        private fun titleOf(content: Content) = if (content is Content.Message) content.title to content.details else Content.NoPlace.TITLE to Content.NoPlace.DETAILS

        private fun alertOf(content: Content) = (content as? Content.Message)?.alert

        private fun wrap(text: String, size: Float, room: Float, bold: Boolean): List<String> =
            text.split(" ").fold(listOf<String>()) { lines, word ->
                val joined = lines.lastOrNull()?.let { "$it $word" }
                if (joined != null && painter.textWidth(joined, size, bold) <= room) lines.dropLast(1) + joined else lines + word
            }

        private fun badged(alert: AlertView, size: Float, color: Int) = group(size, width - 2 * SIDE, listOf(
            Piece(24f) { x, y, scale -> icons.badge(alert.level, x + 9 * scale, y - cap(size * scale) / 2, 18 * scale) },
            words(alert.title, size, color, bold = true),
        ))

        /** «Графік» і «Кільце»: заголовок і пояснення посередині вільного місця. */
        private fun message(content: Content) {
            val (title, details) = titleOf(content)
            val alert = alertOf(content)
            val header = layout == WidgetLayout.MEDIUM
            val k = fontScale.coerceAtMost(1.3f)
            var top = 0f
            if (header) {
                top = HEADER
                painter.gradient(0f, 0f, width, HEADER, palette.headerTop, palette.headerBottom)
                val size = 14.5f
                val block = alert?.let { badged(it, size, palette.headerMain) } ?: line("eWidget", size, palette.headerMain, bold = true)
                block.draw((HEADER - block.height) / 2)
            }
            val room = width - 2 * SIDE
            val titleSize = (if (header) 17 else 15) * k
            val badge = alert?.takeIf { !header }?.let { Block(22f) { y -> icons.badge(it.level, centerX, y + 11, 22f) } }
            val blocks = listOfNotNull(badge) + wrap(title, titleSize, room, bold = true).map { line(it, titleSize, palette.main, bold = true) } +
                wrap(details, 11.5f * k, room, bold = false).map { line(it, 11.5f * k, palette.muted) }
            val gap = 9 * k
            column(blocks, (top + height - heightOf(blocks) - gap * (blocks.size - 1)) / 2, gap)
        }

        /** «Рядок» і «Малий»: у вузькому лише заголовок. */
        private fun shortMessage(content: Content) {
            val (title, details) = titleOf(content)
            val alert = alertOf(content)
            val room = width - 2 * SIDE
            val size = 14 * small
            val mark = if (alert == null) 0f else 22f
            val lines = wrap(title, size, room - mark, bold = true).take(2).map { Triple(it, size, true) } +
                if (layout == WidgetLayout.ROW) listOf(Triple(details, 11.5f * small, false)) else emptyList()
            val widest = lines.maxOf { (text, wanted, bold) -> minOf(room - mark, painter.textWidth(text, wanted, bold)) }
            // Значок і текст — одна група посередині.
            val left = centerX - (mark + widest) / 2
            alert?.let { icons.badge(it.level, left + 8, height / 2, 16f) }
            val center = left + mark + widest / 2
            val gap = 9f
            var y = (height - lines.sumOf { cap(it.second).toDouble() }.toFloat() - gap * (lines.size - 1)) / 2
            for ((text, wanted, bold) in lines) {
                painter.text(text, center, y + cap(wanted) / 2, wanted, if (bold) palette.main else palette.muted, bold, Align.CENTER, room = room - mark)
                y += cap(wanted) + gap
            }
        }
    }

    /** Рядок усередині кільця; без тексту — значок стану. */
    private class RingLine(val text: String?, val size: Float, val color: Int, val bold: Boolean = false, val outline: Int? = null)

    private companion object {
        const val SIDE = 14f
        const val STEP = 6.3f
        const val HEADER = 40f
        const val FIRST = 18.5f // базові лінії шапки
        const val SECOND = 32.5f
        const val MIN_GAP = 4.5f
        const val CHART_GAP = 0.55f // частки звичайного проміжку над шкалою і під нею
        const val BOTTOM_GAP = 1.1f
        const val ICON = 16f
        const val BAR = 14.2f // рисочка й трикутник над нею
        const val INNER = 46f // радіус вільного місця в кільці
        const val RING_ROOM = 80f
        const val CORNER = 30f // напис у куті не торкається кільця
    }
}
