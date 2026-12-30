package de.raumstrom.app

import android.content.Context
import android.graphics.Canvas
import android.graphics.Color
import android.graphics.Paint
import android.graphics.Path
import android.graphics.Typeface
import android.view.View
import java.util.Locale

/** Momentaufnahme aus dem GL-Thread, die der UI-Thread zeichnet. */
class Scene(val vp: FloatArray, val lines: List<Line>, val dots: List<Dot>, val aim: Aim) {
    class Line(val a: V3, val b: V3, val color: Int, val width: Float, val label: String? = null, val dashed: Boolean = false)
    class Dot(val p: V3, val color: Int, val r: Float, val label: String? = null)
    enum class Aim { SEARCH, OK, SNAP }
}

class ScanOverlay(ctx: Context) : View(ctx) {
    @Volatile var scene: Scene? = null
    private val dp = resources.displayMetrics.density
    private val line = Paint(Paint.ANTI_ALIAS_FLAG).apply { style = Paint.Style.STROKE; strokeCap = Paint.Cap.ROUND }
    private val fill = Paint(Paint.ANTI_ALIAS_FLAG)
    private val text = Paint(Paint.ANTI_ALIAS_FLAG).apply { color = Color.WHITE; textSize = 15 * dp; typeface = Typeface.create("sans-serif-medium", Typeface.NORMAL); textAlign = Paint.Align.CENTER }
    private val dash = android.graphics.DashPathEffect(floatArrayOf(9 * dp, 8 * dp), 0f)

    private fun clip(m: FloatArray, p: V3) = FloatArray(4) { m[it] * p.x + m[4 + it] * p.y + m[8 + it] * p.z + m[12 + it] }
    private fun sx(c: FloatArray) = (c[0] / c[3] + 1) / 2 * width
    private fun sy(c: FloatArray) = (1 - c[1] / c[3]) / 2 * height

    override fun onDraw(cv: Canvas) {
        val s = scene ?: return
        for (l in s.lines) {
            var a = clip(s.vp, l.a); var b = clip(s.vp, l.b); val near = 0.05f
            if (a[3] < near && b[3] < near) continue
            if (a[3] < near) { val k = (near - a[3]) / (b[3] - a[3]); a = FloatArray(4) { a[it] + (b[it] - a[it]) * k } }
            if (b[3] < near) { val k = (near - b[3]) / (a[3] - b[3]); b = FloatArray(4) { b[it] + (a[it] - b[it]) * k } }
            line.pathEffect = if (l.dashed) dash else null
            line.color = 0x66000000; line.strokeWidth = (l.width + 2.5f) * dp; cv.drawLine(sx(a), sy(a), sx(b), sy(b), line)
            line.color = l.color; line.strokeWidth = l.width * dp; cv.drawLine(sx(a), sy(a), sx(b), sy(b), line)
            if (l.label != null) tag(cv, l.label, (sx(a) + sx(b)) / 2, (sy(a) + sy(b)) / 2, l.color)
        }
        for (d in s.dots) {
            val c = clip(s.vp, d.p); if (c[3] < 0.05f) continue
            fill.color = Color.WHITE; cv.drawCircle(sx(c), sy(c), (d.r + 2.5f) * dp, fill); fill.color = d.color; cv.drawCircle(sx(c), sy(c), d.r * dp, fill)
            if (d.label != null) tag(cv, d.label, sx(c), sy(c) - (d.r + 18) * dp, d.color)
        }
        val x = width / 2f; val y = height / 2f; val r = 21 * dp
        val col = when (s.aim) { Scene.Aim.SEARCH -> 0xB3FFFFFF.toInt(); Scene.Aim.OK -> Color.WHITE; Scene.Aim.SNAP -> SNAP }
        line.pathEffect = null
        for ((c, w) in listOf(0x66000000 to 5.5f, col to 2.6f)) { line.color = c; line.strokeWidth = w * dp; cv.drawCircle(x, y, r, line); for ((dx, dy) in listOf(1 to 0, -1 to 0, 0 to 1, 0 to -1)) cv.drawLine(x + dx * r, y + dy * r, x + dx * (r + 9 * dp), y + dy * (r + 9 * dp), line) }
        if (s.aim != Scene.Aim.SEARCH) { fill.color = col; cv.drawCircle(x, y, 3.2f * dp, fill) }
    }
    private fun tag(cv: Canvas, t: String, x: Float, y: Float, color: Int) {
        val w = text.measureText(t) / 2 + 10 * dp; fill.color = darker(color); cv.drawRoundRect(x - w, y - 13 * dp, x + w, y + 13 * dp, 13 * dp, 13 * dp, fill); cv.drawText(t, x, y + 5.3f * dp, text)
    }
    private fun darker(c: Int) = Color.rgb((Color.red(c) * .72f).toInt(), (Color.green(c) * .72f).toInt(), (Color.blue(c) * .72f).toInt())

    companion object {
        val SNAP = Color.rgb(74, 214, 138)
        fun m(v: Float) = String.format(Locale.GERMANY, "%.2f m", v)
    }
}
