package de.raumstrom.app

import android.Manifest
import android.annotation.SuppressLint
import android.app.Activity
import android.content.ActivityNotFoundException
import android.content.ClipData
import android.content.Intent
import android.content.pm.PackageManager
import android.graphics.Color
import android.net.Uri
import android.os.Build
import android.os.Bundle
import android.print.PrintAttributes
import android.print.PrintManager
import android.util.Base64
import android.webkit.JavascriptInterface
import android.webkit.RenderProcessGoneDetail
import android.webkit.WebResourceRequest
import android.webkit.WebResourceResponse
import android.webkit.WebView
import android.webkit.WebViewClient
import android.widget.FrameLayout
import androidx.core.content.FileProvider
import androidx.core.view.ViewCompat
import androidx.core.view.WindowCompat
import androidx.core.view.WindowInsetsCompat
import androidx.webkit.WebViewAssetLoader
import org.json.JSONObject
import java.io.File

class MainActivity : Activity() {
    private lateinit var web: WebView
    private lateinit var store: ProjectStore
    private var printView: WebView? = null
    private var pending: ((java.io.OutputStream) -> Unit)? = null // schreibt den Inhalt, sobald der Speicherort gewählt ist
    private var ready = false
    private var incoming: String? = null // Datei einer anderen App, wartet auf die Oberfläche
    private lateinit var vault: Vault
    private lateinit var photos: PhotoStore
    private val account by lazy { File(noBackupFilesDir, "account.json") }
    private val http = Http()
    private val pool = java.util.concurrent.Executors.newCachedThreadPool()
    private var transfer: ((Uri?) -> Unit)? = null // Backup laden oder hochladen: wartet auf die Dateiauswahl
    private val updater = Updater(this) { m -> runOnUiThread { if (ready) js("RS.onUpdate($m)") } }

    @SuppressLint("SetJavaScriptEnabled")
    override fun onCreate(state: Bundle?) {
        super.onCreate(state)
        vault = Vault(noBackupFilesDir, DeviceKeys()); store = ProjectStore(File(filesDir, "projects"), vault); photos = PhotoStore(File(filesDir, "fotos"), vault); updater.clean()
        // Geteilte Dateien sind unverschlüsselt: nach einer Stunde wegräumen, dann hat die Empfänger-App sie längst gelesen
        shared.listFiles()?.forEach { if (System.currentTimeMillis() - it.lastModified() > 3_600_000) it.delete() }
        if (state == null) { photo.delete(); wall.delete() }
        wallFor = state?.getString("wand"); imports.deleteRecursively()
        WindowCompat.setDecorFitsSystemWindows(window, false)
        WindowCompat.getInsetsController(window, window.decorView).apply { isAppearanceLightStatusBars = false; isAppearanceLightNavigationBars = true }
        val root = FrameLayout(this)
        val nav = android.view.View(this).apply { setBackgroundColor(Color.WHITE) }
        web = WebView(this)
        root.addView(nav, FrameLayout.LayoutParams(-1, 0, android.view.Gravity.BOTTOM)); root.addView(web, FrameLayout.LayoutParams(-1, -1))
        ViewCompat.setOnApplyWindowInsetsListener(root) { _, i ->
            val b = i.getInsets(WindowInsetsCompat.Type.systemBars() or WindowInsetsCompat.Type.displayCutout())
            val ime = i.getInsets(WindowInsetsCompat.Type.ime())
            val bottom = maxOf(b.bottom, ime.bottom)
            (web.layoutParams as FrameLayout.LayoutParams).setMargins(b.left, b.top, b.right, bottom); web.requestLayout()
            nav.layoutParams.height = bottom; nav.requestLayout()
            WindowInsetsCompat.CONSUMED
        }
        setContentView(root)

        val assets = WebViewAssetLoader.Builder().addPathHandler("/assets/", WebViewAssetLoader.AssetsPathHandler(this)).build()
        web.setBackgroundColor(Color.rgb(238, 243, 241))
        web.settings.apply { javaScriptEnabled = true; domStorageEnabled = true; allowFileAccess = false; allowContentAccess = false; textZoom = 100 }
        web.addJavascriptInterface(Bridge(), "Native")
        web.webViewClient = object : WebViewClient() {
            // Die Oberfläche kommt nur aus der App. Was es dort nicht gibt, wird auch nicht im Internet gesucht
            override fun shouldInterceptRequest(v: WebView, r: WebResourceRequest) = if (r.url.host == HOST) own(r.url) ?: assets.shouldInterceptRequest(r.url) ?: WebResourceResponse("text/plain", "utf-8", 404, "Not Found", emptyMap(), "".byteInputStream()) else null
            override fun shouldOverrideUrlLoading(v: WebView, r: WebResourceRequest) = r.url.scheme != "https" || r.url.host != HOST
            override fun onPageFinished(v: WebView, url: String) { ready = true; incoming?.let { js("RS.openFile(${JSONObject.quote(it)})") }; incoming = null; arrived.forEach(::wallPhoto); arrived.clear() }
            // Stürzt die WebView ab, einmal neu laden; passiert es sofort wieder, sauber beenden statt endlos neu zu starten
            override fun onRenderProcessGone(v: WebView, d: RenderProcessGoneDetail): Boolean {
                val now = android.os.SystemClock.elapsedRealtime(); val again = now - lastCrash < 60_000 && lastCrash > 0; lastCrash = now; ready = false
                if (again) { android.widget.Toast.makeText(this@MainActivity, "Bitte „Android System WebView“ im Play Store aktualisieren.", android.widget.Toast.LENGTH_LONG).show(); finish() } else recreate()
                return true
            }
        }
        web.loadUrl("https://$HOST/assets/www/index.html")
        if (state == null) handle(intent)
        if (Build.VERSION.SDK_INT >= 33) onBackInvokedDispatcher.registerOnBackInvokedCallback(0) { back() }
    }

