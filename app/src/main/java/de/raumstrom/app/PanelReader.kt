package de.raumstrom.app

import ai.onnxruntime.OnnxTensor
import ai.onnxruntime.OrtEnvironment
import ai.onnxruntime.OrtLoggingLevel
import ai.onnxruntime.OrtSession
import org.json.JSONArray
import org.json.JSONObject
import java.nio.ByteBuffer
import java.nio.ByteOrder
import java.nio.FloatBuffer
import kotlin.math.abs
import kotlin.math.ceil
import kotlin.math.hypot
import kotlin.math.max
import kotlin.math.min
import kotlin.math.roundToInt

/** Ein Bild als 0xRRGGBB je Punkt. */
class Rgb(val w: Int, val h: Int, val px: IntArray)
/** Ein gelesener Aufdruck. q: Ecken links oben, rechts oben, rechts unten, links unten als x, y im Bild. */
class Token(val text: String, val sure: Float, val q: FloatArray)

/**
 * Liest die Aufdrucke in einem Foto des Verteilers, komplett auf dem Gerät. Modelle: PP-OCRv5 mobile (PaddleOCR, Apache 2.0), umgebaut mit tools/ocr_umbauen.py.
 * Was die Texte bedeuten und wie die Geräte sitzen, entscheidet web/src/verteilerfoto.js.
 */
class PanelReader(det: ByteArray, rec: ByteArray, chars: String, threads: Int = 4) : AutoCloseable {
    private val env = OrtEnvironment.getEnvironment()
    private fun open(b: ByteArray, threads: Int) = OrtSession.SessionOptions().use { it.setIntraOpNumThreads(threads); it.setSessionLogLevel(OrtLoggingLevel.ORT_LOGGING_LEVEL_ERROR); env.createSession(b, it) }
    private val finder = open(det, threads); private val reader = open(rec, threads)
    private val signs = listOf("") + chars.split("\n") + " "

    /** Vier überlappende Ausschnitte, weil die Schrift auf den Geräten im ganzen Bild zu klein wäre. stop bricht zwischen den Schritten ab. */
    fun read(im: Rgb, stop: () -> Boolean = { false }): List<Token> {
        val up = if (max(im.w, im.h) < 1000) 2f else 1f; val tw = im.w / (2 - LAP); val th = im.h / (2 - LAP); val all = mutableListOf<Token>()
        for (a in 0..1) for (b in 0..1) {
            val x0 = (b * tw * (1 - LAP)).toInt(); val y0 = (a * th * (1 - LAP)).toInt(); val x1 = min(im.w, (x0 + tw + 1).toInt()); val y1 = min(im.h, (y0 + th + 1).toInt())
            for (q in find(im, x0, y0, x1 - x0, y1 - y0, up)) {
                if (stop()) return emptyList()
                if (dist(q, 0, 3) > dist(q, 0, 1) * 1.8f) continue // senkrechte Schrift
                read(im, q)?.let { if (it.sure > .5f) all += it }
            }
        }
        // Was in zwei Ausschnitten vorkommt, nur einmal: der längste sichere Text gewinnt
        val keep = mutableListOf<Token>()
        for (t in all.sortedByDescending { it.sure * it.text.length }) {
            val cx = mean(t.q, 0); val cy = mean(t.q, 1)
            if (keep.none { k -> abs(mean(k.q, 1) - cy) < dist(k.q, 0, 3) * .6f && cx > min(k.q[0], k.q[6]) && cx < max(k.q[2], k.q[4]) }) keep += t
        }
        return keep
    }

    /** Textstellen in einem Ausschnitt, als geordnete Vierecke im ganzen Bild. */
    private fun find(im: Rgb, x0: Int, y0: Int, cw: Int, ch: Int, up: Float): List<FloatArray> {
        val k = min(1.5f * up, SIDE / max(cw, ch)); val w = max(32, (cw * k / 32).roundToInt() * 32); val h = max(32, (ch * k / 32).roundToInt() * 32)
        val x = buffer(3 * w * h); val rgb = scale(im, x0, y0, cw, ch, w, h)
        for (c in 0..2) for (i in 0 until w * h) x.put(c * w * h + i, (rgb[i * 3 + 2 - c] / 255f - MEAN[c]) / STD[c]) // das Modell erwartet Blau zuerst
        val p = run(finder, x, longArrayOf(1, 3, h.toLong(), w.toLong())).first; val seen = BooleanArray(w * h); val out = mutableListOf<FloatArray>(); val todo = IntArray(w * h)
        for (s in 0 until w * h) {
            if (seen[s] || p[s] <= .3f) continue
            var n = 0; var at = 0; var sum = 0f; todo[n++] = s; seen[s] = true
            while (at < n) {
                val i = todo[at++]; sum += p[i]; val ix = i % w; val iy = i / w
                for (dy in -1..1) for (dx in -1..1) { val nx = ix + dx; val ny = iy + dy; if (nx in 0 until w && ny in 0 until h) { val j = ny * w + nx; if (!seen[j] && p[j] > .3f) { seen[j] = true; todo[n++] = j } } }
            }
            if (n < 4 || sum / n < .5f) continue
            val r = box(todo, n, w) ?: continue
            for (i in 0..3) { r[i * 2] = x0 + (r[i * 2] + .5f) * cw / w - .5f; r[i * 2 + 1] = y0 + (r[i * 2 + 1] + .5f) * ch / h - .5f }
            out += r
        }
        return out
    }

