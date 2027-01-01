package app.gps

import android.app.Activity
import android.content.Intent
import android.net.Uri
import android.os.Build
import android.os.Bundle
import android.os.Handler
import android.os.Looper
import android.provider.OpenableColumns
import android.view.View
import android.webkit.MimeTypeMap
import android.widget.TextView
import android.widget.Toast
import org.json.JSONObject
import java.io.File
import java.util.UUID
import kotlin.concurrent.thread

/** 다른 앱에서 공유한 글, 링크, 사진을 페이지로 만든다. */
class ShareActivity : Activity() {
    private val main = Handler(Looper.getMainLooper())

    override fun onCreate(b: Bundle?) {
        super.onCreate(b)
        if (Store.server == null) { Toast.makeText(this, "GPS 서버 주소를 먼저 정해 주세요", Toast.LENGTH_LONG).show(); startActivity(Intent(this, SetupActivity::class.java)); finish(); return }
        setContentView(R.layout.a_saved); fitInsets(findViewById(R.id.root))
        findViewById<View>(R.id.root).setOnClickListener { finish() }
        say("저장하고 있어요")
        if (b != null) { finish(); return } // 화면이 다시 만들어져도 두 번 저장하지 않는다
        thread {
            try {
                val op = op() ?: return@thread runOnUiThread { Toast.makeText(this, "저장할 내용이 없어요", Toast.LENGTH_SHORT).show(); finish() }
                Sync.push(applicationContext, op) { runOnUiThread { done(op) } }
                main.postDelayed({ done(op) }, 6000)
            } catch (_: Exception) { runOnUiThread { Toast.makeText(this, "공유한 내용을 읽지 못했어요", Toast.LENGTH_SHORT).show(); finish() } }
        }
    }

    private var told = false
    private fun done(op: JSONObject) {
        if (told) return; told = true
        val id = op.str("_id")
        val text = when { op.has("_sent") -> "GPS에 저장했어요"; op.has("_fail") -> "서버가 받지 않았어요. 빠른 메모에 남겨 둘게요"; Store.signedOut -> "앱에서 로그인하면 저장할게요"; else -> "연결되면 GPS에 저장할게요" }
        if (isFinishing || isDestroyed) { Toast.makeText(applicationContext, text, Toast.LENGTH_SHORT).show(); return }
        say(text)
        if (id != null) findViewById<View>(R.id.open).apply { visibility = View.VISIBLE; setOnClickListener { startActivity(Links.intent(this@ShareActivity, id)); finish() } }
        main.postDelayed({ finish() }, 4500)
    }
    private fun say(t: String) { findViewById<TextView>(R.id.msg).text = t }
    override fun onDestroy() { super.onDestroy(); main.removeCallbacksAndMessages(null) }

    private fun op(): JSONObject? {
        val subject = intent.getStringExtra(Intent.EXTRA_SUBJECT)?.trim().orEmpty(); val text = intent.getCharSequenceExtra(Intent.EXTRA_TEXT)?.toString()?.trim().orEmpty()
        val op = JSONObject().put("op", "create").put("type", "page")
        val images = streams()
        val first = text.lineSequence().firstOrNull { it.isNotBlank() }?.trim().orEmpty()
        val title = subject.ifEmpty { first }.take(200)
        // 첫 줄을 제목으로 썼으면 본문에서는 뺀다. 링크 하나뿐이면 눌러 볼 수 있게 본문에도 남긴다.
        val body = if (subject.isNotEmpty() || first.length > 200 || first.startsWith("http")) text else text.substringAfter(first, "").trim()
        if (images.isEmpty()) { if (title.isEmpty()) return null; op.put("title", title); if (body.isNotEmpty()) op.put("body", body); return op }
        val dir = File(filesDir, "outbox").apply { mkdirs() }; val names = ArrayList<String>(); var mime = "image/jpeg"; var label = ""
        for (u in images.take(20)) {
            mime = contentResolver.getType(u)?.takeIf { it.startsWith("image/") } ?: intent.type?.takeIf { it.startsWith("image/") && '*' !in it } ?: "image/jpeg"
            val shown = contentResolver.query(u, arrayOf(OpenableColumns.DISPLAY_NAME), null, null, null)?.use { if (it.moveToFirst()) it.getString(0) else null }
            val ext = MimeTypeMap.getSingleton().getExtensionFromMimeType(mime) ?: "jpg"
            val name = (shown ?: "photo.$ext").replace(Regex("""[/\\\n_]"""), "-").takeLast(80).let { if ('.' in it) it else "$it.$ext" }
            val f = UUID.randomUUID().toString().take(8) + "_" + name
            contentResolver.openInputStream(u)?.use { i -> File(dir, f).outputStream().use { i.copyTo(it) } } ?: continue
            names += f; if (label.isEmpty()) label = name.substringBeforeLast('.')
        }
        if (names.isEmpty()) return null
        return op.put("title", title.ifEmpty { label }).put("_file", names.joinToString("\n")).put("_mime", mime).put("_text", body)
    }
    @Suppress("DEPRECATION") private fun streams(): List<Uri> = (if (intent.action == Intent.ACTION_SEND_MULTIPLE) intent.getParcelableArrayListExtra<Uri>(Intent.EXTRA_STREAM).orEmpty() else listOfNotNull(intent.getParcelableExtra<Uri>(Intent.EXTRA_STREAM)))
        .filter { it.scheme == "content" && it.authority != packageName }
}
