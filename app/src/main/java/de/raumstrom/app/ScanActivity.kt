package de.raumstrom.app

import android.Manifest
import android.app.Activity
import android.app.AlertDialog
import android.content.Intent
import android.content.pm.PackageManager
import android.content.res.ColorStateList
import android.graphics.Color
import android.graphics.Typeface
import android.graphics.drawable.GradientDrawable
import android.graphics.drawable.RippleDrawable
import android.net.Uri
import android.opengl.GLES20
import android.opengl.GLSurfaceView
import android.opengl.Matrix
import android.os.Bundle
import android.provider.Settings
import android.view.Gravity
import android.view.HapticFeedbackConstants
import android.view.View
import android.view.WindowManager
import android.widget.Button
import android.widget.FrameLayout
import android.widget.HorizontalScrollView
import android.widget.LinearLayout
import android.widget.TextView
import androidx.core.view.ViewCompat
import androidx.core.view.WindowCompat
import androidx.core.view.WindowInsetsCompat
import com.google.ar.core.Anchor
import com.google.ar.core.ArCoreApk
import com.google.ar.core.Camera
import com.google.ar.core.CameraConfig
import com.google.ar.core.CameraConfigFilter
import com.google.ar.core.Config
import com.google.ar.core.Frame
import com.google.ar.core.Plane
import com.google.ar.core.Pose
import com.google.ar.core.Session
import com.google.ar.core.TrackingFailureReason
import com.google.ar.core.TrackingState
import com.google.ar.core.exceptions.CameraNotAvailableException
import com.google.ar.core.exceptions.UnavailableUserDeclinedInstallationException
import javax.microedition.khronos.egl.EGLConfig
import javax.microedition.khronos.opengles.GL10
import kotlin.math.abs
import kotlin.math.hypot

/**
 * Raum-Scan: Ecken am Boden anvisieren, Raumhöhe messen, Wände abfilmen (Türen und Fenster werden erkannt), dann Anschlüsse markieren.
 * Der gesamte Messzustand (geo, anchor) wird nur im GL-Thread verändert.
 */
class ScanActivity : Activity(), GLSurfaceView.Renderer {
    private class Kind(val id: String, val name: String, val color: Int, val opening: Boolean = false, val ceiling: Boolean = false)
    private val kinds = listOf(
        Kind("aendern", "Tür/Fenster ändern", 0xFF4F9CC0.toInt()), Kind("tuer", "Tür", 0xFF5B8791.toInt(), opening = true), Kind("fenster", "Fenster", 0xFF4F9CC0.toInt(), opening = true),
        Kind("steckdose", "Steckdose", 0xFFE2661F.toInt()), Kind("aus", "Schalter", 0xFFE2661F.toInt()), Kind("lampe", "Deckenlampe", 0xFFD9A400.toInt(), ceiling = true), Kind("wandlampe", "Wandlampe", 0xFFD9A400.toInt()),
        Kind("lan", "Netzwerk", 0xFF2C9A62.toInt()), Kind("tae", "Telefon", 0xFF2C9A62.toInt()), Kind("sat", "TV/SAT", 0xFF2C9A62.toInt()),
        Kind("heizkoerper", "Heizkörper", 0xFFC9384D.toInt()), Kind("kalt", "Kaltwasser", 0xFF2F86D6.toInt()), Kind("warm", "Warmwasser", 0xFFD33A3A.toInt()), Kind("abfluss", "Abfluss", 0xFF4F79A8.toInt()),
        Kind("verteiler", "Sicherungskasten", 0xFFE2661F.toInt()), Kind("sonstiges", "Sonstiges", 0xFF6B7683.toInt()))

    private lateinit var gl: GLSurfaceView
    private lateinit var overlay: ScanOverlay
    private lateinit var title: TextView
    private lateinit var info: TextView
    private lateinit var mark: Button
    private lateinit var next: Button
    private lateinit var undo: Button
    private lateinit var palette: LinearLayout
    private lateinit var paletteBox: View

    @Volatile private var session: Session? = null
    private var installAsked = false
    private var cameraAsked = false
    private var closed = false
    @Volatile private var viewport = intArrayOf(0, 0)
    @Volatile private var kind = kinds.first { it.id == "steckdose" }
    @Volatile private var stdOn = true // Schalter und Steckdosen auf Standardhöhe und Standardabstand setzen statt genau auf die angepeilte Stelle
    private var std = mapOf("dose" to 30f, "schalter" to 105f, "arbeit" to 115f, "tuer" to 15f, "ecke" to 15f)
    private lateinit var walls: WallScanner
    private lateinit var stdButton: Button

