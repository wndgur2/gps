package app.gps

import android.webkit.CookieManager
import java.io.ByteArrayOutputStream
import java.io.IOException
import java.io.InputStream
import java.net.HttpURLConnection
import java.net.URL

/** 서버와의 통신. 쿠키는 저장된 서버 주소로만 나가고, 어디에도 기록하지 않는다. */
object Net {
    class Res(val code: Int, val body: ByteArray, val etag: String?, val type: String?) { val text get() = String(body) }
    class SignedOut : IOException("signed out")
    /** 받아 둔 내용의 주인과 지금 로그인한 사람이 다르다. */
    class OtherUser : IOException("other user")

    private fun cookie(server: String): String? = CookieManager.getInstance().getCookie(server)?.split(';')?.map { it.trim() }?.firstOrNull { it.startsWith("gps=") }

    /** [path]는 `/`로 시작하는 서버 안쪽 경로만 받는다. 리다이렉트는 따라가지 않는다. */
    fun call(path: String, body: ByteArray? = null, type: String = "application/json", etag: String? = null, limit: Int = 8 shl 20): Res {
        val server = Store.server ?: throw IOException("no server")
        require(path.startsWith("/") && !path.startsWith("//"))
        val url = URL(server + path)
        if (!Store.sameOrigin(url.toString())) throw IOException("other origin")
        val cookie = cookie(server) ?: throw SignedOut()
        val c = url.openConnection() as HttpURLConnection
        try {
            c.instanceFollowRedirects = false; c.connectTimeout = 6000; c.readTimeout = 15000; c.useCaches = false
            c.setRequestProperty("Cookie", cookie)
            Store.user?.let { c.setRequestProperty("X-GPS-User", it) }
            etag?.let { c.setRequestProperty("If-None-Match", it) }
            if (body != null) {
                c.requestMethod = "POST"; c.doOutput = true; c.setRequestProperty("Content-Type", type)
                c.setFixedLengthStreamingMode(body.size); c.outputStream.use { it.write(body) }
            }
            val code = c.responseCode
            if (code == 401) throw SignedOut()
            if (code == 409) throw OtherUser()
            val data = (if (code >= 400) c.errorStream else c.inputStream)?.use { it.upTo(limit) } ?: ByteArray(0)
            return Res(code, data, c.getHeaderField("ETag"), c.contentType)
        } finally { c.disconnect() }
    }

    /** 바깥 그림. 쿠키 없이 받고, https 안에서만 옮겨 간다. */
    fun image(url: String, limit: Int = 20 shl 20): ByteArray? {
        var u = URL(url)
        repeat(4) {
            if (u.protocol != "https") return null
            val c = u.openConnection() as HttpURLConnection
            try {
                c.instanceFollowRedirects = false; c.connectTimeout = 6000; c.readTimeout = 15000
                when (c.responseCode) {
                    200 -> return c.inputStream.use { it.upTo(limit) }
                    301, 302, 303, 307, 308 -> u = URL(u, c.getHeaderField("Location") ?: return null)
                    else -> return null
                }
            } finally { c.disconnect() }
        }
        return null
    }

    private fun InputStream.upTo(limit: Int): ByteArray {
        val out = ByteArrayOutputStream(); val buf = ByteArray(16384)
        while (true) { val n = read(buf); if (n < 0) return out.toByteArray(); out.write(buf, 0, n); if (out.size() > limit) throw IOException("too large") }
    }
}
