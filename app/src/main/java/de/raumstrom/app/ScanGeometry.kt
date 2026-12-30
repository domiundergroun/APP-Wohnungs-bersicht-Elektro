package de.raumstrom.app

import org.json.JSONArray
import org.json.JSONObject
import kotlin.math.abs
import kotlin.math.hypot
import kotlin.math.max
import kotlin.math.min
import kotlin.math.roundToInt

/** Reine Rechenlogik des Raum-Scans in Metern. Boden ist y = 0, y zeigt nach oben. Ohne Android- und ARCore-Klassen, damit testbar. */
data class V3(val x: Float, val y: Float, val z: Float) {
    operator fun plus(o: V3) = V3(x + o.x, y + o.y, z + o.z)
    operator fun times(k: Float) = V3(x * k, y * k, z * k)
}
data class P2(val x: Float, val z: Float) { fun dist(o: P2) = hypot(x - o.x, z - o.z) }
data class Ray(val o: V3, val d: V3)
/** Von ARCore erkannte Wand als Gerade auf dem Boden: Punkt und waagerechte Normale. */
data class WallLine(val p: P2, val nx: Float, val nz: Float)
data class WallHit(val edge: Int, val off: Float, val y: Float, val p: V3)
data class Opening(val type: String, val edge: Int, val off: Float, val w: Float, val h: Float, val sill: Float)
data class Device(val type: String, val edge: Int?, val off: Float, val y: Float, val p: P2)

class ScanGeometry {
    enum class Step { CORNERS, HEIGHT, OBJECTS }

    var step = Step.CORNERS
    val corners = mutableListOf<P2>()
    var height = 0f
    val openings = mutableListOf<Opening>()
    val devices = mutableListOf<Device>()
    var pendingHit: WallHit? = null
    private val order = mutableListOf<Any>()

    fun floorHit(r: Ray): P2? {
        if (r.d.y > -0.03f || r.o.y <= 0f) return null
        val t = -r.o.y / r.d.y
        return P2(r.o.x + r.d.x * t, r.o.z + r.d.z * t).takeIf { hypot(r.d.x * t, r.d.z * t) < 12f }
    }

    /** Nächster sinnvoller Eckpunkt: Schnitt zweier erkannter Wände, sonst rechtwinklig zur letzten Wand, sonst frei. */
    fun snapCorner(p: P2, walls: List<WallLine>): Pair<P2, Boolean> {
        var best: P2? = null
        for (i in walls.indices) for (j in i + 1 until walls.size) {
            val a = walls[i]; val b = walls[j]; val det = a.nx * b.nz - a.nz * b.nx
            if (abs(det) < 0.5f) continue
            val ca = a.nx * a.p.x + a.nz * a.p.z; val cb = b.nx * b.p.x + b.nz * b.p.z
            val q = P2((ca * b.nz - cb * a.nz) / det, (a.nx * cb - b.nx * ca) / det)
            if (q.dist(p) < 0.15f && (best == null || q.dist(p) < best.dist(p))) best = q
        }
        if (best != null) return best to true
        if (corners.size >= 2) {
            val a = corners[corners.size - 2]; val b = corners.last(); val l = a.dist(b)
            val dx = (b.x - a.x) / l; val dz = (b.z - a.z) / l
            val along = (p.x - b.x) * dx + (p.z - b.z) * dz; val side = -(p.x - b.x) * dz + (p.z - b.z) * dx
            if (abs(along) < abs(side) * 0.07f) return P2(b.x - dz * side, b.z + dx * side) to true
        }
        return p to false
    }

    fun canClose(p: P2) = corners.size >= 3 && p.dist(corners[0]) < 0.25f

    /** Fügt eine Ecke an oder schließt den Raum. Liefert eine Fehlermeldung oder null. */
    fun addCorner(p: P2): String? {
        if (canClose(p)) return close()
        if (corners.isNotEmpty() && p.dist(corners.last()) < 0.08f) return "Diese Ecke ist schon gesetzt"
        corners += p; return null
    }
    fun close(): String? {
        if (corners.size < 3) return "Es fehlen noch Ecken"
        if (crosses()) return "Die Wände überkreuzen sich. Bitte die letzte Ecke zurücknehmen"
        step = Step.HEIGHT; return null
    }
    private fun crosses(): Boolean {
        val n = corners.size
        fun s(a: P2, b: P2, c: P2) = (b.x - a.x) * (c.z - a.z) - (b.z - a.z) * (c.x - a.x) > 0
        for (i in 0 until n) for (j in i + 2 until n) {
            if (i == 0 && j == n - 1) continue
            val a = corners[i]; val b = corners[(i + 1) % n]; val c = corners[j]; val d = corners[(j + 1) % n]
            if (s(a, b, c) != s(a, b, d) && s(c, d, a) != s(c, d, b)) return true
        }
        return false
    }

