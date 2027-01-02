package app.gps

import android.annotation.SuppressLint
import android.content.Context
import android.content.SharedPreferences
import android.net.Uri
import org.json.JSONArray
import org.json.JSONObject
import java.io.File
import java.time.LocalDate
import java.util.UUID

/** 기기에 남겨 둔 서버 응답과 아직 보내지 못한 변경. 위젯은 여기만 보고 그린다. */
@SuppressLint("StaticFieldLeak")
object Store {
    private lateinit var ctx: Context
    lateinit var prefs: SharedPreferences private set
    private val dir get() = ctx.filesDir
    private var base: JSONObject? = null
    private var loaded = false
    private var ops: MutableList<JSONObject>? = null
    private var state: State? = null
    private val pages = HashMap<String, JSONObject?>()
    private val months = HashMap<String, JSONObject?>()

    fun init(c: Context) {
        ctx = c.applicationContext; prefs = ctx.getSharedPreferences("gps", Context.MODE_PRIVATE)
        // 주소를 넣어 빌드한 앱은 주소를 묻지 않고 바로 연다
        if (!prefs.contains("server")) origin(BuildConfig.SERVER)?.let { prefs.edit().putString("server", it).apply() }
    }

    // ── 서버 주소 ──
    val server: String? get() = prefs.getString("server", null)

    /** 입력한 주소를 `https://host[:port]` 모양으로 정리한다. 쓸 수 없는 주소면 null. */
    fun origin(text: String): String? {
        val t = text.trim().let { if ("://" in it) it else "https://$it" }
        val u = Uri.parse(t)
        val host = u.host?.lowercase() ?: return null
        if (u.userInfo != null || !Regex("""[a-z0-9.\-]+|\[[0-9a-f:]+]""").matches(host)) return null
        val scheme = u.scheme?.lowercase()
        val local = host == "localhost" || host == "127.0.0.1" || host == "10.0.2.2"
        if (scheme != "https" && !(scheme == "http" && local)) return null
        val port = u.port
        val tail = if (port == -1 || (scheme == "https" && port == 443) || (scheme == "http" && port == 80)) "" else ":$port"
        return "$scheme://$host$tail"
    }

    fun sameOrigin(url: String?): Boolean { val s = server ?: return false; return url != null && "://" in url && origin(url) == s }

    @Synchronized fun setServer(origin: String) {
        if (origin == server) return
        forget() // 다른 서버의 내용과 섞이지 않게 비운다
        prefs.edit().putString("server", origin).apply()
    }

    /** 받아 둔 내용의 주인. 계정이 생기기 전에 받은 것은 서버 주인(owner)의 것이고, 받아 둔 것이 없으면 null. */
    val user: String? @Synchronized get() = base()?.let { it.str("user") ?: "owner" }

    /** 받아 둔 내용과 보내지 못한 변경을 모두 비운다. */
    @Synchronized fun forget() {
        dir.listFiles()?.filter { it.name.startsWith("page_") || it.name.startsWith("month_") || it.name in setOf("widget.json", "queue.json", "covers", "outbox") }?.forEach { it.deleteRecursively() }
        base = null; loaded = false; ops = null; state = null; pages.clear(); months.clear()
        prefs.edit().remove("etag").remove("on").remove("auth").apply()
    }

    /** 로그인이 풀렸는지. */
    var signedOut: Boolean
        get() = prefs.getBoolean("auth", false)
        set(v) { if (v != signedOut) prefs.edit().putBoolean("auth", v).apply() }

    // ── 받아 둔 데이터 ──
    private fun read(name: String): JSONObject? = try { File(dir, name).takeIf { it.exists() }?.let { JSONObject(it.readText()) } } catch (_: Exception) { null }
    private fun write(name: String, text: String) { val t = File(dir, "$name.tmp"); t.writeText(text); t.renameTo(File(dir, name)) }

    private fun base(): JSONObject? { if (!loaded) { base = read("widget.json"); loaded = true }; return base }
    val rev: Long @Synchronized get() = base()?.optLong("rev", -1) ?: -1
    val dataDate: String? get() = prefs.getString("on", null)

    @Synchronized fun saveWidget(text: String, on: String, etag: String?) {
        val j = JSONObject(text); j.getJSONArray("goals") // 모양이 다르면 저장하지 않는다
        write("widget.json", text); base = j; loaded = true; state = null
        prefs.edit().putString("on", on).putString("etag", etag).apply()
    }

