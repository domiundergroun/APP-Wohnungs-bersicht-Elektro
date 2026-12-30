package de.raumstrom.app

import android.app.Instrumentation
import android.os.Bundle

/** Prüft auf einem Gerät oder im Emulator, ob das Erkennungsmodell rechnet und der Schlüsselspeicher arbeitet: `am instrument -w de.raumstrom.app.test/de.raumstrom.app.ModelCheck`. */
class ModelCheck : Instrumentation() {
    override fun onCreate(arguments: Bundle?) { super.onCreate(arguments); start() }
    override fun onStart() {
        val out = Bundle()
        try {
            check(android.system.Os.getenv("ORT_DISABLE_TELEMETRY") == "1") { "Nutzungsdaten nicht abgeschaltet" }
            val t0 = System.nanoTime(); val m = SegModel(targetContext.assets.open("modell/openings.onnx").use { it.readBytes() }); val t1 = System.nanoTime()
            val cam = Cam(640, 480, 500f, 500f, 320f, 240f, floatArrayOf(1f, 0f, 0f, 0f, -1f, 0f, 0f, 0f, -1f), V3(0f, 1.5f, 0f))
            val p = m.run(cam) { u, v -> if (u in 200f..440f && v in 100f..300f) 0xE8F2FF else 0xB9B4A8 }; val t2 = System.nanoTime(); m.close()
            val c = 128 * 256 + 128; var sum = 0f; for (g in 0..5) sum += p.g[g * 65536 + c]
            out.putString("ergebnis", "Laden ${(t1 - t0) / 1000000} ms, Bild ${(t2 - t1) / 1000000} ms, ${p.g.size} Werte, Summe $sum, Glas ${p.g[65536 + c]}, Wand ${p.g[2 * 65536 + c]}")
        } catch (e: Throwable) { out.putString("fehler", e.stackTraceToString().take(900)) }
        try { out.putString("tresor", vault()) } catch (e: Throwable) { out.putString("tresorfehler", e.stackTraceToString().take(900)) }
        // Der Sender der Bilderkennung muss draußen sein und darf auch keine Kennung oder Warteschlange anlegen
        val all = targetContext.packageManager.getPackageInfo(targetContext.packageName, android.content.pm.PackageManager.GET_PROVIDERS).providers.orEmpty().map { it.name }
        out.putString("sender", all.filter { "onnx" in it }.ifEmpty { listOf("keiner") }.joinToString()); out.putString("dateien", targetContext.dataDir.walk().filter { it.isFile && "pruefung" !in it.path }.map { it.relativeTo(targetContext.dataDir).path }.sorted().joinToString())
        finish(0, out)
    }

    /** Bestehende lesbare Projekte müssen mit dem echten Android-Schlüsselspeicher übernommen werden, auch über Neustarts der App hinweg. */
    private fun vault(): String {
        val root = java.io.File(targetContext.noBackupFilesDir, "pruefung").apply { mkdirs() }; val dir = java.io.File(root, "projects").apply { mkdirs() }; val old = java.io.File(dir, "alt.json")
        val again = old.exists(); if (!again) old.writeText("{\"name\":\"Bestand\"}")
        val t0 = System.nanoTime(); val v = Vault(root, DeviceKeys()); check(v.works) { "kein Schlüssel" }; val s = ProjectStore(dir, v); val all = s.loadAll(); val t1 = System.nanoTime()
        check(all.contains("Bestand") && s.unreadable == 0) { all }; check(v.sealed(old.readBytes())) { "nicht verschlüsselt" }
        val big = "x".repeat(2_000_000); val t2 = System.nanoTime(); check(s.save("gross", big)); val t3 = System.nanoTime(); check(ProjectStore(dir, Vault(root, DeviceKeys())).loadAll().contains(big.take(1000)))
        return "${if (again) "nach Neustart gelesen" else "übernommen"}, Schlüssel und Laden ${(t1 - t0) / 1000000} ms, 2 MB speichern ${(t3 - t2) / 1000000} ms, Dateien ${root.list()!!.sorted()}"
    }
}