    private val bg = CameraBackground()
    private val geo = ScanGeometry()
    private var anchor: Anchor? = null
    @Volatile private var markRequested = false
    private var texSet = false
    private val view = FloatArray(16); private val proj = FloatArray(16); private val tmp = FloatArray(16); private val model = FloatArray(16)
    private var lastUi = ""
    private var shown: ScanGeometry.Step? = null
    @Volatile private var hold = 0L

    private val dp get() = resources.displayMetrics.density
    private fun px(v: Int) = (v * dp).toInt()

    override fun onCreate(state: Bundle?) {
        super.onCreate(state)
        walls = WallScanner(this)
        intent.getStringExtra("std")?.let { j -> try { val o = org.json.JSONObject(j); std = std.mapValues { (k, v) -> o.optDouble(k, v.toDouble()).toFloat() } } catch (_: org.json.JSONException) { } }
        window.addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON)
        WindowCompat.setDecorFitsSystemWindows(window, false)
        WindowCompat.getInsetsController(window, window.decorView).apply { isAppearanceLightStatusBars = false; isAppearanceLightNavigationBars = false }
        gl = GLSurfaceView(this).apply { preserveEGLContextOnPause = true; setEGLContextClientVersion(2); setEGLConfigChooser(8, 8, 8, 8, 16, 0); setRenderer(this@ScanActivity); renderMode = GLSurfaceView.RENDERMODE_CONTINUOUSLY }
        overlay = ScanOverlay(this)
        val root = FrameLayout(this).apply { setBackgroundColor(Color.BLACK); addView(gl); addView(this@ScanActivity.overlay) }
        val ui = FrameLayout(this); root.addView(ui)

        title = label(19f, true); info = label(16f, false)
        val head = LinearLayout(this).apply {
            background = round(0xE617424D.toInt(), 16); setPadding(px(16), px(12), px(6), px(12)); gravity = Gravity.CENTER_VERTICAL
            addView(LinearLayout(context).apply { orientation = LinearLayout.VERTICAL; addView(title); addView(info) }, LinearLayout.LayoutParams(0, -2, 1f))
            addView(button("✕", 0, Color.WHITE) { finish() }.apply { contentDescription = "Scan abbrechen" }, LinearLayout.LayoutParams(px(48), px(48)))
        }
        ui.addView(head, FrameLayout.LayoutParams(-1, -2, Gravity.TOP or Gravity.CENTER_HORIZONTAL).apply { setMargins(px(12), px(8), px(12), 0) })

