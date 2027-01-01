package de.raumstrom.app

import android.content.Context
import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.graphics.ImageDecoder
import android.graphics.Matrix
import android.media.ExifInterface
import android.net.Uri
import android.os.Build
import java.io.ByteArrayOutputStream
import java.io.File
import java.io.InputStream
import kotlin.math.max

/** Ein Foto, aufrecht gedreht: voll aufgelöst zum Lesen (rgb) und verkleinert als JPEG zum Anzeigen (small). */
class Photo private constructor(val rgb: Rgb, val small: ByteArray) {
    companion object {
        private const val FULL = 4096; private const val VIEW = 1600; private const val WALL = 2048

        /** uri null: die Datei f. Sonst ein Bild einer anderen App, nie eine Datei von Raumader selbst. */
        fun load(c: Context, uri: Uri?, f: File): Photo {
            val b = decode(c, uri, f, FULL)
            val px = IntArray(b.width * b.height).also { b.getPixels(it, 0, b.width, 0, 0, b.width, b.height) }; val k = VIEW.toFloat() / max(b.width, b.height)
            val s = if (k < 1) Bitmap.createScaledBitmap(b, max(1, (b.width * k).toInt()), max(1, (b.height * k).toInt()), true) else b
            val out = ByteArrayOutputStream(); s.compress(Bitmap.CompressFormat.JPEG, 82, out); val r = Photo(Rgb(b.width, b.height, px), out.toByteArray()); if (s !== b) s.recycle(); b.recycle(); return r
        }

        class Wall(val jpeg: ByteArray, val w: Int, val h: Int, val at: Long)
        /** Foto für eine Wand: aufrecht, auf 2048 Punkte verkleinert und neu gespeichert. Ort und Kameradaten fallen dabei weg, nur das Aufnahmedatum bleibt. */
        fun wall(c: Context, uri: Uri?, f: File): Wall {
            val b = decode(c, uri, f, WALL); val k = WALL.toFloat() / max(b.width, b.height)
            val s = if (k < 1) Bitmap.createScaledBitmap(b, max(1, (b.width * k).toInt()), max(1, (b.height * k).toInt()), true) else b
            val out = ByteArrayOutputStream(); s.compress(Bitmap.CompressFormat.JPEG, 82, out); val w = s.width; val h = s.height; if (s !== b) s.recycle(); b.recycle()
            return Wall(out.toByteArray(), w, h, taken { if (uri == null) f.inputStream() else c.contentResolver.openInputStream(uri)!! })
        }
        private fun taken(open: () -> InputStream): Long { val now = System.currentTimeMillis()
            return runCatching { open().use { java.text.SimpleDateFormat("yyyy:MM:dd HH:mm:ss", java.util.Locale.ROOT).parse(ExifInterface(it).getAttribute(ExifInterface.TAG_DATETIME_ORIGINAL)!!)!!.time } }.getOrNull()?.takeIf { it in 946_684_800_000..now } ?: now
        }
        /** Kleine Fassung für die Übersicht. */
        fun thumb(jpeg: ByteArray): ByteArray {
            val b = BitmapFactory.decodeByteArray(jpeg, 0, jpeg.size, BitmapFactory.Options().apply { inSampleSize = 4 }) ?: return jpeg
            return ByteArrayOutputStream().also { b.compress(Bitmap.CompressFormat.JPEG, 80, it); b.recycle() }.toByteArray()
        }

        private fun decode(c: Context, uri: Uri?, f: File, most: Int): Bitmap {
            require(uri == null || uri.scheme == "content" && uri.authority != "${c.packageName}.files")
            return if (Build.VERSION.SDK_INT >= 28) ImageDecoder.decodeBitmap(if (uri == null) ImageDecoder.createSource(f) else ImageDecoder.createSource(c.contentResolver, uri)) { d, i, _ ->
                d.allocator = ImageDecoder.ALLOCATOR_SOFTWARE; val m = max(i.size.width, i.size.height)
                if (m > most) d.setTargetSize(max(1, i.size.width * most / m), max(1, i.size.height * most / m))
            } else old(most) { if (uri == null) f.inputStream() else c.contentResolver.openInputStream(uri)!! }
        }

        /** Vor Android 9 liest Android die Drehung der Kamera nicht selbst aus. */
        private fun old(most: Int, open: () -> InputStream): Bitmap {
            val o = BitmapFactory.Options().apply { inJustDecodeBounds = true }; open().use { BitmapFactory.decodeStream(it, null, o) }; require(o.outWidth > 0)
            var n = 1; while (max(o.outWidth, o.outHeight) / n > most) n *= 2
            val b = open().use { BitmapFactory.decodeStream(it, null, BitmapFactory.Options().apply { inSampleSize = n }) }!!
            val turn = when (runCatching { open().use { ExifInterface(it).getAttributeInt(ExifInterface.TAG_ORIENTATION, 1) } }.getOrDefault(1)) { ExifInterface.ORIENTATION_ROTATE_90 -> 90f; ExifInterface.ORIENTATION_ROTATE_180 -> 180f; ExifInterface.ORIENTATION_ROTATE_270 -> 270f; else -> return b }
            return Bitmap.createBitmap(b, 0, 0, b.width, b.height, Matrix().apply { postRotate(turn) }, true).also { if (it !== b) b.recycle() }
        }
    }
}