    private fun read(im: Rgb, q: FloatArray): Token? {
        val bw = max(dist(q, 0, 1), 1f); val bh = max(dist(q, 0, 3), 1f); val w = (48 * bw / bh).roundToInt().coerceIn(16, 1200); val full = max(48, w)
        val x = buffer(3 * 48 * full); val n = (bh / 48).roundToInt().coerceIn(1, 4)
        for (v in 0 until 48) for (u in 0 until full) {
            var r = 0f; var g = 0f; var b = 0f
            for (j in 0 until n) for (i in 0 until n) {
                val s = (min(u, w - 1) + (i + .5f) / n) / w; val t = (v + (j + .5f) / n) / 48
                val fx = (q[0] + (q[2] - q[0]) * s + (q[6] - q[0]) * t).coerceIn(0f, im.w - 1f); val fy = (q[1] + (q[3] - q[1]) * s + (q[7] - q[1]) * t).coerceIn(0f, im.h - 1f)
                val ix = min(fx.toInt(), max(0, im.w - 2)); val iy = min(fy.toInt(), max(0, im.h - 2)); val ax = fx - ix; val ay = fy - iy; val dx = if (im.w > 1) 1 else 0; val dy = if (im.h > 1) im.w else 0; val o = iy * im.w + ix
                fun add(c: Int, k: Float) { r += (c shr 16 and 255) * k; g += (c shr 8 and 255) * k; b += (c and 255) * k }
                add(im.px[o], (1 - ax) * (1 - ay)); add(im.px[o + dx], ax * (1 - ay)); add(im.px[o + dy], (1 - ax) * ay); add(im.px[o + dx + dy], ax * ay)
            }
            val m = n * n * 127.5f; val i = v * full + u; val c = 48 * full; x.put(i, b / m - 1); x.put(c + i, g / m - 1); x.put(2 * c + i, r / m - 1)
        }
        val (o, dim) = run(reader, x, longArrayOf(1, 3, 48, full.toLong())); val steps = dim[1].toInt(); val cs = dim[2].toInt()
        val text = StringBuilder(); var sum = 0f; var cnt = 0; var last = 0
        for (s in 0 until steps) {
            var best = 0; for (c in 1 until cs) if (o[s * cs + c] > o[s * cs + best]) best = c
            if (best != 0 && best != last) { text.append(signs.getOrElse(best) { "" }); sum += o[s * cs + best]; cnt++ }
            last = best
        }
        return if (text.isBlank()) null else Token(text.toString(), sum / cnt, q)
    }

    private fun run(s: OrtSession, x: FloatBuffer, shape: LongArray): Pair<FloatArray, LongArray> = OnnxTensor.createTensor(env, x, shape).use { t ->
        s.run(mapOf(s.inputNames.first() to t)).use { r -> val o = r[0] as OnnxTensor; val b = o.floatBuffer; FloatArray(b.remaining()).also { b.get(it) } to o.info.shape }
    }
    override fun close() { finder.close(); reader.close() }

