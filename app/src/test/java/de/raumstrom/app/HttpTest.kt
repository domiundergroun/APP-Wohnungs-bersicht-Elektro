package de.raumstrom.app

import org.junit.After
import org.junit.Assert.*
import org.junit.Before
import org.junit.Test
import java.io.ByteArrayOutputStream
import java.io.IOException
import java.net.InetAddress
import java.net.Socket
import java.nio.file.Files
import java.security.KeyStore
import java.security.cert.X509Certificate
import java.util.concurrent.atomic.AtomicInteger
import javax.net.ssl.HttpsURLConnection
import javax.net.ssl.KeyManagerFactory
import javax.net.ssl.SSLContext
import javax.net.ssl.SSLException
import javax.net.ssl.SSLServerSocket
import javax.net.ssl.TrustManagerFactory
import kotlin.concurrent.thread

/** Zwei echte HTTPS-Server mit selbst erzeugten Zertifikaten: der eigene und einer, der sich dazwischensetzt. */
class HttpTest {
    private class Box {
        val dir = Files.createTempDirectory("tls").toFile(); val hits = AtomicInteger(); var auth: String? = null; var got = ""; lateinit var pin: String; lateinit var ks: KeyStore; lateinit var server: SSLServerSocket
        fun up(at: Int = 0): Box {
            val f = java.io.File(dir, "k.p12"); val pw = "geheim".toCharArray()
            ProcessBuilder(System.getProperty("java.home") + "/bin/keytool", "-genkeypair", "-alias", "a", "-keyalg", "EC", "-groupname", "secp256r1", "-dname", "CN=Raumader", "-ext", "SAN=ip:127.0.0.1", "-validity", "2", "-storetype", "PKCS12", "-keystore", f.path, "-storepass", "geheim").inheritIO().start().waitFor()
            ks = KeyStore.getInstance("PKCS12").apply { f.inputStream().use { load(it, pw) } }; pin = Http.pinOf(ks.getCertificate("a") as X509Certificate)
            val ctx = SSLContext.getInstance("TLS").apply { init(KeyManagerFactory.getInstance(KeyManagerFactory.getDefaultAlgorithm()).apply { init(ks, pw) }.keyManagers, null, null) }
            server = ctx.serverSocketFactory.createServerSocket(at, 50, InetAddress.getByName("127.0.0.1")) as SSLServerSocket
            thread(isDaemon = true) { while (true) { val c = try { server.accept() } catch (_: IOException) { break }; thread(isDaemon = true) { runCatching { c.use { serve(it) } } } } }
            return this
        }
        val url get() = "https://127.0.0.1:${server.localPort}"
        /** Eine Anfrage je Verbindung: Kopf lesen, Inhalt in Stücken oder mit Länge, feste Antwort. */
        private fun serve(s: Socket) {
            val i = s.getInputStream().buffered(); fun line(): String { val b = ByteArrayOutputStream(); while (true) { val c = i.read(); if (c < 0) throw IOException(); if (c == 10) return b.toString("UTF-8").trimEnd(); b.write(c) } }
            val path = line().split(" ")[1]; val h = HashMap<String, String>(); while (true) { val l = line(); if (l.isEmpty()) break; h[l.substringBefore(":").lowercase()] = l.substringAfter(":").trim() }
            hits.incrementAndGet(); auth = h["authorization"]
            if (h["transfer-encoding"] == "chunked") { val b = ByteArrayOutputStream(); while (true) { val n = line().toInt(16); b.write(i.readNBytes(n)); line(); if (n == 0) break }; got = b.toString("UTF-8") } else h["content-length"]?.let { got = String(i.readNBytes(it.toInt()), Charsets.UTF_8) }
            val (st, body) = when (path) { "/api/wait" -> { Thread.sleep(5000); 200 to "" }; "/api/um" -> 302 to ""; "/api/nein" -> 403 to """{"error":"x"}"""; else -> 200 to """{"name":"Räumader"}""" }
            val b = body.toByteArray(); s.getOutputStream().apply { write("HTTP/1.1 $st X\r\nContent-Length: ${b.size}\r\nConnection: close\r\n${if (st == 302) "Location: /api/info\r\n" else ""}\r\n".toByteArray() + b); flush() }
        }
    }
    private lateinit var a: Box; private val http = Http()
    @Before fun up() { a = Box().up() }
    @After fun down() { a.server.close() }

