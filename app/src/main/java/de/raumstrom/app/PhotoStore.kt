package de.raumstrom.app

import org.json.JSONObject
import java.io.File

/** Fotos der Wände: je Foto eine verschlüsselte JPEG-Datei, getrennt von den Projekten. Ein Foto ändert sich nie, es kommt nur dazu oder geht. */
class PhotoStore(private val dir: File, private val vault: Vault) {
    init { dir.mkdirs(); dir.listFiles { f -> f.name.endsWith(".tmp") }?.forEach { it.delete() } }
    private fun file(id: String): File? = if (ID.matches(id)) File(dir, "$id.foto") else null

    /** Kennung und ungefähre Größe aller Fotos. */
    fun list(): String = JSONObject().also { o -> dir.listFiles { f -> f.name.endsWith(".foto") }?.forEach { o.put(it.name.removeSuffix(".foto"), it.length()) } }.toString()
    @Synchronized fun save(id: String, jpeg: ByteArray): Boolean = runCatching { require(isJpeg(jpeg)); writeSafe(file(id)!!, vault.seal("foto-$id", jpeg)) }.getOrDefault(false)
    /** null: nicht da oder nicht zu entschlüsseln. */
    fun open(id: String): ByteArray? = runCatching { vault.openBytes("foto-$id", file(id)!!.readBytes()) }.getOrNull()
    @Synchronized fun remove(id: String) { file(id)?.delete() }

    companion object {
        const val MAX = 8_000_000
        private val ID = Regex("[A-Za-z0-9_-]{1,40}")
        fun isJpeg(b: ByteArray) = b.size in 4..MAX && b[0] == 0xFF.toByte() && b[1] == 0xD8.toByte() && b[2] == 0xFF.toByte()
    }
}
