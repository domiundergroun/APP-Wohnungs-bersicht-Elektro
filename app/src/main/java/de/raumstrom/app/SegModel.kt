package de.raumstrom.app

import ai.onnxruntime.OnnxTensor
import ai.onnxruntime.OrtEnvironment
import ai.onnxruntime.OrtSession
import java.nio.ByteBuffer
import java.nio.ByteOrder

/** PP-MobileSeg (Apache 2.0, trainiert auf ADE20K), läuft komplett auf dem Gerät. Die 150 Klassen sind im Modell zu 6 Gruppen zusammengefasst. */
class SegModel(bytes: ByteArray, threads: Int = 4) : AutoCloseable {
    private val env = OrtEnvironment.getEnvironment()
    private val session = env.createSession(bytes, OrtSession.SessionOptions().apply { setIntraOpNumThreads(threads) })
    private val buf = ByteBuffer.allocateDirect(3 * N * N * 4).order(ByteOrder.nativeOrder()).asFloatBuffer()

    /** rgb liefert 0xRRGGBB an einer Stelle des Sensorbilds. */
    fun run(cam: Cam, rgb: (Float, Float) -> Int): ProbMap {
        val n2 = N * N
        for (y in 0 until N) for (x in 0 until N) {
            var r = 0; var g = 0; var b = 0
            for (k in 0..1) { val s = (x + .25f + .5f * k) / N; val t = (y + .25f + .5f * k) / N; val c = rgb(cam.sensorU(s, t), cam.sensorV(s, t)); r += c shr 16 and 255; g += c shr 8 and 255; b += c and 255 }
            val i = y * N + x; buf.put(i, (r / 510f - .485f) / .229f); buf.put(n2 + i, (g / 510f - .456f) / .224f); buf.put(2 * n2 + i, (b / 510f - .406f) / .225f)
        }
        buf.rewind()
        OnnxTensor.createTensor(env, buf, longArrayOf(1, 3, N.toLong(), N.toLong())).use { t -> session.run(mapOf("x" to t)).use { o -> val f = (o[0] as OnnxTensor).floatBuffer; return ProbMap(256, FloatArray(f.remaining()).also { f.get(it) }) } }
    }
    override fun close() = session.close()
    companion object { const val N = 512 }
}
