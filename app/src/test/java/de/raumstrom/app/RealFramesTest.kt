package de.raumstrom.app

import org.junit.Assume.assumeTrue
import org.junit.Test
import java.io.File
import java.nio.ByteBuffer
import java.nio.ByteOrder

/**
 * Messung an echten Aufnahmen mit dem echten Modell. Läuft nur, wenn RS_FRAMES auf vorbereitete Listen zeigt (Kameradaten, Lage) und raw/ die Bilder als rohe RGB- und Tiefenwerte enthält.
 * Die Aufnahmen selbst gehören nicht zum Projekt.
 */
class RealFramesTest {
    @Test fun echteAufnahmen() {
        val dir = System.getenv("RS_FRAMES"); assumeTrue(dir != null)
        val base = File(System.getenv("RS_BASE")!!); val cache = File(dir, "cache").apply { mkdirs() }; val model by lazy { SegModel(File("src/main/assets/modell/openings.onnx").readBytes()) }
        val step = (System.getenv("RS_STEP") ?: "6").toInt(); val useDepth = System.getenv("RS_DEPTH") != "0"
        for (name in System.getenv("RS_ONLY")?.split(",") ?: File(dir!!).list()!!.filter { it.endsWith(".txt") }.map { it.removeSuffix(".txt") }.sorted()) {
            val l = File(dir, "$name.txt").readLines(); val h = l[0].toFloat(); val c = l[1].split(" ").map { it.toFloat() }.chunked(2).map { P2(it[0], it[1]) }
            val det = OpeningDetector(c, h); var ms = 0L; var n = 0
            for (i in 2 + (System.getenv("RS_OFF") ?: "0").toInt() until l.size step step) {
                val q = l[i].split(" "); val v = q.drop(2).map { it.toFloat() }; val cam = Cam(v[0].toInt(), v[1].toInt(), v[2], v[3], v[4], v[5], v.subList(6, 15).toFloatArray(), V3(v[15], v[16], v[17]))
                if (System.getenv("RS_ROT") != null) { // Handy hochkant: dasselbe Bild um 90 Grad gedreht ausgelesen, muss dasselbe ergeben
                    val src = File(dir, "raw/${File(q[0]).name.removeSuffix(".jpg")}.rgb").readBytes(); val W = cam.w; val H = cam.h; val r = cam.r
                    fun at(u: Float, w: Float, k: Int): Int { val y = u.toInt().coerceIn(0, H - 1); val x = (W - 1 - w.toInt()).coerceIn(0, W - 1); return src[(y * W + x) * 3 + k].toInt() and 255 }
                    val c2 = Cam(H, W, cam.fy, cam.fx, cam.cy, W - cam.cx, floatArrayOf(r[1], -r[0], r[2], r[4], -r[3], r[5], r[7], -r[6], r[8]), cam.t); check(c2.turn == (cam.turn + 1) % 4)
                    val p = model.run(c2) { u, w -> (at(u, w, 0) shl 16) or (at(u, w, 1) shl 8) or at(u, w, 2) }
                    det.add(c2, p, Luma(H, W, ByteArray(W * H) { val u = (it % H).toFloat(); val w = (it / H).toFloat(); ((at(u, w, 0) * 77 + at(u, w, 1) * 150 + at(u, w, 2) * 29) shr 8).toByte() }), null); n++; continue
                }
                val id = File(q[0]).name.removeSuffix(".jpg"); val im = File(dir, "raw/$id.rgb").readBytes(); val w0 = cam.w; val h0 = cam.h; val key = File(cache, id + "." + cam.turn)
                fun px(x: Int, y: Int, k: Int) = im[(y * w0 + x) * 3 + k].toInt() and 255
                val g = if (key.exists()) key.readBytes().let { b -> FloatArray(b.size) { (b[it].toInt() and 255) / 255f } } else {
                    val p = model.run(cam) { u, w -> val x = u.toInt().coerceIn(0, w0 - 1); val y = w.toInt().coerceIn(0, h0 - 1); (px(x, y, 0) shl 16) or (px(x, y, 1) shl 8) or px(x, y, 2) }.g; key.writeBytes(ByteArray(p.size) { (p[it] * 255 + .5f).toInt().coerceIn(0, 255).toByte() }); p }
                val lu = Luma(w0, h0, ByteArray(w0 * h0) { val x = it % w0; val y = it / w0; ((px(x, y, 0) * 77 + px(x, y, 1) * 150 + px(x, y, 2) * 29) shr 8).toByte() })
                val dp = if (!useDepth) null else ByteBuffer.wrap(File(dir, "raw/$id.dep").readBytes()).order(ByteOrder.LITTLE_ENDIAN).asShortBuffer().let { d -> val k = DW.toFloat() / w0; DepthMap(DW, DH, cam.fx * k, cam.fy * k, cam.cx * k, cam.cy * k, FloatArray(DW * DH) { (d.get(it).toInt() and 0xffff) / 1000f }) }
                val t0 = System.nanoTime(); det.add(cam, ProbMap(256, g), lu, dp); ms += System.nanoTime() - t0; n++
            }
            println("== $name  $n Bilder, ${ms / n / 1000000} ms je Bild")
            OpeningDetector.DEBUG = System.getenv("RS_DEBUG") != null; val f = det.detect()
            for (e in c.indices) {
                val g = det.grids[e]; if (g.len < .5f || det.coverage(e) < .15f) continue
                val here = f.filter { it.edge == e }; println(" Wand $e (${"%.2f".format(g.len)} m, gesehen ${"%.0f".format(det.coverage(e) * 100)} %)"); for (x in here) println("   ${x.type.padEnd(9)} x ${"%.3f–%.3f  y %.3f–%.3f  Breite %.3f Höhe %.3f  sicher %.2f  offen %s".format(x.x0, x.x1, x.y0, x.y1, x.x1 - x.x0, x.y1 - x.y0, x.sure, (if (x.open and 1 > 0) "L" else "") + (if (x.open and 2 > 0) "R" else "") + (if (x.open and 4 > 0) "U" else "") + (if (x.open and 8 > 0) "O" else ""))}")
                val s = 3; val pic = Pic(g.fx * s, g.fy * s * 2 + 10); val hh = g.fy * s
                for (y in 0 until g.fy) for (x in 0 until g.fx) { val k = y * g.fx + x; val a = (g.lum[k] / g.gw[k].coerceAtLeast(1e-6f)).toInt(); if (g.gw[k] > 0) pic.fill(x * s, hh - (y + 1) * s, s, s, a, a, a) else pic.fill(x * s, hh - (y + 1) * s, s, s, 40, 0, 60) }
                for (y in 0 until g.ny) for (x in 0 until g.nx) { val k = y * g.nx + x; val t = g.open(k) + g.solid[k]; val z = (OpeningDetector.CELL * 100 * s).toInt(); if (t < OpeningDetector.MIN_SEEN) pic.fill(x * z, hh * 2 + 10 - (y + 1) * z, z, z, 40, 0, 60) else pic.fill(x * z, hh * 2 + 10 - (y + 1) * z, z, z, (g.door[k] / t * 255).toInt(), (g.through[k] / t * 255).toInt(), (g.glass[k] / t * 255).toInt()) }
                for (oy in listOf(hh, 2 * hh + 10)) for (x in here) { val x0 = (x.x0 * 100 * s).toInt(); val x1 = (x.x1 * 100 * s).toInt(); val y0 = oy - (x.y0 * 100 * s).toInt(); val y1 = oy - (x.y1 * 100 * s).toInt(); pic.fill(x0, y1, 1, y0 - y1, 255, 0, 0); pic.fill(x1, y1, 1, y0 - y1, 255, 0, 0); pic.fill(x0, y1, x1 - x0, 1, 255, 0, 0); pic.fill(x0, y0 - 1, x1 - x0, 1, 255, 0, 0) }
                for (m in 0..(g.len * 10).toInt()) pic.fill(m * 10 * s, hh, 1, if (m % 10 == 0) 10 else if (m % 5 == 0) 7 else 4, 255, 255, 0)
                pic.save(File(dir, "$name-$e.ppm"))
            }
        }
    }
    private class Pic(val w: Int, val h: Int) { val d = ByteArray(w * h * 3)
        fun fill(x: Int, y: Int, a: Int, b: Int, r: Int, g: Int, bl: Int) { for (j in maxOf(0, y) until minOf(h, y + b)) for (i in maxOf(0, x) until minOf(w, x + a)) { val k = (j * w + i) * 3; d[k] = r.coerceIn(0, 255).toByte(); d[k + 1] = g.coerceIn(0, 255).toByte(); d[k + 2] = bl.coerceIn(0, 255).toByte() } }
        fun save(f: File) = f.writeBytes("P6 $w $h 255\n".toByteArray() + d) }
    private companion object { const val DW = 640; const val DH = 480 }
}
