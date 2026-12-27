package io.github.jalexsir.ewidget.app

import android.graphics.Color
import android.os.Bundle
import androidx.activity.ComponentActivity
import androidx.activity.SystemBarStyle
import androidx.activity.compose.BackHandler
import androidx.activity.compose.setContent
import androidx.activity.enableEdgeToEdge
import androidx.activity.viewModels
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.material3.Surface
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.lifecycle.Lifecycle
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import androidx.lifecycle.lifecycleScope
import androidx.lifecycle.repeatOnLifecycle
import io.github.jalexsir.ewidget.app.ui.EWidgetTheme
import io.github.jalexsir.ewidget.app.ui.MainViewModel
import io.github.jalexsir.ewidget.app.ui.PermissionPrompts
import io.github.jalexsir.ewidget.app.ui.ScheduleScreen
import io.github.jalexsir.ewidget.app.ui.SettingsScreen
import io.github.jalexsir.ewidget.app.ui.SetupScreen
import io.github.jalexsir.ewidget.core.view.Content
import kotlinx.coroutines.launch

class MainActivity : ComponentActivity() {
    private val model: MainViewModel by viewModels()

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        // Шапка завжди світла, тож значки системної панелі темні в обох темах.
        enableEdgeToEdge(statusBarStyle = SystemBarStyle.light(Color.TRANSPARENT, Color.TRANSPARENT))
        lifecycleScope.launch { repeatOnLifecycle(Lifecycle.State.STARTED) { model.watch() } }
        setContent {
            val state by model.state.collectAsStateWithLifecycle()
            val setup by model.setup.collectAsStateWithLifecycle()
            val preview by model.preview.collectAsStateWithLifecycle()
            val verify by model.verify.collectAsStateWithLifecycle()
            var settingsOpen by rememberSaveable { mutableStateOf(false) }
            val loaded = state ?: return@setContent
            // Після вдалої зміни місця повертаємося до графіка.
            LaunchedEffect(verify) { if (verify) settingsOpen = false }
            EWidgetTheme(loaded.settings.themeColor) {
                Surface(Modifier.fillMaxSize()) {
                    when {
                        loaded.settings.place == null -> SetupScreen(setup, model::type, model::pick, model::submit)
                        settingsOpen -> {
                            BackHandler { settingsOpen = false }
                            SettingsScreen(model, loaded.settings) { settingsOpen = false }
                        }
                        else -> {
                            ScheduleScreen(
                                content = loaded.content, refreshing = loaded.refreshing, verify = verify,
                                alertNotice = when {
                                    preview != null -> "Це лише перегляд. Вимкнути його можна в налаштуваннях"
                                    (loaded.content as? Content.Schedule)?.view?.alert != null -> "Застосунок не замінює офіційного оповіщення"
                                    else -> null
                                },
                                onRefresh = model::refresh, onVerified = { model.verify.value = false },
                                onSettings = { model.openPlace(); settingsOpen = true },
                            )
                            if (loaded.content is Content.Schedule && !verify) PermissionPrompts(loaded.settings, model::change)
                        }
                    }
                }
            }
        }
    }
}
