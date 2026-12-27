package io.github.jalexsir.ewidget.app.ui

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.text.KeyboardActions
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.semantics.LiveRegionMode
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.liveRegion
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.input.ImeAction
import androidx.compose.ui.text.input.KeyboardCapitalization
import androidx.compose.ui.unit.dp

/** Одне поле для черги або адреси; те саме в першому налаштуванні й у зміні місця. */
@Composable
fun PlaceForm(state: SetupState, onType: (String) -> Unit, onPick: (String) -> Unit, onSubmit: () -> Unit) {
    Column(verticalArrangement = Arrangement.spacedBy(12.dp)) {
        OutlinedTextField(
            value = state.text,
            onValueChange = onType,
            modifier = Modifier.fillMaxWidth().testTag("place"),
            enabled = !state.busy,
            label = { Text("Черга або адреса") },
            placeholder = { Text("4.2 або Хрещатик, 12") },
            isError = state.error != null,
            supportingText = state.error?.let { { Text(it, Modifier.semantics { liveRegion = LiveRegionMode.Polite }) } },
            singleLine = true,
            keyboardOptions = KeyboardOptions(capitalization = KeyboardCapitalization.Words, imeAction = ImeAction.Done),
            keyboardActions = KeyboardActions(onDone = { onSubmit() }),
        )
        for (option in state.options) {
            OutlinedButton(onClick = { onPick(option) }, modifier = Modifier.fillMaxWidth()) { Text(option) }
        }
        Button(
            onClick = onSubmit,
            enabled = !state.busy,
            modifier = Modifier.fillMaxWidth().heightIn(min = 52.dp),
            colors = ButtonDefaults.buttonColors(MaterialTheme.colorScheme.primaryContainer, MaterialTheme.colorScheme.onPrimaryContainer),
        ) {
            if (state.busy) CircularProgressIndicator(Modifier.size(22.dp).semantics { contentDescription = "Шукаємо" }, strokeWidth = 2.dp)
            else Text("Показати графік")
        }
    }
}
