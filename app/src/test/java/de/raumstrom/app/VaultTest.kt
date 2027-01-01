package de.raumstrom.app

import org.json.JSONArray
import org.junit.Assert.*
import org.junit.Before
import org.junit.Test
import java.io.File
import java.nio.file.Files
import javax.crypto.AEADBadTagException

/** Der Schlüsselspeicher des Handys wird hier nachgestellt, samt Ausfällen. */
private class FakeKeys : Vault.Keys {
    val mask = HashMap<Int, Byte>(); var fail = 0; var dead = false
    private fun gate() { if (dead) error("kaputt"); if (fail > 0) { fail--; error("beschäftigt") } }
    override fun wrap(no: Int, key: ByteArray): ByteArray { gate(); mask[no] = (no * 31 + 7).toByte(); return flip(no, key) }
    override fun unwrap(no: Int, data: ByteArray): ByteArray { gate(); return flip(no, data) }
    private fun flip(no: Int, b: ByteArray): ByteArray { val m = mask[no] ?: throw Vault.Locked(); return ByteArray(b.size) { (b[it].toInt() xor m.toInt()).toByte() } }
}

class VaultTest {
    private lateinit var root: File
    private val keys = FakeKeys()
    private val projects get() = File(root, "projects")
    private val kdir get() = File(root, "keys").apply { mkdirs() }
    private fun vault() = Vault(kdir, keys)
    private fun list(s: ProjectStore) = JSONArray(s.loadAll()).let { a -> (0 until a.length()).map { a.getString(it) }.sorted() }
    @Before fun setup() { root = Files.createTempDirectory("vault").toFile() }

    @Test fun `gespeicherte Projekte sind verschluesselt und nach dem Neustart lesbar`() {
        assertTrue(ProjectStore(projects, vault()).save("abc", """{"name":"Küche Lindenstraße"}"""))
        val raw = File(projects, "abc.json").readBytes()
        assertFalse(String(raw, Charsets.ISO_8859_1).contains("Linden")); assertFalse(File(kdir, "schluessel-1").readBytes().isEmpty())
        assertEquals(listOf("""{"name":"Küche Lindenstraße"}"""), list(ProjectStore(projects, vault())))
    }

    @Test fun `Projekte aus aelteren Versionen werden uebernommen und dabei verschluesselt`() {
        projects.mkdirs(); File(projects, "alt.json").writeText("""{"name":"Bestand"}"""); File(projects, "alt.tmp").writeText("""{"name":"Rest"}""")
        val s = ProjectStore(projects, vault())
        assertEquals(listOf("""{"name":"Bestand"}"""), list(s))
        assertTrue(String(File(projects, "alt.json").readBytes(), Charsets.ISO_8859_1).startsWith("RMD1"))
        assertEquals(listOf("alt.json"), projects.list()!!.toList())
        assertEquals(listOf("""{"name":"Bestand"}"""), list(ProjectStore(projects, vault()))); assertEquals(0, s.unreadable)
    }

    @Test fun `veraenderte oder vertauschte Dateien werden abgelehnt`() {
        val v = vault(); val a = v.seal("a", "eins")
        assertEquals("eins", v.open("a", a))
        assertThrows(AEADBadTagException::class.java) { v.open("b", a) }
        for (i in 5 until a.size) assertThrows(AEADBadTagException::class.java) { v.open("a", a.clone().also { it[i] = (it[i] + 1).toByte() }) }
        assertFalse(a.contentEquals(v.seal("a", "eins")))
    }

    @Test fun `ein kurz beschaeftigter Schluesselspeicher aendert nichts`() {
        ProjectStore(projects, vault()).save("a", "eins"); keys.fail = 3
        assertEquals(listOf("eins"), list(ProjectStore(projects, vault()))); assertEquals(1, kdir.list()!!.size)
    }

    @Test fun `ohne den alten Schluessel bleibt die Datei liegen und neue Projekte gehen weiter`() {
        ProjectStore(projects, vault()).save("a", "eins"); val old = File(projects, "a.json").readBytes(); val lost = keys.mask.remove(1)!!
        val s = ProjectStore(projects, vault())
        assertEquals(emptyList<String>(), list(s)); assertEquals(1, s.unreadable)
        assertTrue(s.save("b", "zwei")); assertEquals(listOf("zwei"), list(s)); assertArrayEquals(old, File(projects, "a.json").readBytes())
        assertTrue(s.save("a", "neu")); assertEquals(0, s.unreadable); assertArrayEquals(old, File(projects, "a.gesperrt").readBytes())
        keys.mask[1] = lost; assertEquals(listOf("neu", "zwei"), list(ProjectStore(projects, vault())))
    }

    @Test fun `faellt der Schluesselspeicher ganz aus, geht kein Projekt verloren`() {
        keys.dead = true; val v = vault(); assertFalse(v.works)
        val s = ProjectStore(projects, v); assertTrue(s.save("a", "eins")); assertEquals(listOf("eins"), list(s))
        keys.dead = false; assertEquals(listOf("eins"), list(ProjectStore(projects, vault())))
        assertTrue(String(File(projects, "a.json").readBytes(), Charsets.ISO_8859_1).startsWith("RMD1"))
    }

    @Test fun `Fotos liegen verschluesselt und lassen sich nicht vertauschen`() {
        val dir = File(root, "fotos"); val s = PhotoStore(dir, vault()); val a = byteArrayOf(-1, -40, -1, 1, 2, 3, 4, 5, 6, 7, 8, 9); val b = a.copyOf().also { it[5] = 99 }
        assertTrue(s.save("a", a)); assertTrue(s.save("b", b)); assertFalse(s.save("c", "kein Bild".toByteArray())); assertFalse(s.save("../x", a))
        assertTrue(String(File(dir, "a.foto").readBytes(), Charsets.ISO_8859_1).startsWith("RMD1"))
        val n = PhotoStore(dir, vault()); assertArrayEquals(a, n.open("a")); assertArrayEquals(b, n.open("b")); assertNull(n.open("fehlt")); assertEquals(2, org.json.JSONObject(n.list()).length())
        File(dir, "a.foto").copyTo(File(dir, "b.foto"), overwrite = true); assertNull(n.open("b"))
        n.remove("a"); assertNull(n.open("a"))
    }
}
