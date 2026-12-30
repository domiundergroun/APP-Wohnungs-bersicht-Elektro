package de.raumstrom.app

import kotlin.math.abs
import kotlin.math.ceil
import kotlin.math.max
import kotlin.math.min
import kotlin.math.sqrt

/** Lochkamera eines Bildes. Achsen der Kamera: x rechts, y unten, z Blickrichtung. r = Drehung Kamera→Raum (zeilenweise), t = Standort. */
class Cam(val w: Int, val h: Int, val fx: Float, val fy: Float, val cx: Float, val cy: Float, val r: FloatArray, val t: V3) {
    /** 0..3: um wie viele Viertel das Bild gedreht werden muss, damit oben wirklich oben ist. */
    val turn: Int = run { val a = r[3]; val b = r[4]; if (abs(b) >= abs(a)) (if (b < 0) 0 else 2) else (if (a < 0) 1 else 3) }
    fun sensorU(s: Float, tt: Float) = when (turn) { 0 -> s * w; 1 -> tt * w; 2 -> (1 - s) * w; else -> (1 - tt) * w }
    fun sensorV(s: Float, tt: Float) = when (turn) { 0 -> tt * h; 1 -> (1 - s) * h; 2 -> (1 - tt) * h; else -> s * h }
}
/** Ergebnis des Erkennungsmodells: 6 Gruppen auf n×n Punkten im aufrechten Bild. */
class ProbMap(val n: Int, val g: FloatArray) {
    /** Bildpunkt (Sensorkoordinaten) → Index im Raster oder -1. */
    fun index(c: Cam, u: Float, v: Float): Int {
        val a = u / c.w; val b = v / c.h
        val s: Float; val t: Float
        when (c.turn) { 0 -> { s = a; t = b }; 1 -> { s = 1 - b; t = a }; 2 -> { s = 1 - a; t = 1 - b }; else -> { s = b; t = 1 - a } }
        val x = (s * n).toInt(); val y = (t * n).toInt()
        return if (x in 0 until n && y in 0 until n) y * n + x else -1
    }
    companion object { var DEBUG = false; const val DOOR = 0; const val GLASS = 1; const val SOLID = 2; const val FLOOR = 3; const val CEIL = 4; const val CURTAIN = 5 }
}
/** Gemessene Tiefe in Metern (0 = unbekannt) mit eigener Auflösung, gleiche Kamera. */
class DepthMap(val w: Int, val h: Int, val fx: Float, val fy: Float, val cx: Float, val cy: Float, val d: FloatArray)
class Luma(val w: Int, val h: Int, val d: ByteArray) {
    fun at(u: Float, v: Float): Float {
        val x = u - .5f; val y = v - .5f; val i = x.toInt(); val j = y.toInt()
        if (x < 0 || y < 0 || i >= w - 1 || j >= h - 1) return -1f
        val a = x - i; val b = y - j; val k = j * w + i
        fun p(q: Int) = (d[q].toInt() and 255).toFloat()
        return (p(k) * (1 - a) + p(k + 1) * a) * (1 - b) + (p(k + w) * (1 - a) + p(k + w + 1) * a) * b
    }
}
/** open: Seiten, deren Rand noch nicht sicher gesehen wurde (links, rechts, unten, oben als Bits 1, 2, 4, 8); 16: noch zu wenige Bilder. */
class Found(val edge: Int, val x0: Float, val x1: Float, val y0: Float, val y1: Float, val type: String, val sure: Float, val open: Int = 0)

/**
 * Sammelt aus vielen Kamerabildern je Wand, was dort zu sehen ist (Tür, Glas, Durchblick, feste Wand), und misst daraus Rechtecke.
 * Weil jede Wand als Ebene bekannt ist, wird jedes Bild auf die Wand entzerrt. Die Kanten werden danach im entzerrten Bild
 * nachgemessen: Linien, die in der Wandebene liegen, bleiben aus allen Blickwinkeln an derselben Stelle.
 */
