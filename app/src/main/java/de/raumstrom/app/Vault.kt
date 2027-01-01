package de.raumstrom.app

import android.security.keystore.KeyGenParameterSpec
import android.security.keystore.KeyProperties
import java.io.File
import java.io.FileOutputStream
import java.security.GeneralSecurityException
import java.security.KeyStore
import java.security.SecureRandom
import javax.crypto.Cipher
import javax.crypto.KeyGenerator
import javax.crypto.SecretKey
import javax.crypto.spec.GCMParameterSpec
import javax.crypto.spec.SecretKeySpec

/** Erst vollständig schreiben, dann umbenennen: ein Absturz zerstört nie den alten Stand. */
fun writeSafe(target: File, data: ByteArray): Boolean {
    val tmp = File(target.path + ".tmp")
    FileOutputStream(tmp).use { it.write(data); it.fd.sync() }
    return tmp.renameTo(target)
}

/**
 * Verschlüsselt alles, was die App auf dem Gerät ablegt (AES-256-GCM).
 * Der Datenschlüssel ist zufällig und liegt nur verpackt in [dir]. Auspacken kann ihn allein der Schlüsselspeicher dieses Handys, siehe [DeviceKeys].
 * Jede Datei nennt die Nummer ihres Schlüssels. Fällt ein Schlüssel aus, kommt ein neuer dazu, und der alte wird nie überschrieben.
 */
class Vault(private val dir: File, private val device: Keys) {
    /** Verpackt und entpackt den Datenschlüssel mit einem Schlüssel, der das Gerät nicht verlassen kann. */
    interface Keys { fun wrap(no: Int, key: ByteArray): ByteArray; fun unwrap(no: Int, data: ByteArray): ByteArray }
    class Locked : GeneralSecurityException("Der Schlüssel zu dieser Datei fehlt.")

    private val keys = HashMap<Int, SecretKey?>() // null: ließ sich nicht auspacken, bis zum nächsten Start nicht noch einmal versuchen
    private val random = SecureRandom()
    private fun file(no: Int) = File(dir, "schluessel-$no")

    @Synchronized private fun key(no: Int): SecretKey? {
        val f = file(no); if (no !in keys && f.exists()) keys[no] = attempt { SecretKeySpec(device.unwrap(no, f.readBytes()), "AES") }
        return keys[no]
    }

    /** Neuester brauchbarer Schlüssel, beim ersten Start ein neuer. null: Der Schlüsselspeicher des Geräts arbeitet nicht. */
    private val current: Pair<Int, SecretKey>? by lazy {
        val all = dir.list().orEmpty().mapNotNull { NAME.matchEntire(it)?.groupValues?.get(1)?.toInt() }.sortedDescending()
        all.firstNotNullOfOrNull { no -> key(no)?.let { no to it } } ?: ((all.firstOrNull() ?: 0) + 1).takeIf { it < 256 }?.let { no ->
            val raw = ByteArray(32).also(random::nextBytes)
            attempt { val w = device.wrap(no, raw); check(device.unwrap(no, w).contentEquals(raw)); check(writeSafe(file(no), w)) }?.let { key(no) }?.let { no to it }
        }
    }
    val works get() = current != null

    /** [name] wird mit geprüft: Eine Datei lässt sich nicht unbemerkt gegen eine andere tauschen. */
    fun seal(name: String, text: String) = seal(name, text.toByteArray())
    fun seal(name: String, plain: ByteArray): ByteArray {
        val (no, k) = current ?: return plain
        val head = MAGIC + no.toByte() + ByteArray(12).also(random::nextBytes)
        return head + cipher(Cipher.ENCRYPT_MODE, k, head, name).doFinal(plain)
    }

    /** Liest auch unverschlüsselte Dateien aus Versionen vor 2.1. */
    fun open(name: String, data: ByteArray) = String(openBytes(name, data))
    fun openBytes(name: String, data: ByteArray): ByteArray {
        if (!sealed(data)) return data
        val k = key(data[4].toInt() and 255) ?: throw Locked()
        return cipher(Cipher.DECRYPT_MODE, k, data.copyOf(HEAD), name).doFinal(data, HEAD, data.size - HEAD)
    }
    fun sealed(data: ByteArray) = data.size > HEAD && data.copyOf(4).contentEquals(MAGIC)

    private fun cipher(mode: Int, k: SecretKey, head: ByteArray, name: String) = Cipher.getInstance("AES/GCM/NoPadding").apply { init(mode, k, GCMParameterSpec(128, head, 5, 12)); updateAAD(head); updateAAD(name.toByteArray()) }

    /** Der Schlüsselspeicher ist direkt nach dem Start manchmal kurz beschäftigt, deshalb mehrere Versuche. */
    private fun <T> attempt(run: () -> T): T? { for (i in 0..3) { try { return run() } catch (_: Exception) { if (i < 3) Thread.sleep(50L shl i) } }; return null }

    private companion object { val MAGIC = "RMD1".toByteArray(); const val HEAD = 17; val NAME = Regex("schluessel-(\\d{1,3})") }
}

/** Schlüssel im Android Keystore, auf fast allen Geräten in eigener Hardware. Er lässt sich nicht auslesen und wandert in keine Sicherung. */
class DeviceKeys : Vault.Keys {
    private val store by lazy { KeyStore.getInstance("AndroidKeyStore").apply { load(null) } }
    private fun alias(no: Int) = "raumader-$no"

    override fun wrap(no: Int, key: ByteArray): ByteArray {
        val spec = KeyGenParameterSpec.Builder(alias(no), KeyProperties.PURPOSE_ENCRYPT or KeyProperties.PURPOSE_DECRYPT)
            .setKeySize(256).setBlockModes(KeyProperties.BLOCK_MODE_GCM).setEncryptionPaddings(KeyProperties.ENCRYPTION_PADDING_NONE).build()
        val k = KeyGenerator.getInstance(KeyProperties.KEY_ALGORITHM_AES, "AndroidKeyStore").apply { init(spec) }.generateKey()
        val c = Cipher.getInstance("AES/GCM/NoPadding").apply { init(Cipher.ENCRYPT_MODE, k) }
        return c.iv + c.doFinal(key)
    }
    override fun unwrap(no: Int, data: ByteArray): ByteArray {
        val k = store.getKey(alias(no), null) ?: throw Vault.Locked()
        return Cipher.getInstance("AES/GCM/NoPadding").apply { init(Cipher.DECRYPT_MODE, k, GCMParameterSpec(128, data, 0, 12)) }.doFinal(data, 12, data.size - 12)
    }
}
