package io.github.jalexsir.ewidget.app.ui

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.WindowInsets
import androidx.compose.foundation.layout.WindowInsetsSides
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.only
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.safeDrawing
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.layout.windowInsetsPadding
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.unit.dp
import io.github.jalexsir.ewidget.app.render.OrnamentRenderer
import io.github.jalexsir.ewidget.app.render.Palette

@Composable
fun SetupScreen(state: SetupState, onType: (String) -> Unit, onPick: (String) -> Unit, onSubmit: () -> Unit) {
    val palette: Palette = LocalPalette.current
    Column(Modifier.fillMaxSize(), horizontalAlignment = Alignment.CenterHorizontally) {
        TitleHeader("eWidget")
        Column(
            Modifier.fillMaxSize().verticalScroll(rememberScrollState())
                .windowInsetsPadding(WindowInsets.safeDrawing.only(WindowInsetsSides.Horizontal + WindowInsetsSides.Bottom))
                .widthIn(max = CONTENT_WIDTH).padding(20.dp),
            verticalArrangement = Arrangement.spacedBy(16.dp),
        ) {
            Drawing(Modifier.fillMaxWidth().height(64.dp)) { painter, width, _ ->
                OrnamentRenderer(painter, palette).draw(width / 2, 6f, minOf(10f, width / OrnamentRenderer.COLUMNS), 7)
            }
            Text("Коли буде світло?", style = MaterialTheme.typography.headlineMedium)
            Text(
                "Івано-Франківськ: номер черги, напр. 4.2\nКиїв: вулиця й будинок, напр. Хрещатик, 12",
                style = MaterialTheme.typography.bodyLarge, color = MaterialTheme.colorScheme.onSurfaceVariant,
            )
            PlaceForm(state, onType, onPick, onSubmit)
            Text(
                "Підтримуються Київ та Івано-Франківськ. Адреса зберігається лише на телефоні; її бачить тільки київський сервіс графіків.",
                style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.onSurfaceVariant,
            )
        }
    }
}