class OpeningDetector(private val c: List<P2>, private val height: Float) {
    class Grid(val len: Float, val height: Float) {
        val nx = max(1, ceil(len / CELL).toInt()); val ny = max(1, ceil(height / CELL).toInt())
        val door = FloatArray(nx * ny); val glass = FloatArray(nx * ny); val through = FloatArray(nx * ny); val solid = FloatArray(nx * ny); val curtain = FloatArray(nx * ny); val seen = FloatArray(nx * ny)
        val fx = max(2, ceil(len / FINE).toInt()); val fy = max(2, ceil(height / FINE).toInt())
        val gx = FloatArray(fx * fy); val gy = FloatArray(fx * fy); val gw = FloatArray(fx * fy); val lum = FloatArray(fx * fy)
        fun open(k: Int) = door[k] + glass[k] + through[k]
        /** Anteil „offen“ von 0 bis 1 oder -1, wenn noch zu wenig gesehen. */
        fun ratio(k: Int): Float { val o = open(k); val s = o + solid[k]; return if (s < MIN_SEEN) -1f else o / s }
    }
    val grids = c.indices.map { Grid(c[it].dist(c[(it + 1) % c.size]), height) }
    private val inward: Float = run { var a = 0f; for (i in c.indices) { val p = c[i]; val q = c[(i + 1) % c.size]; a += p.x * q.z - q.x * p.z }; if (a > 0) 1f else -1f }
    var frames = 0; private set

    /** Liegt eine andere Wand zwischen Kamera und Wandpunkt? */
    private fun hidden(e: Int, ox: Float, oz: Float, px: Float, pz: Float): Boolean {
        for (i in c.indices) if (i != e) {
            val a = c[i]; val b = c[(i + 1) % c.size]
            val d1 = (px - ox) * (a.z - oz) - (pz - oz) * (a.x - ox); val d2 = (px - ox) * (b.z - oz) - (pz - oz) * (b.x - ox)
            if (d1 > 0 == d2 > 0) continue
            val d3 = (b.x - a.x) * (oz - a.z) - (b.z - a.z) * (ox - a.x); val d4 = (b.x - a.x) * (pz - a.z) - (b.z - a.z) * (px - a.x)
            val l = a.dist(b); if (d3 > 0 != d4 > 0 && abs(d4) > .03f * l) return true
        }
        return false
    }

