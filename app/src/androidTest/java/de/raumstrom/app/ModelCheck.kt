package de.raumstrom.app

import android.app.Instrumentation
import android.os.Bundle

/** Prüft auf einem Gerät oder im Emulator, ob das Erkennungsmodell rechnet und der Schlüsselspeicher arbeitet: `am instrument -w de.raumstrom.app.test/de.raumstrom.app.ModelCheck`.
 * Mit `-e server https://10.0.2.2:PORT -e passwort STARTPASSWORT` stattdessen die Verbindung zu einem frischen Raumader-Server.
 * Mit `-e update SHA256` die Prüfung einer schon nach cache/update/Raumader.apk gelegten APK bis zum Installationsfenster von Android.
 * Mit `-e foto NAME` die Auswertung eines schon nach cache/NAME gelegten Verteilerfotos, wie nach einer Aufnahme mit der Kamera. */
class ModelCheck : Instrumentation() {
    private var args = Bundle()
    override fun onCreate(arguments: Bundle?) { super.onCreate(arguments); args = arguments ?: args; start() }
    override fun onStart() {
        val out = Bundle()
        args.getString("server")?.let { try { out.putString("netz", net(it, args.getString("passwort")!!)) } catch (e: Throwable) { out.putString("netzfehler", e.stackTraceToString().take(1500)) }; return finish(0, out) }
        args.getString("update")?.let { try { out.putString("update", update(it)) } catch (e: Throwable) { out.putString("updatefehler", e.stackTraceToString().take(1500)) }; return finish(0, out) }
        args.getString("foto")?.let { try { out.putString("foto", photo(it)) } catch (e: Throwable) { out.putString("fotofehler", e.stackTraceToString().take(1500)) }; return finish(0, out) }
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

    private fun photo(name: String): String {
        val t0 = System.nanoTime()
        fun asset(n: String): ByteArray = targetContext.assets.open("modell/$n").use { it.readBytes() }
        fun at(s: String) { android.util.Log.i("ModelCheck", "$s nach ${(System.nanoTime() - t0) / 1000000} ms") }
        at("Start")
        val im = Photo.load(targetContext, null, java.io.File(targetContext.cacheDir, name)); at("Foto ${im.rgb.w}x${im.rgb.h}, Vorschau ${im.small.size} Byte")
        val t = PanelReader(asset("ocr_det.onnx"), asset("ocr_rec.onnx"), String(asset("ocr_zeichen.txt")), Runtime.getRuntime().availableProcessors().coerceIn(1, 4)).use { at("Modelle geladen"); it.read(im.rgb) { at("Textstelle"); false } }
        return "${im.rgb.w}x${im.rgb.h}, ${(System.nanoTime() - t0) / 1000000} ms: ${t.map { it.text }.sorted()}"
    }

    /** Activity ohne Oberfläche, weil die WebView in manchen Emulatoren abstürzt. */
    class Bare : android.app.Activity() {
        override fun startActivity(i: android.content.Intent) = baseContext.startActivity(i.addFlags(android.content.Intent.FLAG_ACTIVITY_NEW_TASK))
        override fun startActivityForResult(i: android.content.Intent, code: Int) = startActivity(i)
    }
    private fun update(sum: String): String {
        val told = java.util.concurrent.LinkedBlockingQueue<org.json.JSONObject>(); lateinit var u: Updater
        runOnMainSync { u = Updater(newActivity(Bare::class.java, targetContext, null, targetContext.applicationContext as android.app.Application, android.content.Intent().setClassName(targetContext, "de.raumstrom.app.MainActivity"), android.content.pm.ActivityInfo(), "", null, null, null) as Bare) { told.add(it) } }
        val url = "https://github.com/domiundergroun/x/raw/download/Raumader-9.9.apk"; val seen = mutableListOf<String>()
        u.start(url.replace("domiundergroun", "fremd"), sum); u.start(url, ""); repeat(2) { seen += told.poll(5, java.util.concurrent.TimeUnit.SECONDS)?.optString("error") ?: "nichts" }; check(seen.all { "nicht erlaubt" in it }) { seen }
        u.start(url, sum); val r = told.poll(240, java.util.concurrent.TimeUnit.SECONDS); if (r != null && "bestätigen" in r.optString("state")) Thread.sleep(150_000) // so lange liest der Installer die Datei aus der App
        return "$r"
    }

    /** Der Weg der ersten Anmeldung mit der Verschlüsselung dieses Geräts: Schlüssel sehen, merken, nur noch diesen annehmen. */
    private fun net(url: String, start: String): String {
        val h = Http(); val json = mapOf("Content-Type" to "application/json"); fun body(vararg p: Pair<String, Any>) = org.json.JSONObject(p.toMap()).toString().toByteArray()
        val p = h.probe("1", "$url/api/info?n=${"0".repeat(32)}"); check(p.status == 200 && !p.trusted && p.pin == org.json.JSONObject(p.body).getString("pin")) { "Auskunft ${p.status} ${p.pin} ${p.body}" }
        check(runCatching { h.call("2", "GET", "$url/api/info", json, "", 9000) }.exceptionOrNull() is javax.net.ssl.SSLException) { "ohne pin angenommen" }
        check(runCatching { h.call("3", "GET", "$url/api/info", json, "00" + p.pin.drop(2), 9000) }.exceptionOrNull() is Http.WrongPin) { "falscher pin angenommen" }
        val l = h.call("4", "POST", "$url/api/login", json, p.pin, 30000, body("user" to "admin", "password" to start, "device" to "Test")); check(l.status == 200 && "\"mustChange\":true" in l.body) { l.body }
        val auth = json + ("Authorization" to "Bearer ${org.json.JSONObject(l.body).getString("token")}"); fun go(id: String, m: String, path: String, b: ByteArray? = null) = h.call(id, m, "$url/api$path", auth, p.pin, 60000, b)
        check(go("5", "GET", "/projects").status == 403); check(go("6", "POST", "/password", body("old" to start, "password" to "vier blaue Rohre 77")).status == 200)
        val u = org.json.JSONObject(go("7", "POST", "/admin/users", body("user" to "anna", "name" to "Anna Größe", "password" to "abcd-efgh-jkmn-pqrs")).body).getString("id"); check(go("8", "PATCH", "/admin/users/$u", body("name" to "Änne")).status == 200); check("Änne" in go("9", "GET", "/admin/users").body); check(go("10", "DELETE", "/admin/users/$u").status == 200)
        val f = java.io.File(targetContext.cacheDir, "b.rmb"); check(go("11", "POST", "/admin/backup/run", body()).status == 200); val n = org.json.JSONObject(go("12", "GET", "/admin/backup").body).getJSONArray("files").getJSONObject(0).getString("name")
        check(h.call("13", "GET", "$url/api/admin/backup/files/$n", auth, p.pin, 60000, sink = { f.outputStream() }).status == 200 && f.length() > 1000)
        val r = f.inputStream().use { h.call("14", "POST", "$url/api/admin/backup/upload", auth + ("Content-Type" to "application/octet-stream") + ("X-Backup-Password" to ""), p.pin, 120000, send = it) }; check(r.status == 200 && p.pin in r.body) { "Einspielen ${r.status} ${r.body}" }
        val t0 = System.nanoTime(); kotlin.concurrent.thread { Thread.sleep(500); h.abort("15") }; val e = runCatching { h.call("15", "GET", "$url/warten", auth, p.pin, 60000) }.exceptionOrNull(); val ms = (System.nanoTime() - t0) / 1000000; f.delete()
        return "Anmeldung, PATCH, Backup laden und einspielen in Ordnung; Abbruch nach $ms ms: ${e?.javaClass?.simpleName}"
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
