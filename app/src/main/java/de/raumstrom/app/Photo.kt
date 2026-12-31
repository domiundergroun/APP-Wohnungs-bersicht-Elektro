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
        private const val FULL = 4096; private const val VIEW = 1600

        /** uri null: die Datei f. Sonst ein Bild einer anderen App, nie eine Datei von Raumader selbst. */
        fun load(c: Context, uri: Uri?, f: File): Photo {
            require(uri == null || uri.scheme == "content" && uri.authority != "${c.packageName}.files")
            val b = if (Build.VERSION.SDK_INT >= 28) ImageDecoder.decodeBitmap(if (uri == null) ImageDecoder.createSource(f) else ImageDecoder.createSource(c.contentResolver, uri)) { d, i, _ ->
                d.allocator = ImageDecoder.ALLOCATOR_SOFTWARE; val m = max(i.size.width, i.size.height)
                if (m > FULL) d.setTargetSize(max(1, i.size.width * FULL / m), max(1, i.size.height * FULL / m))
            } else old { if (uri == null) f.inputStream() else c.contentResolver.openInputStream(uri)!! }
            val px = IntArray(b.width * b.height).also { b.getPixels(it, 0, b.width, 0, 0, b.width, b.height) }; val k = VIEW.toFloat() / max(b.width, b.height)
            val s = if (k < 1) Bitmap.createScaledBitmap(b, max(1, (b.width * k).toInt()), max(1, (b.height * k).toInt()), true) else b
            val out = ByteArrayOutputStream(); s.compress(Bitmap.CompressFormat.JPEG, 82, out); val r = Photo(Rgb(b.width, b.height, px), out.toByteArray()); if (s !== b) s.recycle(); b.recycle(); return r
        }

        /** Vor Android 9 liest Android die Drehung der Kamera nicht selbst aus. */
        private fun old(open: () -> InputStream): Bitmap {
            val o = BitmapFactory.Options().apply { inJustDecodeBounds = true }; open().use { BitmapFactory.decodeStream(it, null, o) }; require(o.outWidth > 0)
            var n = 1; while (max(o.outWidth, o.outHeight) / n > FULL) n *= 2
            val b = open().use { BitmapFactory.decodeStream(it, null, BitmapFactory.Options().apply { inSampleSize = n }) }!!
            val turn = when (runCatching { open().use { ExifInterface(it).getAttributeInt(ExifInterface.TAG_ORIENTATION, 1) } }.getOrDefault(1)) { ExifInterface.ORIENTATION_ROTATE_90 -> 90f; ExifInterface.ORIENTATION_ROTATE_180 -> 180f; ExifInterface.ORIENTATION_ROTATE_270 -> 270f; else -> return b }
            return Bitmap.createBitmap(b, 0, 0, b.width, b.height, Matrix().apply { postRotate(turn) }, true).also { if (it !== b) b.recycle() }
        }
    }
}