    fun add(cam: Cam, prob: ProbMap, luma: Luma?, depth: DepthMap?) {
        frames++
        val r = cam.r; val o = cam.t; val n2 = prob.n * prob.n
        for (e in c.indices) {
            val a = c[e]; val b = c[(e + 1) % c.size]; val g = grids[e]; if (g.len < .2f) continue
            val dx = (b.x - a.x) / g.len; val dz = (b.z - a.z) / g.len
            val dn = (-(o.x - a.x) * dz + (o.z - a.z) * dx) * inward; if (dn < .25f) continue
            // Kamerakoordinaten eines Wandpunkts: A + off·D + y·U
            val qx = a.x - o.x; val qy = -o.y; val qz = a.z - o.z
            val ax = r[0] * qx + r[3] * qy + r[6] * qz; val ay = r[1] * qx + r[4] * qy + r[7] * qz; val az = r[2] * qx + r[5] * qy + r[8] * qz
            val ex = r[0] * dx + r[6] * dz; val ey = r[1] * dx + r[7] * dz; val ez = r[2] * dx + r[8] * dz
            val ux = r[3]; val uy = r[4]; val uz = r[5]
            for (i in 0 until g.nx) {
                val off = (i + .5f) * CELL; if (off > g.len) continue
                val px = a.x + dx * off; val pz = a.z + dz * off; if (hidden(e, o.x, o.z, px, pz)) continue
                for (j in 0 until g.ny) {
                    val y = (j + .5f) * CELL; val z = az + off * ez + y * uz; if (z < .2f) continue
                    val u = cam.fx * (ax + off * ex + y * ux) / z + cam.cx; val v = cam.fy * (ay + off * ey + y * uy) / z + cam.cy
                    val m = 6f; if (u < m || v < m || u > cam.w - m || v > cam.h - m) continue
                    val k = prob.index(cam, u, v); if (k < 0) continue
                    val dist = sqrt((px - o.x) * (px - o.x) + (y - o.y) * (y - o.y) + (pz - o.z) * (pz - o.z)); val cos = dn / dist; if (cos < .2f) continue
                    val w = cos * cos * min(1f, 3f / dist); var through = 0f; var beyond = false
                    if (depth != null) {
                        val s = depth.fx * (ax + off * ex + y * ux) / z + depth.cx; val t = depth.fy * (ay + off * ey + y * uy) / z + depth.cy
                        val di = s.toInt(); val dj = t.toInt()
                        if (di in 0 until depth.w && dj in 0 until depth.h) { val d = depth.d[dj * depth.w + di]
                            if (d > 0f) { if (d < z - max(.18f, .08f * z)) continue; if (d > z + max(.35f, .15f * z)) { through = 1f; beyond = true } } }
                    }
                    val q = j * g.nx + i
                    // Boden über der Bodenkante oder Decke unter der Deckenkante sieht man nur durch eine Öffnung
                    if (y > .15f) through = max(through, prob.g[ProbMap.FLOOR * n2 + k]); if (y < height - .3f) through = max(through, prob.g[ProbMap.CEIL * n2 + k])
                    val door = if (beyond) 0f else prob.g[k]; val glass = prob.g[ProbMap.GLASS * n2 + k]; val solid = prob.g[ProbMap.SOLID * n2 + k] * (1 - through)
                    g.door[q] += w * door; g.glass[q] += w * glass; g.through[q] += w * through * (1 - door - glass).coerceAtLeast(0f); g.solid[q] += w * solid; g.curtain[q] += w * prob.g[ProbMap.CURTAIN * n2 + k]; g.seen[q] += w
                }
            }
            if (luma == null) continue
            // Entzerrtes Helligkeitsbild: Stärke senkrechter und waagerechter Linien sammeln
            val lx = cam.w.toFloat() / luma.w; val ly = cam.h.toFloat() / luma.h
            fun at(off: Float, y: Float): Float { val z = az + off * ez + y * uz; if (z < .2f) return -1f; return luma.at((cam.fx * (ax + off * ex + y * ux) / z + cam.cx) / lx, (cam.fy * (ay + off * ey + y * uy) / z + cam.cy) / ly) }
            for (i in 0 until g.fx) {
                val off = i * FINE; val px = a.x + dx * off; val pz = a.z + dz * off; val flat = sqrt((px - o.x) * (px - o.x) + (pz - o.z) * (pz - o.z)); val cos = dn / flat
                if (cos < .45f || flat / cam.fx * lx > .012f || hidden(e, o.x, o.z, px, pz)) continue
                val w = cos * cos * min(1f, 2f / flat)
                for (j in 0 until g.fy) {
                    val y = j * FINE; val m = at(off, y); if (m < 0) continue
                    val x0 = at(off - FINE, y); val x1 = at(off + FINE, y); val y0 = at(off, y - FINE); val y1 = at(off, y + FINE); if (x0 < 0 || x1 < 0 || y0 < 0 || y1 < 0) continue
                    val k = j * g.fx + i; g.gx[k] += w * min(abs(x1 - x0), 45f); g.gy[k] += w * min(abs(y1 - y0), 45f); g.lum[k] += w * m; g.gw[k] += w
                }
            }
        }
    }

    /** Anteil der Wandfläche, die schon beurteilt werden kann. */
    fun coverage(e: Int): Float { val g = grids[e]; var n = 0; for (k in g.seen.indices) if (g.seen[k] >= MIN_SEEN) n++; return n.toFloat() / g.seen.size }

    fun detect(): List<Found> = c.indices.flatMap(::detect)