        palette = LinearLayout(this).apply { setPadding(px(12), 0, px(12), 0) }
        stdButton = button("Standardmaße", 0xE617424D.toInt(), Color.WHITE) { stdOn = !stdOn; stdButton.text = if (stdOn) "Standardmaße" else "Gemessene Maße"; onGl { lastUi = "" } }.apply { textSize = 15f; setPadding(px(14), 0, px(14), 0) }
        kinds.forEach { k -> palette.addView(button(k.name, 0xE6FFFFFF.toInt(), INK) { kind = k; onGl { geo.pendingHit = null; lastUi = "" }; paintPalette() }.apply { tag = k; textSize = 15f; setPadding(px(14), 0, px(14), 0) }, LinearLayout.LayoutParams(-2, px(44)).apply { marginEnd = px(8) }) }
        palette.addView(stdButton, 0, LinearLayout.LayoutParams(-2, px(44)).apply { marginEnd = px(8) })
        paletteBox = HorizontalScrollView(this).apply { isHorizontalScrollBarEnabled = false; addView(palette); visibility = View.GONE }
        undo = button("Zurück", 0xE617424D.toInt(), Color.WHITE) { onGl { if (geo.step == ScanGeometry.Step.CORNERS && geo.corners.size <= 1) { anchor?.detach(); anchor = null }; if (!removeAimed()) geo.undo(); if (geo.step == ScanGeometry.Step.HEIGHT) walls.stop(); lastUi = "" } }
        mark = button("Ecke setzen", ORANGE, Color.WHITE) { markRequested = true }.apply { textSize = 18f }
        next = button("Weiter", 0xE617424D.toInt(), Color.WHITE) { onGl { advance() } }
        val row = LinearLayout(this).apply { gravity = Gravity.CENTER_VERTICAL
            addView(undo, LinearLayout.LayoutParams(0, px(52), 1f)); addView(mark, LinearLayout.LayoutParams(0, px(64), 1.7f).apply { marginStart = px(8); marginEnd = px(8) }); addView(next, LinearLayout.LayoutParams(0, px(52), 1f)) }
        ui.addView(LinearLayout(this).apply { orientation = LinearLayout.VERTICAL; addView(paletteBox); addView(row, LinearLayout.LayoutParams(-1, -2).apply { setMargins(px(12), px(12), px(12), px(14)); gravity = Gravity.CENTER_HORIZONTAL }) }, FrameLayout.LayoutParams(-1, -2, Gravity.BOTTOM))
        ViewCompat.setOnApplyWindowInsetsListener(ui) { v, i -> val b = i.getInsets(WindowInsetsCompat.Type.systemBars() or WindowInsetsCompat.Type.displayCutout()); v.setPadding(b.left, b.top, b.right, b.bottom); i }
        // Aufgeklappt oder auf dem Tablet: Bedienfelder mittig und in Handybreite, damit beide Daumen sie erreichen
        root.addOnLayoutChangeListener { _, l, _, r, _, _, _, _, _ -> val w = if (r - l > px(640)) px(560) else -1; for (v in listOf(head, row)) if (v.layoutParams.width != w) v.post { v.layoutParams = v.layoutParams.also { it.width = w } } }
        setContentView(root); paintPalette(); show(ScanGeometry.Step.CORNERS, "Boden suchen", "Handy schräg nach unten halten und langsam bewegen.", "Ecke setzen", null, false)
    }

    // ---- Oberfläche ----
    private fun round(c: Int, r: Int) = GradientDrawable().apply { setColor(c); cornerRadius = r * dp }
    private fun label(size: Float, bold: Boolean) = TextView(this).apply { textSize = size; setTextColor(Color.WHITE); if (bold) typeface = Typeface.create("sans-serif-medium", Typeface.NORMAL) }
    private fun button(t: String, color: Int, fg: Int, click: () -> Unit) = Button(this).apply {
        text = t; isAllCaps = false; textSize = 16f; setTextColor(fg); stateListAnimator = null; minWidth = 0; minimumWidth = 0; setPadding(px(8), 0, px(8), 0); maxLines = 1
        background = RippleDrawable(ColorStateList.valueOf(0x33000000), round(color, 14), round(Color.WHITE, 14))
        setOnClickListener { it.performHapticFeedback(HapticFeedbackConstants.VIRTUAL_KEY); click() }
    }
    private fun paintPalette() { for (i in 0 until palette.childCount) (palette.getChildAt(i) as Button).let { b -> if (b === stdButton) return@let; val on = b.tag === kind; b.background = RippleDrawable(ColorStateList.valueOf(0x33000000), round(if (on) ORANGE else 0xE6FFFFFF.toInt(), 14), round(Color.WHITE, 14)); b.setTextColor(if (on) Color.WHITE else INK); b.isSelected = on } }
    private fun show(step: ScanGeometry.Step, t: String, i: String, m: String, n: String?, enabled: Boolean, back: String = "Zurück") {
        undo.text = back
        title.text = t; info.text = i; mark.text = m; mark.isEnabled = enabled; mark.alpha = if (enabled) 1f else .55f
        next.text = n ?: ""; next.visibility = if (n == null) View.INVISIBLE else View.VISIBLE
        paletteBox.visibility = if (step == ScanGeometry.Step.OBJECTS) View.VISIBLE else View.GONE
    }
    private fun onGl(f: () -> Unit) = gl.queueEvent(f)
    private fun ui(f: () -> Unit) = runOnUiThread { if (!isDestroyed) f() }
    private fun say(s: String) { hold = System.currentTimeMillis() + 2600; ui { info.text = s } }
    

    // ---- Lebenszyklus ----
    override fun onResume() {
        super.onResume()
        if (closed) return
        if (session == null && !openSession()) return
        try { session!!.resume() } catch (_: CameraNotAvailableException) { session?.close(); session = null; return stop("Die Kamera ist gerade belegt. Bitte andere Kamera-Apps schließen und noch einmal versuchen.") }
        gl.onResume()
    }
    override fun onPause() { super.onPause(); gl.onPause(); session?.pause() }
    override fun onDestroy() { closed = true; session?.close(); session = null; walls.close(); super.onDestroy() }

    private fun openSession(): Boolean {
        try {
            val a = ArCoreApk.getInstance().checkAvailability(this)
            if (a == ArCoreApk.Availability.UNSUPPORTED_DEVICE_NOT_CAPABLE) { stop("Dieses Handy unterstützt den Kamera-Scan nicht (Google ARCore fehlt). Du kannst den Raum nach Maß anlegen."); return false }
            if (ArCoreApk.getInstance().requestInstall(this, !installAsked) == ArCoreApk.InstallStatus.INSTALL_REQUESTED) { installAsked = true; return false }
            if (checkSelfPermission(Manifest.permission.CAMERA) != PackageManager.PERMISSION_GRANTED) { if (!cameraAsked) { cameraAsked = true; requestPermissions(arrayOf(Manifest.permission.CAMERA), 1) }; return false }
            session = Session(this).apply { bestImage(this); configure(Config(this).apply { if (isDepthModeSupported(Config.DepthMode.AUTOMATIC)) depthMode = Config.DepthMode.AUTOMATIC; planeFindingMode = Config.PlaneFindingMode.HORIZONTAL_AND_VERTICAL; focusMode = Config.FocusMode.AUTO; lightEstimationMode = Config.LightEstimationMode.DISABLED; updateMode = Config.UpdateMode.LATEST_CAMERA_IMAGE }) }
            texSet = false; return true
        } catch (_: UnavailableUserDeclinedInstallationException) { stop("Für den Scan wird die kostenlose Google-App „Google Play-Dienste für AR“ gebraucht.") }
        catch (e: Exception) { stop("Der Kamera-Scan konnte nicht gestartet werden (${e.javaClass.simpleName}). Du kannst den Raum nach Maß anlegen.") }
        return false
    }
    /** Größtes Auswertebild bis Full HD: je mehr Bildpunkte auf einer Fensterkante liegen, desto genauer wird sie. */
    private fun bestImage(s: Session) = try {
        s.getSupportedCameraConfigs(CameraConfigFilter(s).setFacingDirection(CameraConfig.FacingDirection.BACK).setTargetFps(java.util.EnumSet.of(CameraConfig.TargetFps.TARGET_FPS_30)))
            .filter { it.imageSize.width <= 1920 }.maxWithOrNull(compareBy({ it.imageSize.width * it.imageSize.height }, { it.textureSize.width * it.textureSize.height }))?.let { s.cameraConfig = it }
    } catch (_: Exception) { /* Standardbild reicht auch */ }
    override fun onRequestPermissionsResult(code: Int, p: Array<String>, r: IntArray) {
        if (r.firstOrNull() == PackageManager.PERMISSION_GRANTED || r.isEmpty()) return
        if (closed) return; closed = true
        AlertDialog.Builder(this).setTitle("Kamera nicht erlaubt").setMessage("Ohne Kamera kann der Raum nicht gescannt werden. Das Bild bleibt auf dem Gerät.").setPositiveButton("Einstellungen") { _, _ -> startActivity(Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS, Uri.fromParts("package", packageName, null))); finish() }.setNegativeButton("Abbrechen") { _, _ -> finish() }.setOnCancelListener { finish() }.show()
    }
    private fun stop(msg: String) { if (closed) return; closed = true; AlertDialog.Builder(this).setTitle("Scan nicht möglich").setMessage(msg).setPositiveButton("OK") { _, _ -> finish() }.setOnCancelListener { finish() }.show() }

    // ---- GL-Thread ----
    override fun onSurfaceCreated(g: GL10?, c: EGLConfig?) { GLES20.glClearColor(0f, 0f, 0f, 1f); bg.create(); texSet = false }
    override fun onSurfaceChanged(g: GL10?, w: Int, h: Int) { GLES20.glViewport(0, 0, w, h); viewport = intArrayOf(w, h); geometryDirty = true }
    @Volatile private var geometryDirty = true
    private var rotation = -1

    override fun onDrawFrame(g: GL10?) {
        GLES20.glClear(GLES20.GL_COLOR_BUFFER_BIT or GLES20.GL_DEPTH_BUFFER_BIT)
        val s = session ?: return
        try {
            if (!texSet) { s.setCameraTextureName(bg.texture); texSet = true }
            @Suppress("DEPRECATION") val rot = windowManager.defaultDisplay.rotation // auf großen Displays (Fold, Tablet) darf Android trotz Hochformat-Wunsch drehen
            if (geometryDirty || rot != rotation) { s.setDisplayGeometry(rot, viewport[0], viewport[1]); geometryDirty = false; rotation = rot }
            val frame = s.update(); bg.draw(frame); step(s, frame, frame.camera)
        } catch (_: CameraNotAvailableException) { ui { stop("Die Kamera wurde unterbrochen. Bitte den Scan neu starten.") } }
        catch (_: com.google.ar.core.exceptions.SessionPausedException) { /* Wechsel in den Hintergrund */ }
    }

    /** Größte tief liegende waagerechte Fläche: Tische und Betten liegen höher als der Boden. */
    private fun floorY(s: Session, eyeY: Float): Float? = s.getAllTrackables(Plane::class.java)
        .filter { it.trackingState == TrackingState.TRACKING && it.subsumedBy == null && it.type == Plane.Type.HORIZONTAL_UPWARD_FACING && it.extentX * it.extentZ > .25f && it.centerPose.ty() < eyeY - .5f }
        .minByOrNull { it.centerPose.ty() }?.centerPose?.ty()

    private fun step(s: Session, frame: Frame, cam: Camera) {
        if (cam.trackingState != TrackingState.TRACKING) {
            markRequested = false; overlay.scene = null; overlay.postInvalidate()
            return update("Einen Moment", when (cam.trackingFailureReason) {
                TrackingFailureReason.INSUFFICIENT_LIGHT -> "Es ist zu dunkel. Bitte Licht einschalten."
                TrackingFailureReason.EXCESSIVE_MOTION -> "Zu schnell. Bitte das Handy langsamer bewegen."
                TrackingFailureReason.INSUFFICIENT_FEATURES -> "Zu wenig Muster im Bild. Richte die Kamera auf Kanten oder Möbel."
                else -> "Handy langsam hin und her bewegen." }, "Ecke setzen", null, false)
        }
        cam.getViewMatrix(view, 0); cam.getProjectionMatrix(proj, 0, .05f, 60f)
        val a = anchor; val fy = if (a == null) floorY(s, cam.pose.ty()) else 0f
        // Alles in das Koordinatensystem des Boden-Ankers umrechnen; so folgen die Punkte den Korrekturen von ARCore
        val base: Pose = a?.pose ?: Pose.makeTranslation(0f, fy ?: 0f, 0f)
        base.toMatrix(model, 0); Matrix.multiplyMM(tmp, 0, view, 0, model, 0); val vp = FloatArray(16); Matrix.multiplyMM(vp, 0, proj, 0, tmp, 0)
        val local = base.inverse().compose(cam.displayOrientedPose); val z = local.zAxis; val o = V3(local.tx(), local.ty(), local.tz())
        val n = tmp.also { Matrix.invertM(it, 0, vp, 0) }; val f = FloatArray(4); Matrix.multiplyMV(f, 0, n, 0, floatArrayOf(0f, 0f, 1f, 1f), 0)
        val far = V3(f[0] / f[3] - o.x, f[1] / f[3] - o.y, f[2] / f[3] - o.z); val l = kotlin.math.sqrt(far.x * far.x + far.y * far.y + far.z * far.z)
        val ray = Ray(o, if (l > .01f) far * (1 / l) else V3(-z[0], -z[1], -z[2]))
        val doMark = markRequested; markRequested = false
        val lines = ArrayList<Scene.Line>(); val dots = ArrayList<Scene.Dot>(); var aim = Scene.Aim.SEARCH
        val c = geo.corners

        when (geo.step) {
            ScanGeometry.Step.CORNERS -> {
                val hit = if (fy == null) null else geo.floorHit(ray)
                if (hit == null) update(if (fy == null) "Boden suchen" else "Ecke anvisieren", if (fy == null) "Handy schräg nach unten halten und langsam bewegen." else "Richte den Kreis auf die Stelle, an der Wand und Boden zusammentreffen.", "Ecke setzen", null, false)
                else {
                    val walls = s.getAllTrackables(Plane::class.java).filter { it.type == Plane.Type.VERTICAL && it.trackingState == TrackingState.TRACKING && it.subsumedBy == null }.mapNotNull { p ->
                        val q = base.inverse().compose(p.centerPose); val y = q.yAxis; val h = hypot(y[0], y[2]); if (h < .9f) null else WallLine(P2(q.tx(), q.tz()), y[0] / h, y[2] / h) }
                    val (p0, snap) = geo.snapCorner(hit, walls); val close = geo.canClose(p0); val p = if (close) c[0] else p0
                    aim = if (snap || close) Scene.Aim.SNAP else Scene.Aim.OK
                    if (c.isNotEmpty()) lines += Scene.Line(c.last().up(), p.up(), if (snap || close) ScanOverlay.SNAP else Color.WHITE, 3f, ScanOverlay.m(c.last().dist(p)), true)
                    dots += Scene.Dot(p.up(), if (snap || close) ScanOverlay.SNAP else ORANGE, 5f)
                    update(if (c.isEmpty()) "Erste Ecke" else "Ecke ${c.size + 1}", if (close) "Wieder am Anfang: Raum schließen." else if (c.size < 3) "Raumecken am Boden der Reihe nach anvisieren. Verdeckte Ecken schätzen." else "Weiter bis zur ersten Ecke oder „Schließen“ antippen.", if (close) "Schließen" else "Ecke setzen", if (c.size >= 3) "Schließen" else null, true)
                    if (doMark) {
                        if (anchor == null) { // Ursprung auf die erste Ecke legen
                            val an = s.createAnchor(Pose.makeTranslation(p.x, fy!!, p.z)); anchor = an; geo.addCorner(P2(0f, 0f)); lines.clear(); dots.clear()
                        } else { geo.addCorner(p)?.let(::say); if (geo.step == ScanGeometry.Step.HEIGHT) this.walls.warmUp() }
                        lastUi = ""
                    }
                }
            }
            ScanGeometry.Step.HEIGHT -> {
                val h = geo.wallHit(ray, 6f); val ok = h != null && h.y > 1.5f
                update("Raumhöhe", if (ok) "Höhe ${ScanOverlay.m(h!!.y)}. Kreis genau auf die Kante zwischen Wand und Decke richten." else "Richte den Kreis auf die Kante zwischen Wand und Decke.", "Höhe setzen", "2,50 m", ok)
                if (h != null) { val foot = geo.at(h.edge, h.off, 0f); lines += Scene.Line(foot, V3(foot.x, h.y, foot.z), ScanOverlay.SNAP, 4f, ScanOverlay.m(h.y)); for (e in c.indices) lines += Scene.Line(geo.at(e, 0f, h.y), geo.at(e, geo.len(e), h.y), 0xAAFFFFFF.toInt(), 2f, null, true); if (ok) aim = Scene.Aim.OK }
                if (doMark && ok) { geo.height = h!!.y; filming(); lastUi = "" }
            }
            ScanGeometry.Step.WALLS -> {
                walls.offer(frame, cam, base); val found = walls.found; val cover = walls.coverage; val hit = geo.wallHit(ray, geo.height)
                val near = found.firstOrNull { f -> hit != null && f.edge == hit.edge && hit.off in f.x0 - .2f..f.x1 + .2f && hit.y in f.y0 - .2f..f.y1 + .2f }
                val pc = hit?.let { (cover.getOrElse(it.edge) { 0f } * 100).toInt() }
                update("Wände abfilmen", when {
                    walls.failed -> "Die automatische Erkennung läuft auf diesem Handy nicht. Türen und Fenster kannst du gleich von Hand markieren."
                    walls.frames == 0 -> "Erkennung startet. Handy ruhig auf eine Wand richten."
                    walls.tooFast -> "Etwas langsamer schwenken."
                    near != null && near.open == 16 -> "${NAMES[near.type]} erkannt. Noch einen Moment darauf halten."
                    near != null && near.open != 0 -> "${NAMES[near.type]} erkannt. Rand ${listOf("links", "rechts", "unten", "oben").filterIndexed { i, _ -> near.open shr i and 1 == 1 }.joinToString(" und ")} noch filmen."
                    near != null -> "${NAMES[near.type]} fertig gemessen. Weiter zur nächsten Wand."
                    pc != null && pc < 50 -> "Diese Wand ist zu ${pc / 5 * 5} % erfasst. Langsam von Ecke zu Ecke und von unten nach oben schwenken."
                    else -> "Langsam an allen Wänden entlang schwenken, am besten mit 2 bis 3 m Abstand."
                }, if (found.isEmpty()) "Weiter" else "Übernehmen (${found.size})", if (found.isEmpty()) "Überspringen" else null, walls.failed || walls.frames > 0)
                if (hit != null) aim = Scene.Aim.OK
                for (e in c.indices) { val q = cover.getOrElse(e) { 0f }; lines += Scene.Line(geo.at(e, 0f, .02f), geo.at(e, geo.len(e), .02f), if (q > .5f) ScanOverlay.SNAP else ORANGE, 5f, if (q > .5f) "erfasst" else "${(q * 20).toInt() * 5} %") }
                for (f in found) box(lines, f.edge, f.x0, f.x1, f.y0, f.y1, if (f.open == 0) ScanOverlay.SNAP else color(f.type), f.open != 0, "${NAMES[f.type]} ${size(f.x1 - f.x0, f.y1 - f.y0)}")
                if (doMark) takeOver()
            }
            ScanGeometry.Step.OBJECTS -> {
                val k = kind; val wall = if (k.ceiling) null else geo.wallHit(ray, geo.height); val ceil = if (k.ceiling) geo.ceilingHit(ray) else null; val ok = wall != null || ceil != null; val first = geo.pendingHit
                val count = geo.openings.size + geo.devices.size; val edit = if (k.id == "aendern" && wall != null) geo.aimed(wall) else null; aimed = edit
                val sh = if (stdOn && k.id in STD_KINDS && wall != null) ScanGeometry.stdHeight(wall.y, std.filterKeys { it != "tuer" && it != "ecke" }) else null; val y = sh?.second?.coerceAtMost(geo.height) ?: wall?.y ?: 0f
                val so = if (sh != null && wall != null) geo.stdOffset(wall.edge, wall.off, y, std.getValue("tuer") / 100, std.getValue("ecke") / 100) else null; val x = so ?: wall?.off ?: 0f; if (so != null) aim = Scene.Aim.SNAP
                if (k.id == "aendern") update(edit?.let { NAMES[it.type] } ?: k.name, if (edit == null) "Kreis auf eine Tür oder ein Fenster richten." else "Kreis auf die richtige Kante setzen und „Kante hierher“ antippen.", "Kante hierher", "Fertig ($count)", edit != null, if (edit != null) "Löschen" else "Zurück")
                else update(k.name, if (k.opening) (if (first == null) "Untere Ecke anvisieren und markieren." else "Jetzt die schräg gegenüberliegende obere Ecke markieren.") else if (k.ceiling) "Kreis auf den Anschluss an der Decke richten." else if (sh != null) "Kreis auf die Mitte richten. Höhe ${(sh.second * 100).toInt()} cm${if (so != null) ", Standardabstand" else ""}." else "Kreis auf die Mitte richten und markieren.", if (k.opening && first != null) "Obere Ecke" else if (k.opening) "Untere Ecke" else "Markieren", if (count == 0) "Ohne fertig" else "Fertig ($count)", ok)
                if (ok && so == null) aim = Scene.Aim.OK
                if (first != null && wall != null && wall.edge == first.edge) box(lines, first.edge, first.off, wall.off, first.y, wall.y, k.color, true, ScanOverlay.m(abs(first.off - wall.off)))
                else if (edit != null && wall != null) { val n = geo.nearestSide(edit, wall); val a0 = edit.off - edit.w / 2; val a1 = edit.off + edit.w / 2; val t0 = edit.sill; val t1 = edit.sill + edit.h
                    val (u, v) = when (n) { 0 -> geo.at(edit.edge, wall.off, t0) to geo.at(edit.edge, wall.off, t1); 1 -> geo.at(edit.edge, wall.off, t0) to geo.at(edit.edge, wall.off, t1); 2 -> geo.at(edit.edge, a0, wall.y) to geo.at(edit.edge, a1, wall.y); else -> geo.at(edit.edge, a0, wall.y) to geo.at(edit.edge, a1, wall.y) }
                    lines += Scene.Line(u, v, ScanOverlay.SNAP, 4f, null, true) }
                else if (wall != null && !k.opening && k.id != "aendern") { val foot = geo.at(wall.edge, x, 0f); val top = geo.at(wall.edge, x, y); lines += Scene.Line(foot, top, k.color, 2.5f, ScanOverlay.m(y), true); if (sh != null) dots += Scene.Dot(top, k.color, 5f) }
                if (doMark) {
                    if (k.id == "aendern") { if (edit != null && wall != null && !geo.moveSide(edit, wall)) say("So würde die Öffnung zu klein.") }
                    else if (k.opening && wall != null) geo.markOpening(k.id, wall)?.let(::say) else if (wall != null) geo.addDevice(Device(k.id, wall.edge, x, y, P2(0f, 0f), sh?.first)) else if (ceil != null) geo.addDevice(Device(k.id, null, 0f, 0f, ceil))
                    lastUi = ""
                }
            }
        }
        val shut = geo.step != ScanGeometry.Step.CORNERS
        if (anchor === a && a != null || shut) {
            for (i in 0 until if (shut) c.size else maxOf(0, c.size - 1)) lines += Scene.Line(c[i].up(), c[(i + 1) % c.size].up(), ORANGE, 4f, ScanOverlay.m(geo.len(i)))
            if (geo.height > 0) for (i in c.indices) { lines += Scene.Line(c[i].up(), c[i].up(geo.height), 0xCCFFFFFF.toInt(), 2f); lines += Scene.Line(c[i].up(geo.height), c[(i + 1) % c.size].up(geo.height), 0xCCFFFFFF.toInt(), 2f) }
            c.forEach { dots += Scene.Dot(it.up(), ORANGE, 7f) }
            if (geo.step == ScanGeometry.Step.OBJECTS) for (q in geo.openings) box(lines, q.edge, q.off - q.w / 2, q.off + q.w / 2, q.sill, q.sill + q.h, color(q.type), false, "${NAMES[q.type]} ${size(q.w, q.h)}")
            for (d in geo.devices) kinds.first { it.id == d.type }.let { k -> dots += Scene.Dot(if (d.edge != null) geo.at(d.edge, d.off, d.y) else d.p.up(geo.height), k.color, 8f, k.name) }
        }
        overlay.scene = Scene(vp, lines, dots, aim); overlay.postInvalidate()
    }
    private fun P2.up(y: Float = 0f) = V3(x, y, z)
    private fun box(out: MutableList<Scene.Line>, e: Int, x0: Float, x1: Float, y0: Float, y1: Float, col: Int, dash: Boolean, t: String) {
        val p = listOf(geo.at(e, x0, y0), geo.at(e, x1, y0), geo.at(e, x1, y1), geo.at(e, x0, y1)); for (i in 0..3) out += Scene.Line(p[i], p[(i + 1) % 4], col, 3.5f, if (i == 2) t else null, dash)
    }
    private var aimed: Opening? = null
    private fun removeAimed(): Boolean { val o = aimed ?: return false; aimed = null; if (geo.step != ScanGeometry.Step.OBJECTS || kind.id != "aendern") return false; geo.remove(o); return true }
    private fun color(type: String) = kinds.first { it.id == if (type.startsWith("tuer") || type == "durchgang") "tuer" else "fenster" }.color
    private fun size(w: Float, h: Float) = String.format(java.util.Locale.GERMANY, "%.0f × %.0f cm", w * 100, h * 100)
    private fun filming() { geo.step = ScanGeometry.Step.WALLS; walls.start(geo.corners, geo.height) }
    private fun takeOver() { val n = geo.step; walls.finish { f -> onGl { if (geo.step == n) { geo.take(f); geo.step = ScanGeometry.Step.OBJECTS; lastUi = "" } } } }
    private fun advance() {
        when (geo.step) {
            ScanGeometry.Step.CORNERS -> geo.close()?.let(::say) ?: walls.warmUp()
            ScanGeometry.Step.HEIGHT -> { geo.height = 2.5f; filming() }
            ScanGeometry.Step.WALLS -> takeOver()
            ScanGeometry.Step.OBJECTS -> { val j = geo.toJson(); ui { setResult(RESULT_OK, Intent().putExtra("scan", j)); finish() } }
        }
        lastUi = ""
    }
    private fun update(t: String, i: String, m: String, n: String?, on: Boolean, back: String = "Zurück") {
        val st = geo.step; val key = "$st|$t|$i|$m|$n|$on|$back"; if (key == lastUi) return
        if (System.currentTimeMillis() < hold && st == shown) { ui { mark.isEnabled = on; mark.alpha = if (on) 1f else .55f }; return }
        lastUi = key; shown = st; ui { show(st, t, i, m, n, on, back) }
    }

    private companion object { const val ORANGE = 0xFFC2521A.toInt(); const val INK = 0xFF1E2F38.toInt()
        val STD_KINDS = setOf("steckdose", "aus", "lan", "tae", "sat")
        val NAMES = mapOf("tuer" to "Tür", "tuer2" to "Doppeltür", "durchgang" to "Durchgang", "fenster" to "Fenster", "fenster2" to "Fenster", "balkon" to "Balkontür", "terrasse" to "Terrassentür") }
}
