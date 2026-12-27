package io.github.jalexsir.ewidget.app.update

import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Assert.assertThrows
import org.junit.Test
import java.io.IOException

class UpdateCheckerTest {
    private fun item(tag: String, draft: Boolean = false) = """{"tag_name":"$tag","html_url":"https://x/$tag","draft":$draft,"id":1}"""

    @Test
    fun takesTheNewestAndroidRelease() {
        val body = "[${item("v1.09")},${item("android-v1.9")},${item("android-v1.10")},${item("android-v3.0", draft = true)},${item("android-v2")}]"
        assertEquals(Release("1.10", 1010, "https://x/android-v1.10"), UpdateChecker.parse(body))
        assertNull(UpdateChecker.parse("[]"))
        assertThrows(IOException::class.java) { UpdateChecker.parse("{}") }
    }
}