    private fun detect(e: Int): List<Found> {
        val g = grids[e]; val nx = g.nx; val ny = g.ny
        val score = FloatArray(nx * ny) { val q = g.ratio(it); if (q < 0) -.04f else { val s = g.open(it) + g.solid[it]; (q - .5f) * s / (s + .6f) } }
        val on = BooleanArray(nx * ny) { score[it] > 0 }
        // Lücken bis zwei Zellen schließen, damit Sprossen eine Öffnung nicht zerteilen
        val joined = BooleanArray(nx * ny); for (y in 0 until ny) for (x in 0 until nx) if (on[y * nx + x]) for (b in -1..1) for (a in -1..1) if (x + a in 0 until nx && y + b in 0 until ny) joined[(y + b) * nx + x + a] = true
        val label = IntArray(nx * ny); var next = 0; val out = ArrayList<Found>(); val stack = IntArray(nx * ny)
        for (s0 in joined.indices) if (joined[s0] && label[s0] == 0) {
            next++; var sp = 0; stack[sp++] = s0; label[s0] = next; var count = 0; var xa = nx; var xb = 0
            while (sp > 0) { val k = stack[--sp]; val x = k % nx; val y = k / nx; if (on[k]) { count++; xa = min(xa, x); xb = max(xb, x) }
                for ((p, q) in NEAR) { val i = x + p; val j = y + q; if (i in 0 until nx && j in 0 until ny) { val m = j * nx + i; if (joined[m] && label[m] == 0) { label[m] = next; stack[sp++] = m } } } }
            if (count * CELL * CELL < .1f) continue
            var prev: Found? = null
            for ((a, b) in split(on, label, next, nx, ny, xa, xb)) {
                var f = rect(score, nx, ny, a, b)?.let { r -> finish(e, g, r) }; val p = prev
                if (f != null && p != null && abs(f.x0 - p.x1) < .25f && abs(f.y0 - p.y0) > .3f) { // gemeinsame Kante dort messen, wo nur eine Seite offen ist
                    val x = edgeV(g, a * CELL, min(f.y0, p.y0), max(f.y0, p.y0), if (f.y0 > p.y0) 1 else -1); out.remove(p); out += Found(e, p.x0, x, p.y0, p.y1, p.type, p.sure); f = Found(e, x, f.x1, f.y0, f.y1, f.type, f.sure)
                }
                if (f != null) out += f; prev = f
            }
        }
        // Gardinen verdecken die Mitte eines Fensters: zwei Teile verbinden, wenn dazwischen keine Wand zu sehen ist
        var again = true; while (again) { again = false
            loop@ for (p in out) for (q in out) if (p !== q && p.x0 < q.x0 && q.x0 - p.x1 in -.1f..1.2f && p.y0 > 0 && q.y0 > 0 && min(p.y1, q.y1) - max(p.y0, q.y0) > .2f) {
                val lo = min(p.y0, q.y0); val hi = max(p.y1, q.y1); var wall = 0; var all = 0
                for (y in (lo / CELL).toInt() until min(ny, (hi / CELL).toInt())) for (x in (p.x1 / CELL).toInt()..min(nx - 1, (q.x0 / CELL).toInt())) { all++; val k = y * nx + x; if (g.ratio(k) in 0f..(.5f) && g.solid[k] > g.curtain[k]) wall++ }
                if (wall <= .2f * all) { val y0 = edgeH(g, lo, p.x0, q.x1, -1); val y1 = edgeH(g, hi, p.x0, q.x1, 1); val w = q.x1 - p.x0; out.remove(p); out.remove(q); out += Found(e, p.x0, q.x1, y0, y1, if (w > 1.35f) "fenster2" else "fenster", min(p.sure, q.sure)); again = true; break@loop }
            } }
        out.sortByDescending { (it.x1 - it.x0) * (it.y1 - it.y0) }
        val keep = ArrayList<Found>(); for (f in out) if (keep.none { k -> min(k.x1, f.x1) - max(k.x0, f.x0) > .3f * (f.x1 - f.x0) && min(k.y1, f.y1) - max(k.y0, f.y0) > .3f * (f.y1 - f.y0) }) keep += f
        return keep.sortedBy { it.x0 }.map { f -> Found(e, f.x0, f.x1, f.y0, f.y1, f.type, f.sure, unseen(g, f, keep)) }
    }

