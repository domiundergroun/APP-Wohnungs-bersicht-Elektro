package de.raumstrom.app

import org.junit.Assert.*
import org.junit.Test
import java.util.Random
import kotlin.math.*

/** Nachgestellter Raum: Strahlen werden gegen die Wände gerechnet, das Erkennungsmodell wird mit Fehlern nachgeahmt. */
class OpeningDetectorTest {
    private class Hole(val e: Int, val x0: Float, val x1: Float, val y0: Float, val y1: Float, val kind: Int) // kind wie ProbMap, 9 = offener Durchgang
    private class Room(val c: List<P2>, val h: Float, val holes: List<Hole>)

    private fun look(o: V3, to: V3, roll: Int, w: Int = 640, h: Int = 480, f: Float = 500f): Cam {
        val l = sqrt((to.x - o.x).pow(2) + (to.y - o.y).pow(2) + (to.z - o.z).pow(2)); val f0 = V3((to.x - o.x) / l, (to.y - o.y) / l, (to.z - o.z) / l)
        val rl = hypot(f0.x, f0.z); val right = V3(-f0.z / rl, 0f, f0.x / rl) // f × up
        val down = V3(f0.y * right.z - f0.z * right.y, f0.z * right.x - f0.x * right.z, f0.x * right.y - f0.y * right.x)
        // Handy hochkant: Sensor-x zeigt nach unten
        val x = if (roll == 1) down else right; val y = if (roll == 1) right * -1f else down
        return Cam(w, h, f, f, w / 2f, h / 2f, floatArrayOf(x.x, y.x, f0.x, x.y, y.y, f0.y, x.z, y.z, f0.z), o)
    }

    private class Shot(val prob: ProbMap, val luma: Luma, val depth: DepthMap)
    private fun shoot(room: Room, cam: Cam, rnd: Random, noise: Boolean): Shot {
        val n = 256; val g = FloatArray(6 * n * n)
        val sx = if (noise) rnd.nextGaussian().toFloat() * 1.5f else 0f; val sy = if (noise) rnd.nextGaussian().toFloat() * 1.5f else 0f // Maske liegt ein paar Pixel daneben
        val bx = rnd.nextInt(n); val by = rnd.nextInt(n); val br = if (noise) 10 + rnd.nextInt(22) else 0; val bk = rnd.nextInt(3)
        fun hit(u: Float, v: Float): Triple<Int, WallHit?, Float> {
            val a = (u - cam.cx) / cam.fx; val b = (v - cam.cy) / cam.fy; val r = cam.r
            val d = V3(r[0] * a + r[1] * b + r[2], r[3] * a + r[4] * b + r[5], r[6] * a + r[7] * b + r[8]); val geo = ScanGeometry().apply { corners += room.c }
            val w = geo.wallHit(Ray(cam.t, d), room.h)?.takeIf { it.p.y in 0f..room.h }
            if (w != null) { val o = room.holes.firstOrNull { it.e == w.edge && w.off in it.x0..it.x1 && w.p.y in it.y0..it.y1 }; return Triple(if (o == null) 2 else if (o.kind == 9) (if (d.y < -.12f) 3 else 2) else o.kind, w, 0f) }
            return Triple(if (d.y > 0) 4 else 3, null, 0f)
        }
        for (y in 0 until n) for (x in 0 until n) {
            val s = (x + .5f + sx) / n; val t = (y + .5f + sy) / n
            var k = hit(cam.sensorU(s, t), cam.sensorV(s, t)).first; if ((x - bx) * (x - bx) + (y - by) * (y - by) < br * br) k = bk
            for (q in 0..5) g[q * n * n + y * n + x] = if (q == k) .8f else .04f
        }
        val l = Luma(320, 240, ByteArray(320 * 240))
        for (y in 0 until l.h) for (x in 0 until l.w) {
            val (k, w, _) = hit((x + .5f) * cam.w / l.w, (y + .5f) * cam.h / l.h)
            var c = when (k) { 0 -> 150; 1 -> 225; 2 -> 185; 3 -> 90; else -> 210 }
            if (w != null) { // Rahmen: 5 cm heller Streifen innen am Rand der Öffnung, dazu Tapetenmuster
                val o = room.holes.firstOrNull { it.e == w.edge && w.off in it.x0..it.x1 && w.p.y in it.y0..it.y1 }
                if (o != null && (w.off < o.x0 + .05f || w.off > o.x1 - .05f || w.p.y > o.y1 - .05f || w.p.y < o.y0 + .05f)) c = 120
                if (o == null && (w.off * 4).toInt() % 2 == 0) c -= 6
            }
            l.d[y * l.w + x] = (c + if (noise) rnd.nextGaussian() * 5 else 0.0).toInt().coerceIn(0, 255).toByte()
        }
        // Tiefenbild wie bei ARCore: 160×120, Glas liefert mal die Scheibe, mal nichts; durch offene Türen 2 m weiter
        val d = DepthMap(160, 120, cam.fx / 4, cam.fy / 4, cam.cx / 4, cam.cy / 4, FloatArray(160 * 120))
        for (y in 0 until 120) for (x in 0 until 160) { val (_, w, _) = hit((x + .5f) * 4, (y + .5f) * 4); if (w == null) continue; val r = cam.r
            val z = (w.p.x - cam.t.x) * r[2] + (w.p.y - cam.t.y) * r[5] + (w.p.z - cam.t.z) * r[8]; val o = room.holes.firstOrNull { it.e == w.edge && w.off in it.x0..it.x1 && w.p.y in it.y0..it.y1 }
            d.d[y * 160 + x] = (if (o?.kind == 1 && rnd.nextInt(3) > 0) 0f else if (o?.kind == 9) z + 2f else z) * (1 + if (noise) rnd.nextGaussian().toFloat() * .02f else 0f) }
        return Shot(ProbMap(n, g), l, d)
    }

