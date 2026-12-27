package io.github.jalexsir.ewidget.app.ui

import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test

class DiagnosticsTest {
    private val sample = Diagnostics("1.0", "17", "Pixel", "Київ", "25.12 10:10", null, null, "WORKING", true, false, false, 2, 1f)

    /** Поля перелічено навмисно: нове поле змушує перевірити, чи не розкриває воно місце. */
    @Test
    fun hasOnlyKnownFields() {
        val fields = Diagnostics::class.java.declaredFields.map { it.name }.filterNot { it.startsWith("$") }.toSet()
        val known = setOf(
            "version", "android", "device", "city", "scheduleCheckedAt", "alertCheckedAt", "alertFailedAt", "push",
            "notifications", "exactAlarms", "backgroundRestricted", "widgets", "fontScale",
        )
        assertEquals(known, fields)
    }

    @Test
    fun readable() {
        assertTrue(sample.text().startsWith("eWidget 1.0, Android 17, Pixel\nМісто: Київ\n"))
        assertTrue("Точний час дозволено: ні" in sample.text())
    }
}