    /** Ein Rand gilt erst als gemessen, wenn direkt daneben Wand zu sehen war (oder dort Ecke, Decke oder die nächste Öffnung liegt). */
    private fun unseen(g: Grid, f: Found, all: List<Found>): Int {
        fun side(x0: Float, x1: Float, y0: Float, y1: Float): Boolean {
            if (x1 < .06f || x0 > g.len - .06f || y0 > height - .06f) return true
            if (all.any { it !== f && it.x0 < x1 && it.x1 > x0 && it.y0 < y1 && it.y1 > y0 }) return true
            var n = 0; var ok = 0; for (y in max(0, (y0 / CELL).toInt())..min(g.ny - 1, (y1 / CELL).toInt())) for (x in max(0, (x0 / CELL).toInt())..min(g.nx - 1, (x1 / CELL).toInt())) { n++; if (g.ratio(y * g.nx + x) in 0f..(.5f)) ok++ }
            return n == 0 || ok >= .4f * n
        }
        val m = .12f; val hy = (f.y1 - f.y0) * .15f; val hx = (f.x1 - f.x0) * .15f; var o = 0
        if (!side(f.x0 - m, f.x0 - .03f, f.y0 + hy, f.y1 - hy)) o = o or 1; if (!side(f.x1 + .03f, f.x1 + m, f.y0 + hy, f.y1 - hy)) o = o or 2
        if (f.y0 > 0 && !side(f.x0 + hx, f.x1 - hx, f.y0 - m, f.y0 - .03f)) o = o or 4; if (!side(f.x0 + hx, f.x1 - hx, f.y1 + .03f, f.y1 + m)) o = o or 8
        var sum = 0f; var n = 0; for (y in (f.y0 / CELL).toInt() until min(g.ny, (f.y1 / CELL).toInt())) for (x in (f.x0 / CELL).toInt() until min(g.nx, (f.x1 / CELL).toInt())) { sum += g.seen[y * g.nx + x]; n++ }
        return if (sum < 2f * n) o or 16 else o
    }

    /** Balkontür neben Fenster: dort trennen, wo die Unterkante deutlich springt. */
    private fun split(on: BooleanArray, label: IntArray, id: Int, nx: Int, ny: Int, xa: Int, xb: Int): List<Pair<Int, Int>> {
        val low = IntArray(nx) { -1 }
        for (x in xa..xb) { var y = 0; while (y < ny) { if (on[y * nx + x] && label[y * nx + x] == id) { var n = 0; while (y + n < ny && on[(y + n) * nx + x]) n++; if (n >= 4) { low[x] = y; break }; y += n } else y++ } }
        fun median(a: Int, b: Int): Int { val v = (a..b).mapNotNull { low[it].takeIf { q -> q >= 0 } }.sorted(); return if (v.isEmpty()) -1 else v[v.size / 2] }
        val minW = (.38f / CELL).toInt(); val step = (.32f / CELL).toInt()
        fun go(a: Int, b: Int): List<Pair<Int, Int>> {
            var best = -1; var cost = Float.MAX_VALUE
            for (s in a + minW..b - minW + 1) { val l = median(a, s - 1); val r = median(s, b); if (l < 0 || r < 0 || abs(l - r) < step) continue
                var q = 0f; for (x in a..b) if (low[x] >= 0) q += min(abs(low[x] - if (x < s) l else r), 12); if (q < cost) { cost = q; best = s } }
            return if (best < 0) listOf(a to b) else go(a, best - 1) + go(best, b)
        }
        return go(xa, xb)
    }

