package de.raumstrom.app

import android.app.Instrumentation
import android.os.Bundle

/** Prüft auf einem Gerät oder im Emulator, ob das Erkennungsmodell lädt und rechnet: `am instrument -w de.raumstrom.app.test/de.raumstrom.app.ModelCheck`. */
class ModelCheck : Instrumentation() {
    override fun onCreate(arguments: Bundle?) { super.onCreate(arguments); start() }
    override fun onStart() {
        val out = Bundle()
        try {
            val t0 = System.nanoTime(); val m = SegModel(targetContext.assets.open("modell/openings.onnx").use { it.readBytes() }); val t1 = System.nanoTime()
            val cam = Cam(640, 480, 500f, 500f, 320f, 240f, floatArrayOf(1f, 0f, 0f, 0f, -1f, 0f, 0f, 0f, -1f), V3(0f, 1.5f, 0f))
            val p = m.run(cam) { u, v -> if (u in 200f..440f && v in 100f..300f) 0xE8F2FF else 0xB9B4A8 }; val t2 = System.nanoTime(); m.close()
            val c = 128 * 256 + 128; var sum = 0f; for (g in 0..5) sum += p.g[g * 65536 + c]
            out.putString("ergebnis", "Laden ${(t1 - t0) / 1000000} ms, Bild ${(t2 - t1) / 1000000} ms, ${p.g.size} Werte, Summe $sum, Glas ${p.g[65536 + c]}, Wand ${p.g[2 * 65536 + c]}")
        } catch (e: Throwable) { out.putString("fehler", e.stackTraceToString().take(900)) }
        finish(0, out)
    }
}