    companion object {
        fun json(l: List<Token>) = JSONArray(l.map { t -> JSONObject().put("t", t.text).put("c", (t.sure * 100).roundToInt() / 100.0).put("q", JSONArray((0..3).map { JSONArray(listOf(t.q[it * 2].roundToInt(), t.q[it * 2 + 1].roundToInt())) })) })

        private const val LAP = .12f; private const val SIDE = 1280f
        private val MEAN = floatArrayOf(.485f, .456f, .406f); private val STD = floatArrayOf(.229f, .224f, .225f)
        private fun buffer(n: Int): FloatBuffer = ByteBuffer.allocateDirect(n * 4).order(ByteOrder.nativeOrder()).asFloatBuffer()
        private fun dist(q: FloatArray, a: Int, b: Int) = hypot(q[a * 2] - q[b * 2], q[a * 2 + 1] - q[b * 2 + 1])
        private fun mean(q: FloatArray, o: Int) = (q[o] + q[o + 2] + q[o + 4] + q[o + 6]) / 4

        /** Gewichte je Zielpunkt: beim Verkleinern Flächenmittel, beim Vergrößern linear. */
        private fun weights(from: Int, to: Int) = Array(to) { d ->
            val k = from.toFloat() / to
            if (k > 1) { val a = d * k; val e = min(from.toFloat(), a + k); val i0 = a.toInt(); val i1 = min(from, ceil(e).toInt()); i0 to FloatArray(i1 - i0) { (min(e, i0 + it + 1f) - max(a, (i0 + it).toFloat())) / (e - a) } }
            else { val c = ((d + .5f) * k - .5f).coerceIn(0f, from - 1f); val i = min(c.toInt(), max(0, from - 2)); if (from == 1) 0 to floatArrayOf(1f) else i to floatArrayOf(1 - (c - i), c - i) }
        }
        /** Ausschnitt auf w×h bringen, Ergebnis R, G, B je Punkt von 0 bis 255. */
        internal fun scale(im: Rgb, x0: Int, y0: Int, cw: Int, ch: Int, w: Int, h: Int): FloatArray {
            val wx = weights(cw, w); val wy = weights(ch, h); val out = FloatArray(w * h * 3); val rows = arrayOfNulls<FloatArray>(ch)
            for (y in 0 until h) {
                val (r0, ky) = wy[y]; for (r in max(0, r0 - 2) until r0) rows[r] = null; if (r0 > 2 && y > 0) for (r in wy[y - 1].first until r0) rows[r] = null
                for (j in ky.indices) {
                    val row = rows[r0 + j] ?: FloatArray(w * 3).also { t ->
                        val o = (y0 + r0 + j) * im.w + x0
                        for (x in 0 until w) { val (c0, kx) = wx[x]; var r = 0f; var g = 0f; var b = 0f; for (i in kx.indices) { val c = im.px[o + c0 + i]; val f = kx[i]; r += (c shr 16 and 255) * f; g += (c shr 8 and 255) * f; b += (c and 255) * f }; t[x * 3] = r; t[x * 3 + 1] = g; t[x * 3 + 2] = b }
                        rows[r0 + j] = t
                    }
                    val f = ky[j]; val o = y * w * 3; for (i in 0 until w * 3) out[o + i] += row[i] * f
                }
            }
            return out
        }

        /** Kleinstes umschließendes Rechteck der Punkte (auch schräg), um den Rand vergrößert, den das Modell beim Lernen weggelassen hat. null: zu schmal. */
        internal fun box(ids: IntArray, n: Int, w: Int): FloatArray? {
            val lo = HashMap<Int, Int>(); val hi = HashMap<Int, Int>() // je Zeile reichen der erste und der letzte Punkt
            for (i in 0 until n) { val x = ids[i] % w; val y = ids[i] / w; lo[y] = min(lo[y] ?: x, x); hi[y] = max(hi[y] ?: x, x) }
            val pts = lo.keys.flatMap { y -> listOf(lo[y]!! to y, hi[y]!! to y) }.distinct().sortedWith(compareBy({ it.first }, { it.second }))
            fun half(l: List<Pair<Int, Int>>): MutableList<Pair<Int, Int>> { val s = mutableListOf<Pair<Int, Int>>(); for (p in l) { while (s.size > 1) { val a = s[s.size - 2]; val b = s.last(); if ((b.first - a.first) * (p.second - a.second) - (b.second - a.second) * (p.first - a.first) > 0) break; s.removeAt(s.size - 1) }; s += p }; s.removeAt(s.size - 1); return s }
            if (pts.size < 3) return null
            val hull = half(pts) + half(pts.reversed()); var best = Float.MAX_VALUE; var r: FloatArray? = null
            for (i in hull.indices) {
                val a = hull[i]; val b = hull[(i + 1) % hull.size]; val l = hypot((b.first - a.first).toFloat(), (b.second - a.second).toFloat()); if (l == 0f) continue
                val ux = (b.first - a.first) / l; val uy = (b.second - a.second) / l; var u0 = Float.MAX_VALUE; var u1 = -u0; var v0 = u0; var v1 = -u0
                for (p in hull) { val u = p.first * ux + p.second * uy; val v = -p.first * uy + p.second * ux; u0 = min(u0, u); u1 = max(u1, u); v0 = min(v0, v); v1 = max(v1, v) }
                val area = (u1 - u0) * (v1 - v0); if (area >= best) continue
                best = area; r = floatArrayOf(ux, uy, u0, u1, v0, v1)
            }
            val (ux, uy) = r ?: return null; val a = r[3] - r[2]; val b = r[5] - r[4]; if (min(a, b) < 3) return null
            val d = a * b * 1.6f / (2 * (a + b)); val u0 = r[2] - d; val u1 = r[3] + d; val v0 = r[4] - d; val v1 = r[5] + d
            val c = listOf(u0 to v0, u1 to v0, u1 to v1, u0 to v1).map { (u, v) -> floatArrayOf(u * ux - v * uy, u * uy + v * ux) }.sortedBy { it[0] }
            val left = c.take(2).sortedBy { it[1] }; val right = c.drop(2).sortedBy { it[1] }
            return left[0] + right[0] + right[1] + left[1]
        }
    }
}