    /** Rechteck mit der größten Punktsumme innerhalb der Spalten a..b. */
    private fun rect(score: FloatArray, nx: Int, ny: Int, a: Int, b: Int): IntArray? {
        val col = FloatArray(b - a + 1); var best = 0f; var out: IntArray? = null
        for (y0 in 0 until ny) { col.fill(0f)
            for (y1 in y0 until ny) { var run = 0f; var s = 0
                for (i in col.indices) { col[i] += score[y1 * nx + a + i]; if (run <= 0) { run = col[i]; s = i } else run += col[i]; if (run > best) { best = run; out = intArrayOf(a + s, a + i + 1, y0, y1 + 1) } } } }
        return out
    }

    private fun finish(e: Int, g: Grid, r: IntArray): Found? {
        var d = 0f; var gl = 0f; var th = 0f; var so = 0f
        for (y in r[2] until r[3]) for (x in r[0] until r[1]) { val k = y * g.nx + x; d += g.door[k]; gl += g.glass[k]; th += g.through[k]; so += g.solid[k] }
        val sum = d + gl + th; if (sum <= 0) return null
        val sure = sum / (sum + so); if (sure < .6f) return null
        var x0 = r[0] * CELL; var x1 = min(r[1] * CELL, g.len); var y0 = r[2] * CELL; var y1 = min(r[3] * CELL, height)
        val doorLike = d + th > gl
        if (y0 < .22f || (doorLike && (y0 < .6f || d > .3f * sum && y0 < 1.1f))) y0 = 0f // Türen reichen immer bis zum Boden, auch wenn unten etwas davorsteht
        val q = if (doorLike) .95f else .6f // bei Türen ist die Fuge am Türblatt die stärkste Linie, die Zarge liegt weiter außen
        x0 = edgeV(g, x0, y0, y1, -1, q); x1 = edgeV(g, x1, y0, y1, 1, q); if (y0 > 0) y0 = edgeH(g, y0, x0, x1, -1, q); y1 = edgeH(g, y1, x0, x1, 1, q)
        val w = x1 - x0; var h = y1 - y0; if (w < .3f || h < .3f) return null
        // Durchgang ohne Tiefenmessung: nur der Boden dahinter verrät ihn. Gilt nur, wenn beide Seiten und der Sturz als Linie zu sehen sind.
        if (y0 == 0f && h < 1.7f && th > .6f * sum && w in .55f..2.5f) { val top = lintel(g, x0, x1) ?: return null
            if (!clear(g, x0, h + .1f, top - .1f) || !clear(g, x1, h + .1f, top - .1f)) return null; y1 = top; h = top }
        if (y0 == 0f && w < .5f) return null
        val type = if (y0 == 0f && h > 1.6f) { if (gl > d + th * .5f) (if (w > 1.25f) "terrasse" else "balkon") else if (d > .12f * sum) (if (w > 1.3f) "tuer2" else "tuer") else "durchgang" }
            else if (doorLike && gl < .3f * sum) return null // z. B. Schranktür oder Durchreiche
            else if (w > 1.35f) "fenster2" else "fenster"
        return Found(e, x0, x1, y0, y1, type, sure)
    }

