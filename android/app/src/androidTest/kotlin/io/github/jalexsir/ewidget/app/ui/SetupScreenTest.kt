package io.github.jalexsir.ewidget.app.ui

import androidx.compose.runtime.mutableStateOf
import androidx.compose.ui.test.assertIsDisplayed
import androidx.compose.ui.test.assertIsNotEnabled
import androidx.compose.ui.test.assertTextContains
import androidx.compose.ui.test.junit4.createComposeRule
import androidx.compose.ui.test.onNodeWithContentDescription
import androidx.compose.ui.test.onNodeWithTag
import androidx.compose.ui.test.onNodeWithText
import androidx.compose.ui.test.performClick
import androidx.compose.ui.test.performScrollTo
import androidx.compose.ui.test.performTextInput
import androidx.test.ext.junit.runners.AndroidJUnit4
import io.github.jalexsir.ewidget.core.place.AddressProblem
import io.github.jalexsir.ewidget.core.place.ProblemKind
import io.github.jalexsir.ewidget.core.view.Messages
import org.junit.Assert.assertEquals
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith

@RunWith(AndroidJUnit4::class)
class SetupScreenTest {
    @get:Rule
    val rule = createComposeRule()
    private val state = mutableStateOf(SetupState())
    private var submits = 0
    private var picked: String? = null

    private fun show() = rule.setContent {
        EWidgetTheme(null) { SetupScreen(state.value, { state.value = SetupState(it) }, { picked = it }, { submits++ }) }
    }

    @Test
    fun everyMessageKeepsTheText() {
        show()
        rule.onNodeWithTag("place").performTextInput("Шевченка, 5")
        val messages = ProblemKind.entries.map { Messages.forProblem(AddressProblem(it)) } + Messages.ONLY_NUMBER + Messages.OFFLINE
        for (message in messages) {
            state.value = state.value.copy(error = message)
            rule.onNodeWithText(message, useUnmergedTree = true).assertExists()
            rule.onNodeWithTag("place").assertTextContains("Шевченка, 5")
        }
    }

    @Test
    fun busyFormCannotBeSentAgain() {
        show()
        rule.onNodeWithText("Показати графік").performScrollTo().performClick()
        assertEquals(1, submits)
        state.value = SetupState("4.2", busy = true)
        rule.onNodeWithContentDescription("Шукаємо", useUnmergedTree = true).assertExists()
        rule.onNodeWithTag("place").assertIsNotEnabled()
    }

    @Test
    fun streetIsChosenByTouch() {
        show()
        state.value = SetupState("Шевченка, 5", error = "Уточніть вулицю", options = listOf("бул. Шевченка Тараса", "пров. Шевченка Тараса"))
        rule.onNodeWithText("пров. Шевченка Тараса").performScrollTo().assertIsDisplayed().performClick()
        assertEquals("пров. Шевченка Тараса", picked)
    }
}
