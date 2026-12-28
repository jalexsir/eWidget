package io.github.jalexsir.ewidget.app.data

import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.sync.Mutex
import kotlinx.coroutines.sync.withLock
import kotlinx.coroutines.withContext
import kotlinx.serialization.KSerializer
import kotlinx.serialization.SerializationException
import kotlinx.serialization.json.Json
import java.io.File
import java.io.FileOutputStream
import java.io.IOException
import java.nio.file.Files
import java.nio.file.StandardCopyOption

/**
 * JSON-файли у внутрішньому сховищі. Запис атомарний, пошкоджений файл дорівнює відсутньому.
 * Усі зміни йдуть однією чергою: їх роблять застосунок, віджети й фонові завдання.
 */
class JsonStore(private val folder: File) {
    private val json = Json { ignoreUnknownKeys = true; encodeDefaults = true }
    private val mutex = Mutex()

    suspend fun <T> read(name: String, serializer: KSerializer<T>): T? = withContext(Dispatchers.IO) { load(name, serializer) }

    /** Застосовує зміну до щойно прочитаного значення. Повертає false, якщо записати не вдалося. */
    suspend fun <T : Any> update(name: String, serializer: KSerializer<T>, change: (T?) -> T?): Boolean =
        withContext(Dispatchers.IO) {
            mutex.withLock {
                val value = change(load(name, serializer))
                try {
                    if (value == null) File(folder, name).delete() else save(name, json.encodeToString(serializer, value))
                    true
                } catch (_: IOException) {
                    false
                }
            }
        }

    private fun <T> load(name: String, serializer: KSerializer<T>): T? = try {
        json.decodeFromString(serializer, File(folder, name).readText())
    } catch (_: IOException) {
        null
    } catch (_: SerializationException) {
        null
    } catch (_: IllegalArgumentException) {
        null
    }

    private fun save(name: String, text: String) {
        folder.mkdirs()
        val temporary = File(folder, "$name.new")
        FileOutputStream(temporary).use {
            it.write(text.toByteArray())
            it.fd.sync()
        }
        Files.move(temporary.toPath(), File(folder, name).toPath(), StandardCopyOption.REPLACE_EXISTING, StandardCopyOption.ATOMIC_MOVE)
    }
}
