package io.github.jalexsir.ewidget.app.ui

import androidx.compose.foundation.Canvas
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ColumnScope
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.RowScope
import androidx.compose.foundation.layout.WindowInsets
import androidx.compose.foundation.layout.WindowInsetsSides
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.only
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.safeDrawing
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.layout.windowInsetsPadding
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.drawscope.drawIntoCanvas
import androidx.compose.ui.graphics.nativeCanvas
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import io.github.jalexsir.ewidget.app.render.Painter

/** Жовта шапка: тло заходить під системну панель, вміст — ні. */
@Composable
fun Header(modifier: Modifier = Modifier, content: @Composable ColumnScope.() -> Unit) {
    val palette = LocalPalette.current
    Box(
        modifier.fillMaxWidth()
            .background(Brush.verticalGradient(listOf(Color(palette.headerTop), Color(palette.headerBottom))))
            .windowInsetsPadding(WindowInsets.safeDrawing.only(WindowInsetsSides.Horizontal + WindowInsetsSides.Top)),
        contentAlignment = Alignment.Center,
    ) {
        Column(Modifier.widthIn(max = CONTENT_WIDTH).fillMaxWidth().padding(start = 20.dp, end = 8.dp, top = 8.dp, bottom = 14.dp), content = content)
    }
}

/** Заголовок підекрана зі стрілкою назад. */
@Composable
fun TitleHeader(title: String, action: @Composable RowScope.() -> Unit = {}) = Header {
    Row(verticalAlignment = Alignment.CenterVertically) {
        action()
        Text(
            title, Modifier.weight(1f).semantics { heading() },
            color = Color(LocalPalette.current.headerMain), style = MaterialTheme.typography.titleLarge, fontWeight = FontWeight.Bold,
        )
    }
}

@Composable
fun Card(modifier: Modifier = Modifier, content: @Composable ColumnScope.() -> Unit) = Column(
    modifier.fillMaxWidth().background(MaterialTheme.colorScheme.surfaceContainer, RoundedCornerShape(20.dp)).padding(16.dp), content = content,
)

/** Малює тим самим кодом, що й віджети; розміри в dp. */
@Composable
fun Drawing(modifier: Modifier, draw: (painter: Painter, width: Float, height: Float) -> Unit) = Canvas(modifier) {
    drawIntoCanvas {
        val canvas = it.nativeCanvas
        canvas.save()
        canvas.scale(density, density)
        draw(Painter(canvas), size.width / density, size.height / density)
        canvas.restore()
    }
}

val CONTENT_WIDTH = 640.dp