    fun len(e: Int) = corners[e].dist(corners[(e + 1) % corners.size])
    fun at(e: Int, off: Float, y: Float): V3 {
        val a = corners[e]; val b = corners[(e + 1) % corners.size]; val k = off / len(e)
        return V3(a.x + (b.x - a.x) * k, y, a.z + (b.z - a.z) * k)
    }

    /** Erste Wand, die der Blickstrahl trifft (bis zur Höhe top). */
    fun wallHit(r: Ray, top: Float): WallHit? {
        var best: WallHit? = null; var bt = Float.MAX_VALUE
        for (i in corners.indices) {
            val a = corners[i]; val b = corners[(i + 1) % corners.size]; val l = a.dist(b); if (l < 0.02f) continue
            val dx = (b.x - a.x) / l; val dz = (b.z - a.z) / l
            val den = r.d.x * -dz + r.d.z * dx; if (abs(den) < 1e-4f) continue
            val t = ((a.x - r.o.x) * -dz + (a.z - r.o.z) * dx) / den; if (t < 0.05f || t >= bt) continue
            val p = r.o + r.d * t; val off = (p.x - a.x) * dx + (p.z - a.z) * dz
            if (off < -0.02f || off > l + 0.02f || p.y < -0.15f || p.y > top + 0.15f) continue
            bt = t; best = WallHit(i, off.coerceIn(0f, l), p.y.coerceIn(0f, top), p)
        }
        return best
    }
    fun ceilingHit(r: Ray): P2? {
        if (r.d.y < 0.05f) return null
        val t = (height - r.o.y) / r.d.y; if (t < 0) return null
        return P2(r.o.x + r.d.x * t, r.o.z + r.d.z * t).takeIf(::inside)
    }
    fun inside(p: P2): Boolean {
        var c = false; var j = corners.size - 1
        for (i in corners.indices) { val a = corners[i]; val b = corners[j]; if ((a.z > p.z) != (b.z > p.z) && p.x < (b.x - a.x) * (p.z - a.z) / (b.z - a.z) + a.x) c = !c; j = i }
        return c
    }

    /** Öffnungen brauchen zwei Punkte: eine untere und die gegenüberliegende obere Ecke. */
    fun markOpening(type: String, hit: WallHit): String? {
        val a = pendingHit
        if (a == null || a.edge != hit.edge) { pendingHit = hit; return if (a == null) null else "Andere Wand. Bitte die zweite Ecke auf derselben Wand anvisieren" }
        val w = abs(a.off - hit.off); val lo = min(a.y, hit.y); val hi = max(a.y, hit.y)
        if (w < 0.25f || hi - lo < 0.25f) return "Zu klein. Bitte die schräg gegenüberliegende Ecke anvisieren"
        val sill = if (type == "tuer" || lo < 0.12f) 0f else lo
        val o = Opening(if (type == "fenster" && w > 1.35f) (if (sill == 0f) "terrasse" else "fenster2") else type, hit.edge, (a.off + hit.off) / 2, w, hi - sill, sill)
        openings += o; order += o; pendingHit = null; return null
    }
    fun addDevice(d: Device) { devices += d; order += d }

    fun undo() {
        when (step) {
            Step.CORNERS -> corners.removeLastOrNull()
            Step.HEIGHT -> step = Step.CORNERS
            Step.OBJECTS -> if (pendingHit != null) pendingHit = null else when (val o = order.removeLastOrNull()) {
                is Opening -> openings.remove(o); is Device -> devices.remove(o); else -> { step = Step.HEIGHT; height = 0f }
            }
        }
    }

    fun toJson(): String {
        fun cm(v: Float) = (v * 1000).roundToInt() / 10.0
        return JSONObject()
            .put("pts", JSONArray(corners.map { JSONArray(listOf(cm(it.x), cm(it.z))) })).put("height", cm(height))
            .put("openings", JSONArray(openings.map { JSONObject().put("type", it.type).put("edge", it.edge).put("off", cm(it.off)).put("w", cm(it.w)).put("h", cm(it.h)).put("sill", cm(it.sill)) }))
            .put("devices", JSONArray(devices.map { d -> JSONObject().put("type", d.type).apply { if (d.edge != null) put("edge", d.edge).put("off", cm(d.off)).put("z", cm(d.y)) else put("x", cm(d.p.x)).put("y", cm(d.p.z)) } }))
            .toString()
    }
}