    private fun edgeV(g: Grid, x: Float, y0: Float, y1: Float, out: Int, q: Float = .6f): Float { val a = ((y0 + (y1 - y0) * .12f) / FINE).toInt(); val b = ((y1 - (y1 - y0) * .12f) / FINE).toInt(); return peak(x, g.fx, out, q) { i -> line(g, g.gx, a, b) { it * g.fx + i } }.coerceIn(0f, g.len) }
    private fun edgeH(g: Grid, y: Float, x0: Float, x1: Float, out: Int, q: Float = .6f): Float { val a = ((x0 + (x1 - x0) * .12f) / FINE).toInt(); val b = ((x1 - (x1 - x0) * .12f) / FINE).toInt(); return peak(y, g.fy, out, q) { j -> line(g, g.gy, a, b) { j * g.fx + it } }.coerceIn(0f, height) }
    private fun lintel(g: Grid, x0: Float, x1: Float): Float? {
        val a = ((x0 + (x1 - x0) * .12f) / FINE).toInt(); val b = ((x1 - (x1 - x0) * .12f) / FINE).toInt(); val hi = min(height - .06f, 2.45f)
        val v = ((1.85f / FINE).toInt()..(hi / FINE).toInt()).map { j -> j to line(g, g.gy, a, b) { j * g.fx + it } }.filter { it.second >= 0 }; if (v.size < 15) return null
        val base = v.map { it.second }.sorted()[v.size / 2]; val top = v.maxOf { it.second }; if (top < 1.5f * base + 2f) return null
        val need = base + .6f * (top - base); var i = v.indexOfLast { it.second >= need }; while (i > 0 && v[i - 1].second > v[i].second) i--; return v[i].first * FINE
    }
    /** Ist bei x zwischen y0 und y1 eine senkrechte Linie zu sehen, die sich von der Umgebung abhebt? */
    private fun clear(g: Grid, x: Float, y0: Float, y1: Float): Boolean {
        val c0 = Math.round(x / FINE); val a = (y0 / FINE).toInt(); val b = (y1 / FINE).toInt(); if (b - a < 15) return true
        val v = (-12..12).map { d -> val i = c0 + d; if (i in 1 until g.fx - 1) line(g, g.gx, a, b) { it * g.fx + i } else -1f }
        val near = v.subList(9, 16).max(); val base = v.filter { it >= 0 }.sorted().let { if (it.isEmpty()) return false; it[it.size / 2] }; return near > 1.5f * base + 2f
    }
    private inline fun line(g: Grid, v: FloatArray, a: Int, b: Int, at: (Int) -> Int): Float { var s = 0f; var n = 0; for (t in a..b) { val k = at(t); if (k in v.indices && g.gw[k] > .15f) { s += v[k] / g.gw[k]; n++ } }; return if (n < (b - a) * .3f) -1f else s / n }
    /**
     * Durchgehende Linie im Umkreis von 10 cm (Türen 14 cm, weil die Zarge oft mit erkannt wird). Gibt es mehrere deutliche (Anteil q der stärksten), zählt die äußerste: Laibung, Rahmen und Glas liegen hinter
     * der Wandebene und erscheinen deshalb immer innerhalb der Wandkante. Ohne klare Linie bleibt der grobe Wert.
     */
    private inline fun peak(x: Float, n: Int, out: Int, q: Float, value: (Int) -> Float): Float {
        val c0 = Math.round(x / FINE); val R = if (q > .8f) 14 else 10; val v = FloatArray(2 * R + 1) { val i = c0 + it - R; if (i in 1 until n - 1) value(i) else -1f }
        val good = v.filter { it >= 0 }.sorted(); if (good.size < R) return x; val base = good[good.size / 2]; val top = good.last()
        if (DEBUG) println("      %.2f (%+d): ".format(x, out) + v.joinToString(" ") { "%.0f".format(it) })
        if (top < base * 1.35f + 1f) return x
        var bi = if (out > 0) 2 * R else 0; val need = base + q * (top - base); while (v[bi] < need || v.getOrElse(bi - out) { -1f } > v[bi]) bi -= out
        val l = v.getOrElse(bi - 1) { v[bi] }; val m = v[bi]; val r = v.getOrElse(bi + 1) { v[bi] }; val den = l - 2 * m + r
        return (c0 + bi - R + if (den < -1e-3f && l >= 0 && r >= 0) (.5f * (l - r) / den).coerceIn(-.5f, .5f) else 0f) * FINE
    }

    companion object { var DEBUG = false; const val CELL = .03f; const val FINE = .01f; const val MIN_SEEN = .5f; private val NEAR = listOf(1 to 0, -1 to 0, 0 to 1, 0 to -1) }
}