    private val shared get() = File(cacheDir, "share").apply { mkdirs() }
    private fun js(code: String) = web.evaluateJavascript(code, null)
    private fun toast(s: String) = js("RS.toast(${JSONObject.quote(s)})")

    @Deprecated("Vor Android 13") override fun onBackPressed() = back()
    private fun back() { if (!ready) finish() else web.evaluateJavascript("RS.onBack()") { if (it != "true") finish() } }

    override fun onNewIntent(i: Intent) { super.onNewIntent(i); handle(i) }
    override fun onPause() { if (ready) js("RS.flush()"); super.onPause() }
    override fun onDestroy() { (web.parent as? android.view.ViewGroup)?.removeView(web); web.destroy(); printView?.destroy(); pool.shutdownNow(); super.onDestroy() }

    private fun handle(i: Intent?) {
        val uri = when (i?.action) {
            Intent.ACTION_VIEW -> i.data
            Intent.ACTION_SEND -> @Suppress("DEPRECATION") i.getParcelableExtra<Uri>(Intent.EXTRA_STREAM)
            else -> null
        } ?: return
        read(uri) { t -> if (ready) js("RS.openFile(${JSONObject.quote(t)})") else incoming = t }
    }

    private val imports get() = File(cacheDir, "import")
    /** Dateien, die die Oberfläche als Adresse abruft statt als Text: Fotos der Wände (entschlüsselt) und gerade importierte Dateien. */
    private fun own(u: Uri): WebResourceResponse? {
        val (kind, name) = u.pathSegments.takeIf { it.size == 2 } ?: return null
        fun send(mime: String, s: java.io.InputStream) = WebResourceResponse(mime, null, 200, "OK", mapOf("Cache-Control" to "no-store", "X-Content-Type-Options" to "nosniff"), s)
        return when (kind) {
            "foto" -> photos.open(name)?.let { send("image/jpeg", (if (u.query == "klein") Photo.thumb(it) else it).inputStream()) }
            "import" -> File(imports, name).takeIf { DIGITS.matches(name) && it.exists() }?.let { send("application/octet-stream", it.inputStream()) }
            else -> null
        }
    }

