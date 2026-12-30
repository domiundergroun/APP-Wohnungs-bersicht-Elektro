package de.raumstrom.app

import org.json.JSONArray
import java.io.File

/** Ein Projekt = eine verschlüsselte Datei im privaten App-Speicher. */
class ProjectStore(private val dir: File, private val vault: Vault) {
    init { dir.mkdirs(); dir.listFiles { f -> f.name.endsWith(".tmp") }?.forEach { it.delete() } }

    /** Dateien, die sich nicht entschlüsseln ließen. Sie bleiben liegen. */
    private val locked = HashSet<String>()
    val unreadable @Synchronized get() = locked.size
    private fun file(id: String): File? = if (ID.matches(id)) File(dir, "$id.json") else null

    /** Liest alle Projekte und verschlüsselt dabei die, die noch aus einer älteren Version stammen. */
    @Synchronized fun loadAll(): String {
        locked.clear()
        return JSONArray(dir.listFiles { f -> f.name.endsWith(".json") }.orEmpty().mapNotNull { f ->
            val id = f.name.removeSuffix(".json")
            try { val data = f.readBytes(); vault.open(id, data).also { if (vault.works && !vault.sealed(data)) upgrade(f, id, it) } } catch (_: Exception) { locked += id; null }
        }).toString()
    }
    /** Die lesbare Datei wird erst ersetzt, wenn sich die verschlüsselte fehlerfrei öffnen lässt. */
    private fun upgrade(f: File, id: String, text: String) { runCatching { val s = vault.seal(id, text); if (vault.open(id, s) == text) writeSafe(f, s) } }

    @Synchronized fun save(id: String, json: String): Boolean = runCatching {
        val target = file(id) ?: return false
        if (id in locked && target.renameTo(File(dir, "$id.gesperrt"))) locked -= id
        writeSafe(target, vault.seal(id, json))
    }.getOrDefault(false)

    @Synchronized fun remove(id: String) { file(id)?.delete() }

    private companion object { val ID = Regex("[A-Za-z0-9_-]{1,40}") }
}