    @Test fun `erster Kontakt nennt den Schluessel, danach gilt nur noch dieser`() {
        val p = http.probe("1", a.url + "/api/info?n=00"); assertEquals(a.pin, p.pin); assertFalse(p.trusted); assertEquals("""{"name":"Räumader"}""", p.body)
        val r = http.call("2", "POST", a.url + "/api/x", mapOf("Authorization" to "Bearer T"), p.pin, 5000, "Grüße".toByteArray()); assertEquals(200, r.status); assertEquals("Grüße", a.got); assertEquals("Bearer T", a.auth)
        val big = "Straße".repeat(50_000); http.call("3", "POST", a.url + "/api/x", emptyMap(), p.pin, 5000, send = big.byteInputStream()); assertEquals(big, a.got)
    }
    @Test fun `fremder Schluessel unter derselben Adresse bekommt keine Anmeldung zu sehen`() {
        val port = a.server.localPort; http.call("1", "GET", a.url + "/api/x", emptyMap(), a.pin, 5000); val old = a.pin; a.server.close()
        a = Box().up(port); assertNotEquals(old, a.pin)
        assertThrows(Http.WrongPin::class.java) { http.call("2", "GET", a.url + "/api/x", mapOf("Authorization" to "Bearer T"), old, 5000) }
        assertEquals(0, a.hits.get())
    }
    @Test fun `ohne gemerkten Schluessel wird ein selbst erzeugtes Zertifikat abgelehnt`() {
        assertThrows(SSLException::class.java) { http.call("1", "GET", a.url + "/api/x", emptyMap(), "", 5000) }; assertEquals(0, a.hits.get())
    }
    @Test fun `ungepruefter Kontakt geht nur zur oeffentlichen Auskunft und nur verschluesselt`() {
        assertThrows(IllegalArgumentException::class.java) { http.probe("1", a.url + "/api/projects") }
        assertThrows(IllegalArgumentException::class.java) { http.probe("1", "http://127.0.0.1/api/info") }
        assertThrows(IllegalArgumentException::class.java) { http.call("1", "GET", a.url + "/api/x", emptyMap(), "ab", 5000) }
        assertEquals(0, a.hits.get())
    }
    @Test fun `Fehlerantworten kommen als Text an, Umleitungen werden nicht befolgt, Dateien gehen direkt ans Ziel`() {
        val e = http.call("1", "GET", a.url + "/api/nein", emptyMap(), a.pin, 5000); assertEquals(403, e.status); assertEquals("""{"error":"x"}""", e.body)
        assertEquals(302, http.call("2", "GET", a.url + "/api/um", emptyMap(), a.pin, 5000).status); assertEquals(2, a.hits.get())
        val o = ByteArrayOutputStream(); assertEquals("", http.call("3", "GET", a.url + "/api/datei", emptyMap(), a.pin, 5000, sink = { o }).body); assertEquals("""{"name":"Räumader"}""", o.toString("UTF-8"))
        var asked = false; assertEquals(403, http.call("4", "GET", a.url + "/api/nein", emptyMap(), a.pin, 5000, sink = { asked = true; o }).status); assertFalse(asked)
    }
    @Test fun `Warten laesst sich abbrechen, auch wenn der Abbruch zuerst kommt`() {
        val t0 = System.nanoTime(); thread { Thread.sleep(400); http.abort("w") }
        assertThrows(IOException::class.java) { http.call("w", "GET", a.url + "/api/wait", emptyMap(), a.pin, 20000) }; assertTrue((System.nanoTime() - t0) / 1e9 < 3)
        http.abort("v"); assertThrows(IOException::class.java) { http.call("v", "GET", a.url + "/api/x", emptyMap(), a.pin, 5000) }
        assertEquals(200, http.call("v", "GET", a.url + "/api/x", emptyMap(), a.pin, 5000).status)
    }
    @Test fun `allgemein anerkanntes Zertifikat gilt ohne gemerkten Schluessel`() {
        val before = HttpsURLConnection.getDefaultSSLSocketFactory(); val store = KeyStore.getInstance("PKCS12").apply { load(null); setCertificateEntry("a", a.ks.getCertificate("a")) }
        HttpsURLConnection.setDefaultSSLSocketFactory(SSLContext.getInstance("TLS").apply { init(null, TrustManagerFactory.getInstance(TrustManagerFactory.getDefaultAlgorithm()).apply { init(store) }.trustManagers, null) }.socketFactory)
        try { val p = http.probe("1", a.url + "/api/info?n=00"); assertTrue(p.trusted); assertEquals(a.pin, p.pin); assertEquals(200, http.call("2", "GET", a.url + "/api/x", emptyMap(), "", 5000).status) } finally { HttpsURLConnection.setDefaultSSLSocketFactory(before) }
    }
}