    @Synchronized fun page(id: String): JSONObject? = pages.getOrPut(id) { read("page_$id.json") }
    @Synchronized fun savePage(id: String, text: String) { val j = JSONObject(text); write("page_$id.json", text); pages[id] = j }
    @Synchronized fun month(key: String): JSONObject? = months.getOrPut(key) { read("month_$key.json") }
    @Synchronized fun saveMonth(key: String, rev: Long, days: JSONObject) {
        val j = JSONObject().put("rev", rev).put("days", days); write("month_$key.json", j.toString()); months[key] = j; state = null
    }
    @Synchronized fun prune(keepPages: Set<String>, keepMonths: Set<String>) {
        dir.listFiles()?.forEach { f ->
            val n = f.name.removeSuffix(".json")
            if (n.startsWith("page_") && n.drop(5) !in keepPages) { f.delete(); pages.remove(n.drop(5)) }
            if (n.startsWith("month_") && n.drop(6) !in keepMonths) { f.delete(); months.remove(n.drop(6)) }
        }
    }

    // ── 보낼 변경 ──
    // 각 항목: 서버에 보낼 본문 + `_`로 시작하는 기기 전용 칸(_key, _sent, _fail, _file, _mime)
    private fun ops(): MutableList<JSONObject> = ops ?: (read("queue.json")?.optJSONArray("ops")?.objects()?.toMutableList() ?: mutableListOf()).also { ops = it }
    private fun saveOps() { write("queue.json", JSONObject().put("ops", JSONArray(ops())).toString()); state = null }

    @Synchronized fun enqueue(op: JSONObject): String {
        val key = UUID.randomUUID().toString(); val kind = op.optString("op")
        // 같은 곳을 여러 번 누르면 마지막 것만 보낸다
        if (kind != "create") ops().removeAll { !it.has("_sent") && !it.has("_flying") && it.optString("op") == kind && it.optString("id") == op.optString("id") && it.optString("block") == op.optString("block") }
        ops().add(op.put("_key", key)); saveOps(); return key
    }
    @Synchronized fun nextOp(): JSONObject? = ops().firstOrNull { !it.has("_sent") && !it.has("_fail") }?.also { it.put("_flying", true) }
    @Synchronized fun landed(op: JSONObject) { op.remove("_flying") }
    @Synchronized fun opSent(op: JSONObject, id: String?) { op.remove("_flying"); op.put("_sent", true); id?.let { op.put("_id", it) }; saveOps() }
    @Synchronized fun opChanged(op: JSONObject) { op.remove("_flying"); saveOps() }
    /** 서버가 거절한 변경. 체크는 되돌리고, 새로 쓴 글은 잃지 않게 남겨 둔다. */
    @Synchronized fun opRejected(op: JSONObject) { op.remove("_flying"); if (op.optString("op") == "create") op.put("_fail", true) else ops().remove(op); saveOps() }
    /** 보낸 변경이 들어간 새 데이터를 받았으니 겹쳐 그릴 필요가 없다. 페이지의 체크는 여기 들어 있지 않으므로 그 페이지를 다시 받을 때까지 남긴다. */
    @Synchronized fun dropSent(pages: Set<String>) { if (ops().removeAll { it.has("_sent") && !(it.optString("op") == "check" && it.optString("id") in pages) }) saveOps() }
    @Synchronized fun dropSentChecks(page: String) { if (ops().removeAll { sentCheck(it, page) }) saveOps() }
    @Synchronized fun hasSentChecks(page: String) = ops().any { sentCheck(it, page) }
    private fun sentCheck(o: JSONObject, page: String) = o.has("_sent") && o.optString("op") == "check" && o.optString("id") == page
    @Synchronized fun takeFailed(): JSONObject? = ops().firstOrNull { it.has("_fail") && !it.has("_file") }?.also { ops().remove(it); saveOps() }
    @Synchronized fun hasUnsent() = ops().any { !it.has("_sent") && !it.has("_fail") }

    // ── 화면에 쓸 상태 = 받은 데이터 + 아직 반영되지 않은 변경 ──
    @Synchronized fun state(): State? {
        val b = base() ?: return null
        val today = LocalDate.now().toString()
        state?.let { if (it.today == today) return it }
        return State.build(b, ops().filter { !it.has("_fail") }, months.values.filterNotNull(), today, dataDate).also { state = it }
    }
    /** 고른 테마 색. 고르지 않았으면 null이고 리소스의 색을 그대로 쓴다. */
    val tint get() = state()?.tint
    @Synchronized fun pendingChecks(page: String): Map<String, Boolean> =
        ops().filter { it.optString("op") == "check" && it.optString("id") == page }.associate { it.optString("block") to it.optBoolean("checked") }
    @Synchronized fun invalidate() { state = null }
}

fun JSONArray.objects(): List<JSONObject> = (0 until length()).mapNotNull { optJSONObject(it) }
fun JSONArray.strings(): List<String> = (0 until length()).map { optString(it) }
fun JSONObject.str(k: String): String? = if (isNull(k)) null else optString(k).ifEmpty { null }
