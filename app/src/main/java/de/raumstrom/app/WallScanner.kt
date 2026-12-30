package de.raumstrom.app

import android.content.Context
import android.media.Image
import com.google.ar.core.Camera
import com.google.ar.core.CameraIntrinsics
import com.google.ar.core.Frame
import com.google.ar.core.Pose
import com.google.ar.core.exceptions.NotYetAvailableException
import java.util.concurrent.Executors
import java.util.concurrent.RejectedExecutionException
import java.util.concurrent.atomic.AtomicBoolean
import kotlin.math.abs
import kotlin.math.acos
import kotlin.math.sqrt

/** Nimmt beim Abfilmen Kamerabilder entgegen und wertet sie in einem eigenen Thread aus. Es verlässt kein Bild das Gerät. */
class WallScanner(ctx: Context) : AutoCloseable {
    private val app = ctx.applicationContext
    private val pool = Executors.newSingleThreadExecutor { Thread(it, "wandscan").apply { priority = Thread.NORM_PRIORITY - 1 } }
    private val busy = AtomicBoolean(false)
    private var model: SegModel? = null // nur im Auswerte-Thread
    @Volatile private var detector: OpeningDetector? = null
    @Volatile var found: List<Found> = emptyList(); private set
    @Volatile var coverage = FloatArray(0); private set
    @Volatile var frames = 0; private set
    @Volatile var failed = false; private set
    @Volatile var tooFast = false; private set
    private var last = 0L
    private class Seen(val time: Long, val pose: Pose)
    private val history = ArrayDeque<Seen>()

    /** Modell schon beim Messen der Raumhöhe laden, damit das Abfilmen sofort beginnt. */
    fun warmUp() = run { if (model == null && !failed) model = SegModel(app.assets.open("modell/openings.onnx").use { it.readBytes() }, Runtime.getRuntime().availableProcessors().coerceIn(2, 4)) }
    fun start(corners: List<P2>, height: Float) { found = emptyList(); coverage = FloatArray(corners.size); frames = 0; detector = OpeningDetector(corners.toList(), height); warmUp() }
    fun stop() { detector = null }

    private fun run(f: () -> Unit) { try { pool.execute { try { f() } catch (_: Throwable) { failed = true } } } catch (_: RejectedExecutionException) { /* wird gerade beendet */ } }

    /** GL-Thread: Bild kopieren und weiterreichen, wenn der Auswerte-Thread frei ist und die Kamera ruhig genug ist. */
    fun offer(frame: Frame, cam: Camera, base: Pose) {
        val det = detector ?: return; if (failed) return
        val prev = history.lastOrNull(); val now = Seen(frame.timestamp, cam.pose); history.addLast(now); while (history.size > 12) history.removeFirst()
        val speed = if (prev != null && now.time > prev.time) turn(prev.pose, now.pose) / ((now.time - prev.time) / 1e9f) else 0f; tooFast = speed > .6f
        if (tooFast || frame.timestamp - last < 180_000_000L || !busy.compareAndSet(false, true)) return
        var given = false
        try {
            val shot = frame.acquireCameraImage().use { copy(it) }
            val p = base.inverse().compose(cam.pose); val x = p.xAxis; val y = p.yAxis; val z = p.zAxis; val i = cam.imageIntrinsics; val f = i.focalLength; val c = i.principalPoint
            // ARCore: x rechts, y oben, z nach hinten im ausgelesenen Bild → Bildkoordinaten: y unten, z nach vorn
            val k = Cam(shot.w, shot.h, f[0], f[1], c[0], c[1], floatArrayOf(x[0], -y[0], -z[0], x[1], -y[1], -z[1], x[2], -y[2], -z[2]), V3(p.tx(), p.ty(), p.tz()))
            val depth = depth(frame, cam.pose, cam.textureIntrinsics); last = frame.timestamp; given = true
            run {
                try {
                    val m = model ?: return@run; val prob = m.run(k, shot::rgb); if (detector !== det) return@run
                    det.add(k, prob, if (speed < .3f) shot.luma() else null, depth) // Kanten nur aus ruhigen Bildern messen, verwischte machen sie ungenau
                    if (det.frames % 3 == 1) { found = det.detect(); coverage = FloatArray(coverage.size) { det.coverage(it) } }
                    frames = det.frames
                } finally { busy.set(false) }
            }
        } catch (_: NotYetAvailableException) { } finally { if (!given) busy.set(false) }
    }
    /** Letzter Stand nach allen Bildern, für das Übernehmen. */
    fun finish(done: (List<Found>) -> Unit) = run { val d = detector; done(try { d?.detect() ?: found } catch (_: Throwable) { found }) }
    override fun close() { detector = null; run { model?.close(); model = null }; pool.shutdown() }

