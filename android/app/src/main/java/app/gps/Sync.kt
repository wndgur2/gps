package app.gps

import android.app.job.JobInfo
import android.app.job.JobParameters
import android.app.job.JobScheduler
import android.app.job.JobService
import android.content.ComponentName
import android.content.Context
import android.net.Uri
import android.os.SystemClock
import android.util.Log
import org.json.JSONObject
import java.io.File
import java.io.IOException
import java.time.LocalDate
import java.time.YearMonth
import java.util.concurrent.Executors

/** 보내기와 받기를 한 줄로 세워서 처리한다. 보내기가 끝난 뒤에 받으므로 늦게 온 옛 응답이 새 체크를 덮지 않는다. */
object Sync {
    private val line = Executors.newSingleThreadExecutor()
    @Volatile private var last = 0L
    private val waiting = ArrayList<(Boolean) -> Unit>() // 아직 시작하지 않은 한 번에 함께 얹힌 요청들
    private var queued = false

    fun refresh(c: Context, minGap: Long = 0, done: ((Boolean) -> Unit)? = null) {
        val ctx = c.applicationContext
        if (Store.server == null || (minGap > 0 && last != 0L && SystemClock.elapsedRealtime() - last < minGap)) { done?.invoke(true); return }
        synchronized(waiting) { done?.let { waiting += it }; if (queued) return; queued = true }
        line.execute {
            val calls = synchronized(waiting) { queued = false; waiting.toList().also { waiting.clear() } }
            val ok = try { run(ctx) } catch (e: Exception) { Log.w("GPS", "sync ${e.javaClass.simpleName}"); false }
            calls.forEach { it(ok) }
        }
    }

    /** 바꾼 것을 먼저 쌓고 화면을 고친 다음 보낸다. */
    fun push(c: Context, op: JSONObject, first: Int = 0, done: ((Boolean) -> Unit)? = null): String {
        val key = Store.enqueue(op)
        Widgets.updateAll(c, first = first)
        retryLater(c) // 보내는 도중에 앱이 내려가도 이어서 보낸다
        refresh(c, done = done)
        return key
    }

    private fun run(c: Context): Boolean {
        val ok = try { try { flush(c); fetch(c) } catch (_: Net.OtherUser) { Reminders.clear(c); Store.forget(); Widgets.updateAll(c, force = true); fetch(c) }; true } catch (_: Net.SignedOut) { Store.signedOut = true; Widgets.updateAll(c); true } catch (_: IOException) { false }
        if (ok) last = SystemClock.elapsedRealtime()
        if (Store.hasUnsent()) retryLater(c) else c.getSystemService(JobScheduler::class.java).cancel(FLUSH)
        return ok
    }

    private fun flush(c: Context) {
        while (true) {
            val op = Store.nextOp() ?: return
            try {
                op.str("_file")?.let { name -> if (!op.has("body")) { if (!upload(c, op, name)) { Store.opRejected(op); return@let } } }
                if (op.has("_fail")) continue
                val body = JSONObject(); op.keys().forEach { if (!it.startsWith("_")) body.put(it, op.get(it)) }
                if (op.optString("op") == "create") body.put("newId", op.optString("_key")) // 응답을 못 받고 다시 보내도 두 번 만들어지지 않는다
                val r = Net.call("/api/quick", body.toString().toByteArray())
                when {
                    r.code in 200..299 -> Store.opSent(op, try { JSONObject(r.text).str("id") } catch (_: Exception) { null })
                    r.code == 408 || r.code == 429 || r.code >= 500 || r.code in 300..399 -> throw IOException("later")
                    op.has("link") -> { op.remove("link"); Store.opChanged(op) } // 연결할 목표가 사라졌으면 글만이라도 남긴다
                    else -> { Store.opRejected(op); Widgets.updateAll(c) }
                }
            } finally { Store.landed(op) }
        }
    }

    private fun upload(c: Context, op: JSONObject, names: String): Boolean {
        val out = StringBuilder(op.optString("_text"))
        val files = names.split('\n')
        val done = op.optJSONObject("_urls") ?: JSONObject()
        for (name in files) {
            val f = File(c.filesDir, "outbox/$name")
            if (!done.has(name)) {
                if (!f.exists()) return false
                val r = Net.call("/api/upload?name=" + Uri.encode(name.substringAfter('_')), f.readBytes(), op.optString("_mime", "image/jpeg"))
                if (r.code == 408 || r.code == 429 || r.code >= 500) throw IOException("later")
                if (r.code !in 200..299) return false
                done.put(name, JSONObject(r.text).getString("url")); op.put("_urls", done); Store.opChanged(op)
            }
            if (out.isNotEmpty()) out.append("\n\n")
            out.append("![](").append(done.getString(name).replace(" ", "%20").replace("(", "%28").replace(")", "%29")).append(")")
        }
        op.put("body", out.toString()); Store.opChanged(op)
        files.forEach { File(c.filesDir, "outbox/$it").delete() }
        return true
    }

