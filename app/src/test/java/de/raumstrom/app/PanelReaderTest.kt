package de.raumstrom.app

import org.junit.Assert.*
import org.junit.Assume.assumeTrue
import org.junit.Test
import java.io.File
import java.util.zip.GZIPInputStream
import kotlin.math.cos
import kotlin.math.sin

class PanelReaderTest {
    private val dir = File("src/main/assets/modell")
    private fun reader() = PanelReader(File(dir, "ocr_det.onnx").readBytes(), File(dir, "ocr_rec.onnx").readBytes(), File(dir, "ocr_zeichen.txt").readText())

    @Test fun liestAufdruckeAnDerRichtigenStelle() {
        // Selbst gezeichnetes Bild, 1800 × 1300 Graustufen, um 0,05 rad gedreht: sechs helle Felder mit je einem Aufdruck
        val g = GZIPInputStream(javaClass.getResourceAsStream("/verteiler.gz")!!).use { it.readBytes() }; val im = Rgb(1800, 1300, IntArray(g.size) { (g[it].toInt() and 255) * 0x10101 })
        val all = listOf("B16", "C25", "MCN116", "5SL6116-7", "B10", "S201"); val t = reader().use { it.read(im) }
        assertEquals(all.sorted(), t.map { it.text }.sorted())
        for ((i, s) in all.withIndex()) { val x = 180.0 + i % 3 * 520 - 900; val y = 300.0 + i / 3 * 560 - 650; val q = t.first { it.text == s }.q; assertEquals(900 + x * cos(.05) - y * sin(.05), q[0].toDouble(), 30.0); assertEquals(650 + x * sin(.05) + y * cos(.05), (q[1] + q[7]) / 2.0, 30.0) }
        reader().use { assertTrue(it.read(im) { true }.isEmpty()); it.read(Rgb(1, 1, intArrayOf(0))); it.read(Rgb(90, 3, IntArray(270))) }
    }

    @Test fun rechteckUmSchraegePunkte() {
        val w = 200; val ids = (0 until w * w).filter { val x = it % w - 100.0; val y = it / w - 100.0; val u = x * .8 + y * .6; val v = -x * .6 + y * .8; u in -60.0..60.0 && v in -10.0..10.0 }.toIntArray()
        val q = PanelReader.box(ids, ids.size, w)!!; val d = 120 * 20 * 1.6 / 280
        assertEquals(120 + 2 * d, Math.hypot((q[0] - q[2]).toDouble(), (q[1] - q[3]).toDouble()), 3.0); assertEquals(20 + 2 * d, Math.hypot((q[0] - q[6]).toDouble(), (q[1] - q[7]).toDouble()), 3.0)
        assertNull(PanelReader.box(intArrayOf(5, 6, 7, 8), 4, w))
    }

    /** Eigene Fotos auswerten: RS_VERTEILER zeigt auf einen Ordner mit Bildern als .ppm (P6), daneben entsteht je Bild eine .json für verteilerfoto.js. Die Fotos gehören nicht zum Projekt. */
    @Test fun echteFotos() {
        val from = System.getenv("RS_VERTEILER"); assumeTrue(from != null)
        reader().use { r -> for (f in File(from!!).listFiles()!!.filter { it.extension == "ppm" }.sorted()) {
            val t0 = System.nanoTime(); val t = r.read(ppm(f)); println("== ${f.name} ${(System.nanoTime() - t0) / 1000000} ms: ${t.joinToString(" | ") { it.text }}")
            File(f.path + ".json").writeText(PanelReader.json(t).toString())
        } }
    }
    private fun ppm(f: File): Rgb { val b = f.readBytes(); val head = String(b, 0, 40, Charsets.ISO_8859_1).split(Regex("\\s+")); val w = head[1].toInt(); val h = head[2].toInt(); val o = b.size - w * h * 3
        return Rgb(w, h, IntArray(w * h) { (b[o + it * 3].toInt() and 255 shl 16) or (b[o + it * 3 + 1].toInt() and 255 shl 8) or (b[o + it * 3 + 2].toInt() and 255) }) }
}