    /** Kopiert nur Inhalte anderer Apps (content://) und höchstens 1 GB in den Zwischenspeicher und nennt deren Namen dort. Im Hintergrund, weil die andere App beliebig langsam antworten kann. */
    private fun read(uri: Uri, done: (String) -> Unit) = Thread {
        val t = runCatching {
            require(uri.scheme == "content" && uri.authority != "$packageName.files")
            contentResolver.openInputStream(uri)!!.use { s ->
                imports.mkdirs(); val name = System.nanoTime().toString(); val f = File(imports, name)
                try { f.outputStream().use { out -> val buf = ByteArray(65536); var all = 0L; while (true) { val n = s.read(buf); if (n < 0) break; out.write(buf, 0, n); all += n; require(all < 1_000_000_000) } } } catch (e: Exception) { f.delete(); throw e }
                name
            }
        }.getOrNull()
        runOnUiThread { if (isDestroyed) return@runOnUiThread; if (t != null) done(t) else if (ready) toast("Die Datei konnte nicht gelesen werden.") }
    }.start()

    private fun launch(i: Intent, code: Int) = try { startActivityForResult(i, code); true } catch (_: ActivityNotFoundException) { toast("Auf diesem Gerät fehlt eine passende App dafür."); false }

    override fun onActivityResult(code: Int, result: Int, data: Intent?) {
        super.onActivityResult(code, result, data)
        val uri = data?.data
        when (code) {
            SAVE -> { val b = pending; pending = null
                if (b != null) { if (result == RESULT_OK && uri != null) pool.execute { val ok = runCatching { contentResolver.openOutputStream(uri, "wt")!!.use(b) }.isSuccess; outgoing.delete(); runOnUiThread { if (ready && !isDestroyed) toast(if (ok) "Gespeichert" else "Speichern fehlgeschlagen") } } else outgoing.delete() } }
            IMPORT -> if (result == RESULT_OK && uri != null) read(uri) { js("RS.onImport(${JSONObject.quote(it)})") }
            FILE -> { val t = transfer; transfer = null; t?.invoke(uri.takeIf { result == RESULT_OK }) }
            Updater.ALLOW -> updater.install(asked = true)
            PHOTO -> when { result != RESULT_OK -> { photo.delete(); panel(JSONObject().put("cancel", true)) }
                // Android hat die App während der Aufnahme beendet: Der offene Verteiler ist weg, das Foto wäre keinem mehr zuzuordnen
                !ready -> { photo.delete(); android.widget.Toast.makeText(this, "Android hat Raumader während der Aufnahme beendet. Bitte den Verteiler öffnen und noch einmal aufnehmen.", android.widget.Toast.LENGTH_LONG).show() }
                else -> evaluate(null) }
            PICK -> if (result != RESULT_OK || uri == null) panel(JSONObject().put("cancel", true)) else evaluate(uri)
            WALL -> if (result == RESULT_OK) keep(listOf(null)) else { wall.delete(); wallPhoto(JSONObject().put("cancel", true)) }
            WALLPICK -> { val c = data?.clipData; val l = if (c != null) (0 until c.itemCount).mapNotNull { c.getItemAt(it).uri } else listOfNotNull(uri); if (result == RESULT_OK && l.isNotEmpty()) keep(l) else wallPhoto(JSONObject().put("cancel", true)) }
            SCAN -> if (result == RESULT_OK) data?.getStringExtra("scan")?.let { js("RS.onScan(${JSONObject.quote(it)})") }
        }
    }

