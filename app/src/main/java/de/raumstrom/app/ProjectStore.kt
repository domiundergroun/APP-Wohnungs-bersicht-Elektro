package de.raumstrom.app

import org.json.JSONArray
import java.io.File
import java.io.FileOutputStream

/** Ein Projekt = eine JSON-Datei im privaten App-Speicher. */
class ProjectStore(private val dir: File) {
    init { dir.mkdirs() }

    private fun file(id: String): File? = if (ID.matches(id)) File(dir, "$id.json") else null

    fun loadAll(): String = JSONArray(dir.listFiles { f -> f.name.endsWith(".json") }.orEmpty().mapNotNull { f -> runCatching { f.readText() }.getOrNull() }).toString()

    /** Erst vollständig schreiben, dann umbenennen: ein Absturz zerstört nie den alten Stand. */
    @Synchronized fun save(id: String, json: String): Boolean = runCatching {
        val target = file(id) ?: return false
        val tmp = File(dir, "$id.tmp")
        FileOutputStream(tmp).use { it.write(json.toByteArray()); it.fd.sync() }
        tmp.renameTo(target)
    }.getOrDefault(false)

    @Synchronized fun remove(id: String) { file(id)?.delete() }

    private companion object { val ID = Regex("[A-Za-z0-9_-]{1,40}") }
}
