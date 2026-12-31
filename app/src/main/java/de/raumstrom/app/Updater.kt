package de.raumstrom.app

import android.app.Activity
import android.content.Intent
import android.content.pm.PackageInfo
import android.content.pm.PackageManager
import android.net.Uri
import android.os.Build
import android.provider.Settings
import androidx.core.content.FileProvider
import org.json.JSONObject
import java.io.File
import java.io.IOException
import java.net.HttpURLConnection
import java.net.URL
import java.security.MessageDigest

/**
 * Lädt eine neue Version von GitHub, prüft sie und übergibt sie dem Android-Installer. Installiert wird erst nach Zustimmung.
 * Angenommen wird nur eine APK mit passender Prüfsumme, derselben App-Kennung, derselben Signatur und höherer Versionsnummer.
 */
class Updater(private val act: Activity, private val tell: (JSONObject) -> Unit) {
    @Volatile private var busy = false
    private val file get() = File(File(act.cacheDir, "update").apply { mkdirs() }, "Raumader.apk")

    fun start(url: String, sha256: String) {
        if (!SOURCE.matches(url) || !SUM.matches(sha256)) return error("Diese Quelle ist nicht erlaubt.")
        if (busy) return; busy = true
        Thread {
            try { if (!file.exists() || sum() != sha256) load(url, sha256); check(); act.runOnUiThread { install() } }
            catch (e: Refused) { file.delete(); error(e.message!!) }
            catch (_: IOException) { file.delete(); error("Der Download ist abgebrochen. Bitte die Internetverbindung prüfen und noch einmal versuchen.") }
            finally { busy = false }
        }.start()
    }

    private fun load(url: String, sha256: String) {
        val c = URL(url).openConnection() as HttpURLConnection; c.connectTimeout = 15_000; c.readTimeout = 30_000
        try {
            if (c.responseCode != 200) throw Refused("Der Download ist nicht möglich (Fehler ${c.responseCode}).")
            val total = c.contentLengthLong; val md = MessageDigest.getInstance("SHA-256"); var sum = 0L; var shown = -1
            c.inputStream.use { i -> file.outputStream().use { o ->
                val buf = ByteArray(65536)
                while (true) { val n = i.read(buf); if (n < 0) break; o.write(buf, 0, n); md.update(buf, 0, n); sum += n; if (sum > MAX) throw Refused("Die Datei ist unerwartet groß.")
                    if (total > 0) { val p = (sum * 100 / total).toInt(); if (p != shown) { shown = p; tell(JSONObject().put("percent", p)) } } }
            } }
            if (total > 0 && sum != total) throw IOException("unvollständig")
            if (hex(md) != sha256) throw Refused("Die Datei ist beschädigt angekommen. Bitte noch einmal versuchen.")
        } finally { c.disconnect() }
    }

    private fun sum() = MessageDigest.getInstance("SHA-256").let { md -> file.inputStream().use { i -> val b = ByteArray(65536); while (true) { val n = i.read(b); if (n < 0) break; md.update(b, 0, n) } }; hex(md) }
    private fun hex(md: MessageDigest) = md.digest().joinToString("") { "%02x".format(it) }

    private fun check() {
        val pm = act.packageManager
        // Android 9 liest die Signatur einer Datei nur, wenn auch die alte Angabe mit angefordert wird
        @Suppress("DEPRECATION") val flags = PackageManager.GET_SIGNATURES or if (Build.VERSION.SDK_INT >= 28) PackageManager.GET_SIGNING_CERTIFICATES else 0
        val new = pm.getPackageArchiveInfo(file.path, flags) ?: throw Refused("Die Datei ist keine gültige App.")
        val own = pm.getPackageInfo(act.packageName, flags)
        if (new.packageName != own.packageName) throw Refused("Die Datei gehört zu einer anderen App.")
        val a = signers(new); if (a.isEmpty() || a != signers(own)) throw Refused("Die Datei hat eine fremde Signatur und wird nicht installiert.")
        if (code(new) <= code(own)) throw Refused("Diese Version ist schon installiert.")
    }
    @Suppress("DEPRECATION") private fun signers(p: PackageInfo) = ((if (Build.VERSION.SDK_INT >= 28) p.signingInfo?.apkContentsSigners else null) ?: p.signatures).orEmpty().map { it.toCharsString() }.toSet()
    @Suppress("DEPRECATION") private fun code(p: PackageInfo) = if (Build.VERSION.SDK_INT >= 28) p.longVersionCode else p.versionCode.toLong()

    /** Räumt eine schon installierte oder unbrauchbare Datei weg. */
    fun clean() { Thread { if (!busy && file.exists()) try { check() } catch (_: Exception) { file.delete() } }.start() }

    /** Wird nach der Freigabe in den Einstellungen noch einmal aufgerufen. */
    fun install(asked: Boolean = false) {
        if (!file.exists()) return
        if (!act.packageManager.canRequestPackageInstalls()) {
            if (asked) return error("Ohne die Erlaubnis „Dieser Quelle vertrauen“ kann Android das Update nicht installieren.")
            tell(JSONObject().put("state", "Bitte einmal erlauben, dass Raumader Updates installieren darf.").put("done", true))
            return act.startActivityForResult(Intent(Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES, Uri.fromParts("package", act.packageName, null)), ALLOW)
        }
        tell(JSONObject().put("state", "Geladen und geprüft. Bitte die Installation bestätigen.").put("done", true))
        val uri = FileProvider.getUriForFile(act, "${act.packageName}.files", file)
        act.startActivity(Intent(Intent.ACTION_VIEW).setDataAndType(uri, "application/vnd.android.package-archive").addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION))
    }

    private fun error(s: String) = tell(JSONObject().put("error", s))
    private class Refused(m: String) : Exception(m)
    companion object { const val ALLOW = 4; private const val MAX = 300_000_000L; val SOURCE = Regex("https://github\\.com/domiundergroun/[\\w.-]+/raw/download/Raumader-[\\d.]+\\.apk"); private val SUM = Regex("[0-9a-f]{64}") }
}