    // ---- Schnellaufnahme des Verteilers: Foto machen oder wählen, auf dem Gerät auswerten, Foto löschen ----
    private val photo get() = File(File(cacheDir, "verteiler").apply { mkdirs() }, "foto.jpg")
    private val reading = java.util.concurrent.atomic.AtomicBoolean()
    private fun panel(m: JSONObject) = runOnUiThread { if (ready && !isDestroyed) js("RS.onPanel&&RS.onPanel($m)") }
    private fun camera(photo: File = this.photo, code: Int = PHOTO) {
        photo.delete(); val uri = FileProvider.getUriForFile(this, "$packageName.files", photo); val flags = Intent.FLAG_GRANT_WRITE_URI_PERMISSION or Intent.FLAG_GRANT_READ_URI_PERMISSION
        val i = Intent(android.provider.MediaStore.ACTION_IMAGE_CAPTURE).putExtra(android.provider.MediaStore.EXTRA_OUTPUT, uri).addFlags(flags); i.clipData = ClipData.newRawUri("", uri)
        launch(i, code)
    }
    override fun onRequestPermissionsResult(code: Int, names: Array<String>, got: IntArray) {
        super.onRequestPermissionsResult(code, names, got); if (code != PHOTO && code != WALL || got.isEmpty()) return
        val no = JSONObject().put("error", "Ohne Erlaubnis für die Kamera geht nur „Vorhandenes Foto wählen“. Erlauben kannst du sie in den Android-Einstellungen der App.")
        if (got[0] == PackageManager.PERMISSION_GRANTED) { if (code == WALL) camera(wall, WALL) else camera() } else if (code == WALL) wallPhoto(no) else panel(no)
    }
    /** uri null: das eben aufgenommene Foto. Es wird in jedem Fall gelöscht, ein gewähltes Foto bleibt unberührt. */
    private fun evaluate(uri: Uri?) {
        if (!reading.compareAndSet(false, true)) { if (uri == null) photo.delete(); return }
        panel(JSONObject().put("busy", true))
        pool.execute {
            val m = try {
                val im = try { Photo.load(this, uri, photo) } finally { if (uri == null) photo.delete() }
                fun asset(n: String) = assets.open("modell/$n").use { it.readBytes() }
                val tokens = PanelReader(asset("ocr_det.onnx"), asset("ocr_rec.onnx"), String(asset("ocr_zeichen.txt")), Runtime.getRuntime().availableProcessors().coerceIn(1, 4)).use { it.read(im.rgb) { isDestroyed } }
                JSONObject().put("img", "data:image/jpeg;base64," + Base64.encodeToString(im.small, Base64.NO_WRAP)).put("w", im.rgb.w).put("h", im.rgb.h).put("tokens", PanelReader.json(tokens))
            } catch (_: OutOfMemoryError) { JSONObject().put("error", "Für dieses Foto reicht der Arbeitsspeicher nicht.") }
            catch (_: Throwable) { JSONObject().put("error", "Das Foto konnte nicht ausgewertet werden.") }
            finally { reading.set(false) }
            panel(m)
        }
    }

    // ---- Fotos der Wände: aufnehmen oder wählen, verkleinern, verschlüsselt ablegen. Zu welcher Wand sie gehören, steht in wallFor und übersteht auch ein Beenden durch Android. ----
    private val wall get() = File(File(cacheDir, "verteiler").apply { mkdirs() }, "wand.jpg")
    private var wallFor: String? = null
    private val arrived = ArrayList<JSONObject>()
    override fun onSaveInstanceState(out: Bundle) { super.onSaveInstanceState(out); out.putString("wand", wallFor) }
    private fun wallPhoto(m: JSONObject) { if (ready) js("RS.onWallPhoto($m)") else arrived.add(m) }
    /** null in der Liste: das eben aufgenommene Foto. Gewählte Fotos bleiben in der Galerie unberührt. */
    private fun keep(list: List<Uri?>) {
        val target = wallFor; wallPhoto(JSONObject().put("busy", list.size))
        pool.execute {
            for (uri in list) {
                val m = try {
                    val p = Photo.wall(this, uri, wall); val id = java.util.UUID.randomUUID().toString().replace("-", "").take(20)
                    if (photos.save(id, p.jpeg)) JSONObject().put("id", id).put("w", p.w).put("h", p.h).put("at", p.at).put("size", p.jpeg.size).put("for", target) else JSONObject().put("error", "Das Foto konnte nicht gespeichert werden. Ist der Speicher voll?")
                } catch (_: OutOfMemoryError) { JSONObject().put("error", "Für dieses Foto reicht der Arbeitsspeicher nicht.") }
                catch (_: Throwable) { JSONObject().put("error", "Das Foto konnte nicht gelesen werden.") }
                finally { if (uri == null) wall.delete() }
                runOnUiThread { if (!isDestroyed) wallPhoto(m) }
            }
        }
    }