    private fun scan(room: Room, noise: Boolean, frames: Int = 40, seed: Long = 7, depth: Boolean = false, marked: List<P2> = room.c): List<Found> {
        val det = OpeningDetector(marked, room.h); val rnd = Random(seed); val n = room.c.size
        val mx = room.c.map { it.x }.average().toFloat(); val mz = room.c.map { it.z }.average().toFloat()
        for (i in 0 until frames) {
            val e = i * n / frames; val a = room.c[e]; val b = room.c[(e + 1) % n]; val k = (i * n % frames).toFloat() / frames
            val o = V3(mx + (rnd.nextFloat() - .5f) * 1f, 1.45f + rnd.nextFloat() * .2f, mz + (rnd.nextFloat() - .5f) * 1f)
            val cam = look(o, V3(a.x + (b.x - a.x) * k, .6f + rnd.nextFloat() * 1.2f, a.z + (b.z - a.z) * k), i % 2)
            val s = shoot(room, cam, rnd, noise)
            // Lagefehler der Verfolgung: 1 cm
            val c2 = if (!noise) cam else Cam(cam.w, cam.h, cam.fx, cam.fy, cam.cx, cam.cy, cam.r, V3(o.x + rnd.nextGaussian().toFloat() * .008f, o.y + rnd.nextGaussian().toFloat() * .008f, o.z + rnd.nextGaussian().toFloat() * .008f))
            det.add(c2, s.prob, s.luma, if (depth) s.depth else null)
        }
        return det.detect()
    }

    private val room = Room(listOf(P2(0f, 0f), P2(4.2f, 0f), P2(4.2f, 3.6f), P2(0f, 3.6f)), 2.5f, listOf(
        Hole(0, .6f, 1.48f, 0f, 2.12f, 1), Hole(0, 1.48f, 2.9f, .92f, 2.12f, 1), // Balkontür mit Fenster daneben
        Hole(1, 1.1f, 2.0f, .88f, 2.2f, 1), Hole(2, 2.4f, 3.26f, 0f, 2.01f, 0), Hole(3, 1.0f, 1.95f, 0f, 2.05f, 9)))

    private fun check(f: List<Found>, tol: Float) {
        for (x in f) println("  Wand ${x.edge} ${x.type} ${"%.3f %.3f %.3f %.3f sicher %.2f".format(x.x0, x.x1, x.y0, x.y1, x.sure)}")
        val want = listOf("balkon", "fenster2", "fenster", "tuer", "durchgang"); assertEquals(want, f.map { it.type }); assertEquals("Ränder noch offen", List(5) { 0 }, f.map { it.open })
        var worst = 0f
        f.zip(room.holes).forEach { (a, b) -> assertEquals(b.e, a.edge); worst = maxOf(worst, abs(a.x0 - b.x0), abs(a.x1 - b.x1)); worst = maxOf(worst, abs(a.y0 - b.y0), abs(a.y1 - b.y1)) }
        println("  größte Abweichung ${"%.1f".format(worst * 100)} cm"); assertTrue("Abweichung $worst", worst < tol)
    }
    @Test fun saubereBilder() = check(scan(room, false), .03f)
    @Test fun gestoerteBilder() = check(scan(room, true), .05f)
    @Test fun gestoerteBilderMitTiefe() = check(scan(room, true, depth = true), .05f)
    /** Ecken von Hand 2 bis 3 cm daneben gesetzt: Breite und Höhe der Öffnungen müssen trotzdem stimmen. */
    @Test fun ungenaueEcken() {
        val r = Random(3); var worst = 0f
        repeat(3) { k -> val m = room.c.map { P2(it.x + r.nextGaussian().toFloat() * .02f, it.z + r.nextGaussian().toFloat() * .02f) }; val f = scan(room, true, seed = 20L + k, depth = true, marked = m)
            assertEquals(listOf("balkon", "fenster2", "fenster", "tuer", "durchgang"), f.map { it.type })
            f.zip(room.holes).forEach { (a, b) -> val dw = a.x1 - a.x0 - b.x1 + b.x0; val dh = a.y1 - a.y0 - b.y1 + b.y0; worst = maxOf(worst, abs(dw), abs(dh)); println("  ${a.type} Breite ${"%+.1f".format(dw * 100)} cm, Höhe ${"%+.1f".format(dh * 100)} cm") } }
        println("  größte Abweichung ${"%.1f".format(worst * 100)} cm"); assertTrue("Abweichung $worst", worst < .06f)
    }
    @Test fun leererRaum() = assertEquals(emptyList<String>(), scan(Room(room.c, 2.5f, emptyList()), true).map { it.type })
    @Test fun andereDrehrichtung() {
        val c = room.c.reversed(); val r = Room(c, 2.5f, listOf(Hole(1, 1.0f, 2.2f, .9f, 2.1f, 1))); val f = scan(r, true)
        assertEquals(1, f.size); assertEquals(1, f[0].edge); assertEquals(1.0f, f[0].x0, .05f); assertEquals(2.2f, f[0].x1, .05f)
    }
}
