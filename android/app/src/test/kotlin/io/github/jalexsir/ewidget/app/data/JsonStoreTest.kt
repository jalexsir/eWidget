package io.github.jalexsir.ewidget.app.data

import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.launch
import kotlinx.coroutines.runBlocking
import kotlinx.serialization.builtins.serializer
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Rule
import org.junit.Test
import org.junit.rules.TemporaryFolder
import java.io.File

class JsonStoreTest {
    @get:Rule
    val folder = TemporaryFolder()

    @Test
    fun writesReadsAndDeletes() = runBlocking {
        val store = JsonStore(File(folder.root, "new"))
        assertNull(store.read("a.json", Settings.serializer()))
        assertTrue(store.update("a.json", Settings.serializer()) { Settings(quietFrom = 1) })
        assertEquals(1, store.read("a.json", Settings.serializer())!!.quietFrom)
        assertTrue(store.update("a.json", Settings.serializer()) { null })
        assertNull(store.read("a.json", Settings.serializer()))
        assertEquals(0, File(folder.root, "new").list()!!.size)
    }

    @Test
    fun brokenFileIsMissing() = runBlocking {
        val store = JsonStore(folder.root)
        for (text in listOf("", "{", "[]", """{"quietFrom":"x"}""")) {
            File(folder.root, "a.json").writeText(text)
            assertNull(store.read("a.json", Settings.serializer()))
        }
        assertTrue(store.update("a.json", Settings.serializer()) { it ?: Settings() })
        assertEquals(Settings(), store.read("a.json", Settings.serializer()))
    }

    @Test
    fun failedWriteIsReported() = runBlocking {
        val file = folder.newFile("not-a-folder")
        assertFalse(JsonStore(file).update("a.json", Settings.serializer()) { Settings() })
    }

    @Test
    fun parallelChangesAreNotLost() = runBlocking {
        val store = JsonStore(folder.root)
        val jobs = List(50) { launch(Dispatchers.Default) { store.update("n.json", Int.serializer()) { (it ?: 0) + 1 } } }
        jobs.forEach { it.join() }
        assertEquals(50, store.read("n.json", Int.serializer()))
    }
}