    private fun fetch(c: Context) {
        val on = LocalDate.now().toString()
        val r = Net.call("/api/widget?on=$on", etag = Store.prefs.getString("etag", null).takeIf { Store.dataDate == on && Store.rev >= 0 })
        when (r.code) {
            200 -> try { Store.saveWidget(r.text, on, r.etag) } catch (e: org.json.JSONException) { throw IOException(e) }
            304 -> {}
            else -> throw IOException("http ${r.code}")
        }
        Store.signedOut = false; Store.dropSent(Widgets.pinnedPages(c))
        Widgets.updateAll(c)
        extras(c, fresh = r.code == 200)
        Reminders.sync(c)
        Widgets.scheduleTick(c)
    }

    /** 위젯이 실제로 쓰는 것만 더 받는다: 고정한 페이지, 넘겨 본 달, 배경 그림. */
    private fun extras(c: Context, fresh: Boolean) {
        val pages = Widgets.pinnedPages(c); val months = Widgets.viewedMonths(c); val rev = Store.rev; var changed = false
        for (id in pages) {
            if (!fresh && Store.page(id) != null && !Store.hasSentChecks(id)) continue
            val r = try { Net.call("/api/widget/page/" + Uri.encode(id)) } catch (e: Net.SignedOut) { throw e } catch (e: Net.OtherUser) { throw e } catch (_: IOException) { continue }
            if (r.code == 200) { Store.savePage(id, r.text); Store.dropSentChecks(id); changed = true } else if (r.code == 404) { Store.savePage(id, """{"gone":true}"""); Store.dropSentChecks(id); changed = true }
        }
        for (m in months) if (m != YearMonth.now().toString() && Store.month(m)?.optLong("rev") != rev) {
            val r = try { Net.call("/api/widget?on=$m-01") } catch (e: Net.SignedOut) { throw e } catch (e: Net.OtherUser) { throw e } catch (_: IOException) { continue }
            if (r.code == 200) { Store.saveMonth(m, rev, JSONObject(r.text).optJSONObject("days") ?: JSONObject()); changed = true }
        }
        if (fresh) Store.prune(pages, months)
        Store.state()?.let { if (Covers.fetch(c, it.goals.mapNotNull { g -> g.cover } + (it.favorites + it.recent).mapNotNull { p -> p.cover }, Widgets.any(c))) changed = true }
        if (changed) Widgets.updateAll(c)
    }

    // ── 예약 ──
    // WorkManager 대신 시스템 JobScheduler를 바로 쓴다. 기능은 같고, 위젯 프로세스가 뜰 때 켜야 할 것이 없다.
    private const val PERIODIC = 1
    private const val FLUSH = 2
    private fun job(c: Context, id: Int) = JobInfo.Builder(id, ComponentName(c, SyncJob::class.java)).setRequiredNetworkType(JobInfo.NETWORK_TYPE_ANY).setPersisted(true)

    fun schedule(c: Context) {
        val js = c.getSystemService(JobScheduler::class.java)
        if (js.getPendingJob(PERIODIC) == null) js.schedule(job(c, PERIODIC).setPeriodic(30 * 60_000L, 10 * 60_000L).build())
    }
    private fun retryLater(c: Context) {
        c.getSystemService(JobScheduler::class.java).schedule(job(c, FLUSH).setMinimumLatency(5000).setBackoffCriteria(20_000, JobInfo.BACKOFF_POLICY_EXPONENTIAL).build())
    }
}

class SyncJob : JobService() {
    override fun onStartJob(p: JobParameters): Boolean {
        Widgets.updateAll(this)
        // 네트워크 조건이 채워졌을 때만 불리므로, 실패는 서버 쪽 문제다. 보낼 것이 남았을 때만 다시 잡는다.
        Sync.refresh(this) { ok -> jobFinished(p, !ok && Store.hasUnsent()) }
        return true
    }
    override fun onStopJob(p: JobParameters) = true
}
