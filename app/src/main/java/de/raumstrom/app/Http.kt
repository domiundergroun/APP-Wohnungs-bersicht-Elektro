package de.raumstrom.app

import java.io.ByteArrayOutputStream
import java.io.IOException
import java.io.InputStream
import java.io.OutputStream
import java.net.URL
import java.security.MessageDigest
import java.security.cert.CertificateException
import java.security.cert.X509Certificate
import java.util.concurrent.ConcurrentHashMap
import javax.net.ssl.HostnameVerifier
import javax.net.ssl.HttpsURLConnection
import javax.net.ssl.SSLContext
import javax.net.ssl.SSLException
import javax.net.ssl.SSLSocketFactory
import javax.net.ssl.X509TrustManager

/**
 * Verbindung zum eigenen Server. Der hat meist nur eine IP-Adresse und deshalb ein selbst erzeugtes Zertifikat.
 * Geprüft wird darum sein öffentlicher Schlüssel: Die App merkt sich beim ersten Verbinden dessen SHA-256 („pin“) und nimmt
 * danach nur noch genau diesen an. Ohne pin gilt die normale Prüfung von Android.
 */
class Http {
    class Answer(val status: Int, val body: String, val pin: String = "", val trusted: Boolean = false)
    /** Der Server hat einen anderen Schlüssel als den gemerkten. */
    class WrongPin : IOException("pin")

    private val running = ConcurrentHashMap<String, HttpsURLConnection>()
    private val stopped = ConcurrentHashMap.newKeySet<String>()
    private val factories = ConcurrentHashMap<String, SSLSocketFactory>() // je pin eine eigene, sonst würden offene Verbindungen vermischt

    /**
     * body: Inhalt, send: Inhalt aus einer Datei, sink: Ziel für große Antworten (sonst kommt die Antwort als Text zurück, höchstens MAX).
     * Umleitungen werden nie befolgt, damit die Anmeldung nicht an eine andere Adresse geht.
     */
    fun call(id: String, method: String, url: String, headers: Map<String, String>, pin: String, ms: Int, body: ByteArray? = null, send: InputStream? = null, sink: (() -> OutputStream)? = null): Answer {
        val c = open(url); c.requestMethod = method; c.readTimeout = ms; c.connectTimeout = minOf(ms, CONNECT)
        if (pin.isNotEmpty()) { require(PIN.matches(pin)); c.sslSocketFactory = factories.getOrPut(pin) { factory(Pinned(pin)) }; c.hostnameVerifier = ANY }
        for ((k, v) in headers) c.setRequestProperty(k, v)
        running[id] = c
        try {
            if (stopped.remove(id)) throw IOException("abgebrochen")
            if (body != null) { c.doOutput = true; c.outputStream.use { it.write(body) } } // im Speicher, so kann Android nach einer abgerissenen Verbindung selbst neu ansetzen
            if (send != null) { c.doOutput = true; c.setChunkedStreamingMode(0); c.outputStream.use { send.copyTo(it, 65536) } }
            val st = c.responseCode
            if (sink != null && st == 200) { c.inputStream.use { i -> sink().use { o -> val n = i.copyTo(o, 65536); if (c.contentEncoding == null && c.contentLengthLong > 0 && n != c.contentLengthLong) throw IOException("unvollständig") } }; return Answer(st, "") }
            return Answer(st, text(if (st < 400) c.inputStream else c.errorStream))
        } catch (e: SSLException) { throw if (generateSequence<Throwable>(e) { it.cause }.any { it is Mismatch }) WrongPin() else e }
        finally { running.remove(id); stopped.remove(id) }
    }

    /**
     * Erster Kontakt mit einem unbekannten Server: Welchen Schlüssel hat er, und vertraut Android ihm ohnehin?
     * Hier wird noch nichts geprüft, deshalb geht das nur für die öffentliche Auskunft und ohne Anmeldung.
     */
    fun probe(id: String, url: String): Answer {
        require(URL(url).path == "/api/info")
        var seen: X509Certificate? = null
        for (known in listOf(true, false)) {
            val c = open(url); c.readTimeout = CONNECT; c.connectTimeout = 8000; c.setRequestProperty("Connection", "close")
            if (!known) { c.sslSocketFactory = factory(object : Trust() { override fun checkServerTrusted(chain: Array<X509Certificate>, type: String) { seen = chain[0] } }); c.hostnameVerifier = ANY }
            running[id] = c
            try {
                val st = c.responseCode
                if (known) seen = c.serverCertificates[0] as X509Certificate
                return Answer(st, text(if (st < 400) c.inputStream else c.errorStream), pinOf(seen!!), known)
            } catch (e: SSLException) { if (!known) throw e } finally { running.remove(id); if (!known) c.disconnect() }
        }
        throw IOException()
    }

    /** Darf auch kommen, bevor die Anfrage losgelaufen ist. */
    fun abort(id: String) { val c = running[id]; if (c != null) c.disconnect() else stopped.add(id) }
    /** Vor dem Einreihen einer Anfrage: Ein Abbruch einer längst fertigen Anfrage soll nicht liegen bleiben. */
    fun known(id: String) { stopped.remove(id) }

    private fun open(url: String): HttpsURLConnection { require(url.startsWith("https://")); return (URL(url).openConnection() as HttpsURLConnection).apply { instanceFollowRedirects = false; useCaches = false } }
    private fun text(s: InputStream?): String = s?.use { i ->
        val out = ByteArrayOutputStream(); val buf = ByteArray(65536)
        while (true) { val n = i.read(buf); if (n < 0) break; out.write(buf, 0, n); if (out.size() > MAX) throw IOException("zu groß") }
        out.toString("UTF-8")
    } ?: ""

    private class Mismatch : CertificateException("Anderer Schlüssel")
    @Suppress("CustomX509TrustManager") private abstract class Trust : X509TrustManager {
        override fun checkClientTrusted(chain: Array<X509Certificate>, type: String) = throw CertificateException()
        override fun getAcceptedIssuers(): Array<X509Certificate> = emptyArray()
    }
    /** Name und Ablaufdatum spielen keine Rolle: Wer den gemerkten Schlüssel besitzt, ist der Server. */
    private class Pinned(private val pin: String) : Trust() { override fun checkServerTrusted(chain: Array<X509Certificate>, type: String) { if (pinOf(chain[0]) != pin) throw Mismatch() } }

    companion object {
        private const val CONNECT = 12_000
        private const val MAX = 60_000_000
        private val PIN = Regex("[0-9a-f]{64}")
        private val ANY = HostnameVerifier { _, _ -> true }
        private fun factory(t: X509TrustManager) = SSLContext.getInstance("TLS").apply { init(null, arrayOf(t), null) }.socketFactory
        fun pinOf(c: X509Certificate) = MessageDigest.getInstance("SHA-256").digest(c.publicKey.encoded).joinToString("") { "%02x".format(it) }
    }
}
