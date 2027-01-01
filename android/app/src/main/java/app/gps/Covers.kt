package app.gps

import android.content.Context
import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.graphics.BitmapShader
import android.graphics.Canvas
import android.graphics.Matrix
import android.graphics.Paint
import android.graphics.Shader
import android.util.LruCache
import java.io.File
import java.io.IOException
import java.security.MessageDigest
import kotlin.math.max

/** 배경 그림. 받을 때 한 번 줄여서 저장하고, 그릴 때는 위젯 크기에 맞춰 잘라 쓴다. */
object Covers {
    private const val MAX = 1280
    private val cache = object : LruCache<String, Bitmap>(12 shl 20) { override fun sizeOf(k: String, v: Bitmap) = v.allocationByteCount }

    private fun file(c: Context, url: String) = File(c.filesDir, "covers/" + MessageDigest.getInstance("SHA-1").digest(url.toByteArray()).joinToString("") { "%02x".format(it) } + ".jpg")
    fun has(c: Context, url: String?) = url != null && file(c, url).exists()

    /** 새로 받은 것이 있으면 true */
    fun fetch(c: Context, urls: List<String>, needed: Boolean): Boolean {
        val keep = urls.toSet(); val names = keep.map { file(c, it).name }.toSet()
        File(c.filesDir, "covers").apply { mkdirs() }.listFiles()?.forEach { if (it.name !in names) it.delete() }
        if (!needed) return false
        var got = false
        for (u in keep) {
            val f = file(c, u); if (f.exists()) continue
            try {
                val bytes = (if (u.startsWith("/")) Net.call(u, limit = 20 shl 20).takeIf { it.code == 200 }?.body else Net.image(u)) ?: continue
                val b = decode(MAX, bytes = bytes) ?: continue
                val t = File(f.path + ".tmp"); t.outputStream().use { b.compress(Bitmap.CompressFormat.JPEG, 86, it) }; got = t.renameTo(f) || got
            } catch (e: Net.SignedOut) { throw e } catch (_: IOException) {} catch (_: IllegalArgumentException) {}
        }
        return got
    }

    private fun decode(maxW: Int, bytes: ByteArray? = null, path: String? = null, minH: Int = 0): Bitmap? {
        val o = BitmapFactory.Options().apply { inJustDecodeBounds = true }
        fun go() = if (bytes != null) BitmapFactory.decodeByteArray(bytes, 0, bytes.size, o) else BitmapFactory.decodeFile(path, o)
        go(); if (o.outWidth <= 0) return null
        var s = 1; while (o.outWidth / (s * 2) >= maxW && o.outHeight / (s * 2) >= minH) s *= 2
        o.inJustDecodeBounds = false; o.inSampleSize = s
        val b = go() ?: return null
        if (bytes == null || b.width <= MAX) return b
        return Bitmap.createScaledBitmap(b, MAX, max(1, b.height * MAX / b.width), true)
    }

    /** [w]×[h] 픽셀로 가운데를 잘라 낸 그림. [radius]가 있으면 모서리를 둥글린다. */
    fun bitmap(c: Context, url: String?, w: Int, h: Int, radius: Float = 0f): Bitmap? {
        if (url == null || w <= 0 || h <= 0) return null
        val key = "$url|$w|$h|$radius"; cache.get(key)?.let { return it }
        val f = file(c, url); if (!f.exists()) return null
        val src = decode(w, path = f.path, minH = h) ?: return null
        val out = Bitmap.createBitmap(w, h, Bitmap.Config.ARGB_8888)
        val k = max(w / src.width.toFloat(), h / src.height.toFloat())
        val m = Matrix().apply { setScale(k, k); postTranslate((w - src.width * k) / 2, (h - src.height * k) / 2) }
        val p = Paint(Paint.ANTI_ALIAS_FLAG or Paint.FILTER_BITMAP_FLAG).apply { shader = BitmapShader(src, Shader.TileMode.CLAMP, Shader.TileMode.CLAMP).apply { setLocalMatrix(m) } }
        Canvas(out).drawRoundRect(0f, 0f, w.toFloat(), h.toFloat(), radius, radius, p)
        cache.put(key, out); return out
    }
}
