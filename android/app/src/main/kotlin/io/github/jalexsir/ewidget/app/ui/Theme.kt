package io.github.jalexsir.ewidget.app.ui

import androidx.compose.foundation.isSystemInDarkTheme
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.darkColorScheme
import androidx.compose.material3.lightColorScheme
import androidx.compose.runtime.Composable
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.runtime.remember
import androidx.compose.runtime.staticCompositionLocalOf
import androidx.compose.ui.graphics.Color
import io.github.jalexsir.ewidget.app.render.Palette

val LocalPalette = staticCompositionLocalOf<Palette> { error("Палітру не задано") }

/** Власні кольори замість кольорів шпалер: застосунок виглядає як віджет. */
@Composable
fun EWidgetTheme(themeColor: String?, content: @Composable () -> Unit) {
    val dark = isSystemInDarkTheme()
    val palette = remember(dark, themeColor) { Palette(dark, themeColor) }
    val accent = Color(palette.on)
    val ink = Color(palette.headerMain)
    val background = Color(palette.background)
    val main = Color(palette.main)
    val muted = Color(palette.muted)
    val card = Color(palette.card)
    // Жовтий текст на білому не прочитати, тому написи кнопок у світлій темі темні.
    val scheme = (if (dark) darkColorScheme() else lightColorScheme()).copy(
        primary = if (dark) accent else ink,
        onPrimary = if (dark) ink else Color.White,
        primaryContainer = accent, onPrimaryContainer = ink,
        secondaryContainer = accent, onSecondaryContainer = ink,
        background = background, onBackground = main,
        surface = background, onSurface = main, onSurfaceVariant = muted,
        surfaceContainer = card, surfaceContainerHigh = card, surfaceContainerHighest = card,
        outline = muted, outlineVariant = Color(palette.divider),
    )
    CompositionLocalProvider(LocalPalette provides palette) { MaterialTheme(colorScheme = scheme, content = content) }
}