    private fun turn(a: Pose, b: Pose): Float { val p = a.rotationQuaternion; val q = b.rotationQuaternion; var d = 0f; for (i in 0..3) d += p[i] * q[i]; return 2 * acos(abs(d).coerceAtMost(1f)) }

    private fun depth(frame: Frame, pose: Pose, tex: CameraIntrinsics): DepthMap? = try {
        frame.acquireRawDepthImage16Bits().use { d ->
            // Rohe Tiefe kann ein paar Bilder älter sein; nur nehmen, wenn sich die Kamera seitdem kaum bewegt hat
            val at = if (d.timestamp == frame.timestamp) pose else history.firstOrNull { it.time == d.timestamp }?.pose
            if (at == null || turn(at, pose) > .02f || dist(at, pose) > .02f) null else frame.acquireRawDepthConfidenceImage().use { c ->
                val w = d.width; val h = d.height; val o = FloatArray(w * h); val p = d.planes[0]; val q = c.planes[0]; val s = p.buffer.order(java.nio.ByteOrder.nativeOrder()); val t = q.buffer
                for (y in 0 until h) for (x in 0 until w) if (t.get(y * q.rowStride + x * q.pixelStride).toInt() and 255 > 110) o[y * w + x] = (s.getShort(y * p.rowStride + x * p.pixelStride).toInt() and 0xffff) / 1000f
                val kx = w.toFloat() / tex.imageDimensions[0]; val ky = h.toFloat() / tex.imageDimensions[1]; val f = tex.focalLength; val e = tex.principalPoint
                DepthMap(w, h, f[0] * kx, f[1] * ky, e[0] * kx, e[1] * ky, o)
            }
        }
    } catch (_: Exception) { null } // Gerät ohne Tiefenmessung oder noch keine Daten
    private fun dist(a: Pose, b: Pose): Float { val x = a.tx() - b.tx(); val y = a.ty() - b.ty(); val z = a.tz() - b.tz(); return sqrt(x * x + y * y + z * z) }

    private fun copy(i: Image): Shot {
        val w = i.width; val h = i.height; val y = ByteArray(w * h); val p = i.planes; val b = p[0].buffer; val rs = p[0].rowStride
        for (r in 0 until h) { b.position(r * rs); b.get(y, r * w, w) }
        fun chroma(k: Int): ByteArray { val o = ByteArray((w / 2) * (h / 2)); val s = p[k].buffer; val a = p[k].rowStride; val c = p[k].pixelStride; val line = ByteArray((w / 2 - 1) * c + 1)
            for (r in 0 until h / 2) { s.position(r * a); s.get(line); for (x in 0 until w / 2) o[r * (w / 2) + x] = line[x * c] }; return o }
        return Shot(w, h, y, chroma(1), chroma(2))
    }
    /** Kopie eines YUV-Bilds. */
    class Shot(val w: Int, val h: Int, private val y: ByteArray, private val u: ByteArray, private val v: ByteArray) {
        fun rgb(a: Float, b: Float): Int {
            val i = a.toInt().coerceIn(0, w - 1); val j = b.toInt().coerceIn(0, h - 1); val c = minOf(j / 2, h / 2 - 1) * (w / 2) + minOf(i / 2, w / 2 - 1)
            val l = (y[j * w + i].toInt() and 255).toFloat(); val p = (u[c].toInt() and 255) - 128; val q = (v[c].toInt() and 255) - 128
            val r = (l + 1.402f * q).toInt().coerceIn(0, 255); val g = (l - .344f * p - .714f * q).toInt().coerceIn(0, 255); val s = (l + 1.772f * p).toInt().coerceIn(0, 255)
            return (r shl 16) or (g shl 8) or s
        }
        /** Helligkeit, große Bilder gemittelt auf halbe Größe: weniger Rauschen, immer noch feiner als das Wandraster. */
        fun luma(): Luma {
            if (w < 1000) return Luma(w, h, y); val a = w / 2; val b = h / 2; val o = ByteArray(a * b)
            for (j in 0 until b) for (i in 0 until a) { val k = 2 * j * w + 2 * i; o[j * a + i] = (((y[k].toInt() and 255) + (y[k + 1].toInt() and 255) + (y[k + w].toInt() and 255) + (y[k + w + 1].toInt() and 255) + 2) / 4).toByte() }
            return Luma(a, b, o)
        }
    }
}