    private val outgoing get() = File(shared, "ausgabe.tmp")
    private fun send(f: File, name: String, mime: String) {
        val uri = FileProvider.getUriForFile(this, "$packageName.files", f)
        val send = Intent(Intent.ACTION_SEND).setType(mime).putExtra(Intent.EXTRA_STREAM, uri).addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION)
        send.clipData = ClipData.newRawUri(name, uri)
        startActivity(Intent.createChooser(send, name))
    }

    // ---- Verbindung zum eigenen Server, siehe Http.kt ----
    private fun answer(id: String, meta: JSONObject, body: String = "") = runOnUiThread { if (ready && !isDestroyed) js("RS.onHttp(${JSONObject.quote(id)},$meta,${JSONObject.quote(body)})") }
    /** Führt eine Anfrage im Hintergrund aus und meldet Ergebnis oder Grund des Scheiterns an die Oberfläche. */
    private fun ask(id: String, work: () -> Http.Answer) = pool.execute {
        try { val a = work(); answer(id, JSONObject().put("status", a.status).put("pin", a.pin).put("trusted", a.trusted), a.body) }
        catch (_: Http.WrongPin) { answer(id, JSONObject().put("error", "pin")) }
        catch (_: Exception) { answer(id, JSONObject().put("error", "net")) }
    }
    private fun map(json: String) = JSONObject(json).let { o -> o.keys().asSequence().associateWith { o.getString(it) } }
    /** Erst die Datei wählen lassen, dann übertragen. Ohne Auswahl kommt „cancel“ zurück. */
    private fun withFile(id: String, i: Intent, work: (Uri) -> Http.Answer) = runOnUiThread {
        transfer = { uri -> if (uri == null) answer(id, JSONObject().put("error", "cancel")) else { answer(id, JSONObject().put("started", true)); ask(id) { work(uri) } } }
        if (!launch(i.addCategory(Intent.CATEGORY_OPENABLE), FILE)) transfer?.also { transfer = null }?.invoke(null)
    }

    @Suppress("unused")
    private inner class Bridge {
        @JavascriptInterface fun http(id: String, method: String, url: String, headers: String, body: String?, pin: String, ms: Int) { http.known(id); ask(id) { http.call(id, method, url, map(headers), pin, ms, body?.toByteArray()) } }
        @JavascriptInterface fun httpAbort(id: String) = pool.execute { http.abort(id) }
        @JavascriptInterface fun probe(id: String, url: String) = ask(id) { http.probe(id, url) }
        /** Antwort eines Abrufs direkt in eine Datei schreiben, ohne Umweg über die Oberfläche. Ein abgebrochener Rest wird wieder gelöscht. */
        @JavascriptInterface fun download(id: String, url: String, headers: String, pin: String, name: String, mime: String) = withFile(id, Intent(Intent.ACTION_CREATE_DOCUMENT).setType(mime).putExtra(Intent.EXTRA_TITLE, name)) { uri ->
            var good = false
            try { http.call(id, "GET", url, map(headers), pin, 120_000, sink = { contentResolver.openOutputStream(uri, "wt")!! }).also { good = it.status == 200 } }
            finally { if (!good) runCatching { android.provider.DocumentsContract.deleteDocument(contentResolver, uri) } }
        }
        @JavascriptInterface fun upload(id: String, url: String, headers: String, pin: String) = withFile(id, Intent(Intent.ACTION_OPEN_DOCUMENT).setType("*/*")) { uri ->
            require(uri.scheme == "content" && uri.authority != "$packageName.files")
            contentResolver.openInputStream(uri)!!.use { http.call(id, "POST", url, map(headers), pin, 600_000, send = it) }
        }
        @JavascriptInterface fun shareText(text: String) = runOnUiThread { startActivity(Intent.createChooser(Intent(Intent.ACTION_SEND).setType("text/plain").putExtra(Intent.EXTRA_TEXT, text), null)) }
        @JavascriptInterface fun loadAll() = store.loadAll()
        @JavascriptInterface fun save(id: String, json: String) = store.save(id, json)
        @JavascriptInterface fun remove(id: String) = store.remove(id)
        @JavascriptInterface fun scan(std: String) = runOnUiThread { launch(Intent(this@MainActivity, ScanActivity::class.java).putExtra("std", std), SCAN) }
        /** Verteiler aufnehmen („cam“) oder ein vorhandenes Foto auswerten („pick“). Antworten kommen über RS.onPanel. */
        @JavascriptInterface fun panelPhoto(source: String) = runOnUiThread {
            if (source == "pick") { launch(Intent(Intent.ACTION_GET_CONTENT).addCategory(Intent.CATEGORY_OPENABLE).setType("image/*"), PICK); return@runOnUiThread }
            if (checkSelfPermission(Manifest.permission.CAMERA) == PackageManager.PERMISSION_GRANTED) camera() else requestPermissions(arrayOf(Manifest.permission.CAMERA), PHOTO)
        }
        /** Foto für eine Wand aufnehmen („cam“) oder wählen („pick“). target kommt unverändert zurück, Antworten über RS.onWallPhoto. */
        @JavascriptInterface fun photoTake(source: String, target: String) = runOnUiThread {
            wallFor = target
            if (source == "pick") { launch(Intent(Intent.ACTION_GET_CONTENT).addCategory(Intent.CATEGORY_OPENABLE).setType("image/*").putExtra(Intent.EXTRA_ALLOW_MULTIPLE, true), WALLPICK); return@runOnUiThread }
            if (checkSelfPermission(Manifest.permission.CAMERA) == PackageManager.PERMISSION_GRANTED) camera(wall, WALL) else requestPermissions(arrayOf(Manifest.permission.CAMERA), WALL)
        }
        @JavascriptInterface fun photoList() = photos.list()
        @JavascriptInterface fun photoSave(id: String, b64: String) = photos.save(id, Base64.decode(b64, Base64.DEFAULT))
        @JavascriptInterface fun photoRemove(id: String) = photos.remove(id)
        @JavascriptInterface fun photoSend(id: String, photo: String, url: String, headers: String, pin: String) = ask(id) { http.call(id, "PUT", url, map(headers) + ("Content-Type" to "image/jpeg"), pin, 120_000, photos.open(photo) ?: throw java.io.FileNotFoundException()) }
        @JavascriptInterface fun photoLoad(id: String, photo: String, url: String, headers: String, pin: String) = ask(id) {
            val out = java.io.ByteArrayOutputStream(); val capped = object : java.io.FilterOutputStream(out) { override fun write(b: ByteArray, off: Int, len: Int) { if (out.size() + len > PhotoStore.MAX) throw java.io.IOException("zu groß"); out.write(b, off, len) } }
            http.call(id, "GET", url, map(headers), pin, 120_000, sink = { capped }).also { if (it.status == 200 && !photos.save(photo, out.toByteArray())) throw java.io.IOException("nicht gespeichert") }
        }
        /** Mobilfunk oder anderes Netz mit Datenvolumen? */
        @JavascriptInterface fun metered(): Boolean = getSystemService(android.net.ConnectivityManager::class.java).isActiveNetworkMetered
        /** Große Datei stückweise schreiben, dann speichern oder teilen. */
        @JavascriptInterface fun fileStart(): Boolean = runCatching { shared.deleteRecursively(); outgoing.createNewFile() }.getOrDefault(false)
        @JavascriptInterface fun fileAdd(b64: String): Boolean = runCatching { java.io.FileOutputStream(outgoing, true).use { it.write(Base64.decode(b64, Base64.DEFAULT)) } }.isSuccess
        @JavascriptInterface fun fileEnd(name: String, mime: String, mode: String) = runOnUiThread {
            if (mode == "save") { pending = { o -> outgoing.inputStream().use { it.copyTo(o, 65536) } }; launch(Intent(Intent.ACTION_CREATE_DOCUMENT).addCategory(Intent.CATEGORY_OPENABLE).setType(mime).putExtra(Intent.EXTRA_TITLE, name), SAVE) }
            else { val f = File(shared, File(name).name); outgoing.renameTo(f); send(f, name, mime) }
        }
        @JavascriptInterface fun importDone(name: String) { if (DIGITS.matches(name)) File(imports, name).delete() }
        /** Serveradresse und Anmeldung, verschlüsselt wie die Projekte. Das Passwort selbst wird nie gespeichert. */
        @JavascriptInterface fun loadAccount(): String = runCatching {
            val data = account.readBytes(); vault.open(ACCOUNT, data).also { if (vault.works && !vault.sealed(data)) saveAccount(it) }
        }.getOrDefault("")
        @JavascriptInterface fun saveAccount(json: String) { runCatching { if (json.isEmpty()) account.delete() else writeSafe(account, vault.seal(ACCOUNT, json)) } }
        /** Wie viele Projekte sich nicht entschlüsseln ließen, und ob dieses Gerät überhaupt verschlüsseln kann. */
        @JavascriptInterface fun unreadable(): Int = store.unreadable
        @JavascriptInterface fun encrypts(): Boolean = vault.works
        @JavascriptInterface fun device(): String = "${Build.MANUFACTURER} ${Build.MODEL}".take(60)
        @JavascriptInterface fun browse(url: String) = runOnUiThread { if (url.startsWith("https://")) try { startActivity(Intent(Intent.ACTION_VIEW, Uri.parse(url)).addCategory(Intent.CATEGORY_BROWSABLE)) } catch (_: ActivityNotFoundException) { toast("Es ist kein Browser installiert.") } }
        /** Übergibt den Schlüssel für die Anmeldung in zwei Schritten an eine Code-App auf diesem Handy. */
        @JavascriptInterface fun codeApp(uri: String) = runOnUiThread { if (uri.startsWith("otpauth://totp/")) try { startActivity(Intent(Intent.ACTION_VIEW, Uri.parse(uri))) } catch (_: ActivityNotFoundException) { toast("Es ist keine Code-App installiert.") } }
        @JavascriptInterface fun update(url: String, sha256: String) = updater.start(url, sha256)
        @JavascriptInterface fun importFile() = runOnUiThread { launch(Intent(Intent.ACTION_OPEN_DOCUMENT).addCategory(Intent.CATEGORY_OPENABLE).setType("*/*"), IMPORT) }
        @JavascriptInterface fun saveAs(name: String, mime: String, b64: String) = runOnUiThread {
            val data = Base64.decode(b64, Base64.DEFAULT); pending = { it.write(data) }
            launch(Intent(Intent.ACTION_CREATE_DOCUMENT).addCategory(Intent.CATEGORY_OPENABLE).setType(mime).putExtra(Intent.EXTRA_TITLE, name), SAVE)
        }
        @JavascriptInterface fun share(name: String, mime: String, b64: String) = runOnUiThread {
            val f = File(shared.apply { deleteRecursively(); mkdirs() }, File(name).name).apply { writeBytes(Base64.decode(b64, Base64.DEFAULT)) }
            send(f, name, mime)
        }
        @JavascriptInterface fun print(title: String, html: String) = runOnUiThread {
            printView?.destroy()
            printView = WebView(this@MainActivity).apply {
                settings.apply { javaScriptEnabled = false; blockNetworkLoads = true; allowFileAccess = false; allowContentAccess = false }
                webViewClient = object : WebViewClient() {
                    override fun onRenderProcessGone(v: WebView, d: RenderProcessGoneDetail) = true
                    override fun onPageFinished(v: WebView, url: String) {
                        // Papier und Ausrichtung stehen in der Seite selbst (@page), der Druckdialog übernimmt sie als Vorschlag
                        val page = Regex("@page\\s*\\{\\s*size:\\s*(A[34])( landscape)?").find(html)
                        val paper = if (page?.groupValues?.get(1) == "A3") PrintAttributes.MediaSize.ISO_A3 else PrintAttributes.MediaSize.ISO_A4
                        val attrs = PrintAttributes.Builder().setMediaSize(if (page?.groupValues?.get(2).isNullOrEmpty()) paper else paper.asLandscape()).build()
                        runCatching { getSystemService(PrintManager::class.java).print(title, v.createPrintDocumentAdapter(title), attrs) }.onFailure { toast("Drucken wird auf diesem Gerät nicht unterstützt.") }
                    }
                }
                loadDataWithBaseURL(null, html, "text/html", "UTF-8", null)
            }
        }
    }

    private companion object { const val SAVE = 1; const val IMPORT = 2; const val SCAN = 3; const val FILE = 5; const val PHOTO = 6; const val PICK = 7; const val WALL = 8; const val WALLPICK = 9; val DIGITS = Regex("\\d{1,20}"); const val ACCOUNT = "konto"; const val HOST = "appassets.androidplatform.net"; var lastCrash = 0L }
}
