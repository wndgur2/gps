package app.gps

import android.app.AlarmManager
import android.app.PendingIntent
import android.appwidget.AppWidgetManager
import android.appwidget.AppWidgetProvider
import android.content.BroadcastReceiver
import android.content.ComponentName
import android.content.Context
import android.content.Intent
import android.net.Uri
import android.os.Build
import android.os.Bundle
import android.os.Handler
import android.os.Looper
import android.os.SystemClock
import android.util.Log
import android.util.SizeF
import android.widget.RemoteViews
import org.json.JSONObject
import java.time.LocalDate
import java.time.LocalDateTime
import java.time.YearMonth
import java.time.ZoneId

enum class Kind(val provider: Class<out Base>) {
    GLANCE(GlanceWidget::class.java), TODAY(TodayWidget::class.java), NEXT(NextWidget::class.java), GPS(GpsWidget::class.java),
    CAL(CalWidget::class.java), WEEK(WeekWidget::class.java), ADD(AddWidget::class.java), RECENT(RecentWidget::class.java),
    PAGE(PageWidget::class.java), PROGRESS(ProgressWidget::class.java), WORRY(WorryWidget::class.java),
}

abstract class Base(private val kind: Kind) : AppWidgetProvider() {
    override fun onUpdate(c: Context, m: AppWidgetManager, ids: IntArray) {
        ids.forEach { Widgets.update(c, m, kind, it, true) }
        if (Store.server == null) return
        Sync.schedule(c); Widgets.scheduleTick(c)
        val p = goAsync(); Sync.refresh(c, minGap = 20_000) { p.finishOnce() }.also { p.finishIn(8000) }
    }
    override fun onAppWidgetOptionsChanged(c: Context, m: AppWidgetManager, id: Int, o: Bundle) { Widgets.update(c, m, kind, id, false) }
    override fun onDeleted(c: Context, ids: IntArray) {
        val e = Store.prefs.edit(); Store.prefs.all.keys.filter { k -> ids.any { k.startsWith("w_${it}_") } }.forEach { e.remove(it) }; e.apply()
        ids.forEach { ListService.rows.remove(it) }
    }
}
class GlanceWidget : Base(Kind.GLANCE)
class TodayWidget : Base(Kind.TODAY)
class NextWidget : Base(Kind.NEXT)
class GpsWidget : Base(Kind.GPS)
class CalWidget : Base(Kind.CAL)
class WeekWidget : Base(Kind.WEEK)
class AddWidget : Base(Kind.ADD)
class RecentWidget : Base(Kind.RECENT)
class PageWidget : Base(Kind.PAGE)
class ProgressWidget : Base(Kind.PROGRESS)
class WorryWidget : Base(Kind.WORRY)

// 방송 수신자는 10초 안에 끝나야 한다. 네트워크가 느리면 먼저 놓아 주고, 남은 일은 예약 작업이 잇는다.
private val finished = java.util.WeakHashMap<BroadcastReceiver.PendingResult, Boolean>()
fun BroadcastReceiver.PendingResult.finishOnce() { synchronized(finished) { if (finished.put(this, true) == null) try { finish() } catch (_: IllegalStateException) {} } }
fun BroadcastReceiver.PendingResult.finishIn(ms: Long) { Handler(Looper.getMainLooper()).postDelayed({ finishOnce() }, ms) }

object Widgets {
    private const val PERF = "GPSPerf" // adb shell setprop log.tag.GPSPerf DEBUG 로 켜면 그리는 시간을 남긴다
    const val TICK = "app.gps.TICK"
    const val SLOT_HOURS = 4

    private fun ids(c: Context, k: Kind): IntArray = AppWidgetManager.getInstance(c).getAppWidgetIds(ComponentName(c, k.provider))
    fun any(c: Context) = Kind.entries.any { ids(c, it).isNotEmpty() }

    // ── 위젯마다 고른 것 ──
    fun pref(id: Int, k: String): String? = Store.prefs.getString("w_${id}_$k", null)
    fun setPref(id: Int, k: String, v: String?) = Store.prefs.edit().putString("w_${id}_$k", v).apply()
    fun pinnedPages(c: Context) = ids(c, Kind.PAGE).toList().mapNotNull { pref(it, "page") }.toSet()
    fun viewedMonths(c: Context) = ids(c, Kind.CAL).toList().mapNotNull { viewedMonth(it)?.toString() }.toSet()
    /** 넘겨 본 달과 고른 날은 그날에만 기억하고, 다음 날에는 오늘로 돌아온다. */
    fun viewedMonth(id: Int): YearMonth? = today(id, "month")?.let { YearMonth.parse(it) }?.takeIf { it != YearMonth.now() }
    fun today(id: Int, k: String): String? = pref(id, k)?.split('|')?.takeIf { it.size == 2 && it[1] == LocalDate.now().toString() }?.get(0)
    fun setToday(id: Int, k: String, v: String?) = setPref(id, k, v?.let { "$it|${LocalDate.now()}" })

    // ── 그리기 ──
    fun updateAll(c: Context, force: Boolean = false, first: Int = 0) {
        val m = AppWidgetManager.getInstance(c)
        val all = Kind.entries.flatMap { k -> ids(c, k).map { k to it } }
        all.filter { it.second == first }.forEach { update(c, m, it.first, it.second, force) }
        all.filter { it.second != first }.forEach { update(c, m, it.first, it.second, force) }
    }

    fun update(c: Context, m: AppWidgetManager, k: Kind, id: Int, force: Boolean) = try {
        val t = SystemClock.elapsedRealtimeNanos()
        val (rv, hash) = build(c, m, k, id)
        val t2 = SystemClock.elapsedRealtimeNanos()
        val same = !force && Store.prefs.getLong("w_${id}_hash", 0) == hash
        if (!same) {
            Store.prefs.edit().putLong("w_${id}_hash", hash).apply()
            m.updateAppWidget(id, rv)
            @Suppress("DEPRECATION") if (RV.usesService && ListService.rows.containsKey(id)) m.notifyAppWidgetViewDataChanged(id, R.id.list)
        }
        if (Log.isLoggable(PERF, Log.DEBUG)) Log.d(PERF, "$k $id build=${(t2 - t) / 1000}us send=${(SystemClock.elapsedRealtimeNanos() - t2) / 1000}us same=$same")
        Unit
    } catch (e: RuntimeException) { Log.w("GPS", "widget $k", e); Unit }

    fun rebuild(c: Context, id: Int) { val m = AppWidgetManager.getInstance(c); Kind.entries.firstOrNull { id in ids(c, it) }?.let { build(c, m, it, id) } }

    private fun build(c: Context, m: AppWidgetManager, k: Kind, id: Int): Pair<RemoteViews, Long> {
        val o = m.getAppWidgetOptions(id)
        fun one(w: Float, h: Float) = Render(c, k, id, w.toInt().coerceAtLeast(60), h.toInt().coerceAtLeast(40)).build()
        if (Build.VERSION.SDK_INT >= 31) {
            @Suppress("DEPRECATION") val sizes = o.getParcelableArrayList<SizeF>(AppWidgetManager.OPTION_APPWIDGET_SIZES)?.distinct()?.take(4).orEmpty()
            if (sizes.isNotEmpty()) {
                val made = sizes.associateWith { one(it.width, it.height) }
                val hash = made.entries.fold(7L) { a, (s, v) -> (a * 31 + s.hashCode()) * 31 + v.hash }
                return (if (made.size == 1) made.values.first().rv else RemoteViews(made.mapValues { it.value.rv })) to hash
            }
        }
        val minW = o.getInt(AppWidgetManager.OPTION_APPWIDGET_MIN_WIDTH, 0); val maxH = o.getInt(AppWidgetManager.OPTION_APPWIDGET_MAX_HEIGHT, 0)
        val maxW = o.getInt(AppWidgetManager.OPTION_APPWIDGET_MAX_WIDTH, 0); val minH = o.getInt(AppWidgetManager.OPTION_APPWIDGET_MIN_HEIGHT, 0)
        val p = one((if (minW > 0) minW else 300).toFloat(), (if (maxH > 0) maxH else 180).toFloat())
        if (maxW <= 0 || minH <= 0 || (maxW == minW && maxH == minH)) return p.rv to p.hash
        val l = one(maxW.toFloat(), minH.toFloat()); return RemoteViews(l.rv, p.rv) to l.hash * 31 + p.hash
    }

    /** 자정과, 목표를 돌아가며 보여 주는 위젯이 있으면 네 시간마다. 화면이 꺼져 있으면 켜질 때 불린다. */
    fun scheduleTick(c: Context) {
        val pi = PendingIntent.getBroadcast(c, 0, Intent(c, SystemReceiver::class.java).setAction(TICK), PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT)
        val am = c.getSystemService(AlarmManager::class.java)
        if (!any(c)) { am.cancel(pi); return }
        val now = LocalDateTime.now(); var next = now.toLocalDate().plusDays(1).atStartOfDay()
        if (ids(c, Kind.GLANCE).any { (pref(it, "goal") ?: ALL) == ALL }) next = minOf(next, now.toLocalDate().atStartOfDay().plusHours(((now.hour / SLOT_HOURS + 1) * SLOT_HOURS).toLong()))
        val t = next.atZone(ZoneId.systemDefault()).toInstant().toEpochMilli() + 500
        if (Reminders.exact(am)) am.setExact(AlarmManager.RTC, t, pi) else am.setWindow(AlarmManager.RTC, t, 10 * 60_000L, pi)
    }
    const val ALL = "*"
}

/** 위젯 안의 단추와 목록 줄을 누르면 오는 곳 */
class ActionReceiver : BroadcastReceiver() {
    override fun onReceive(c: Context, i: Intent) {
        val u = i.data?.pathSegments.orEmpty()
        val wid = i.getIntExtra("w", u.getOrNull(0)?.toIntOrNull() ?: 0)
        val what = i.getStringExtra("do") ?: u.getOrNull(1) ?: return
        val id = i.getStringExtra("id") ?: u.getOrNull(2).orEmpty(); val v = i.getStringExtra("v").orEmpty()
        when (what) {
            "open" -> c.startActivity(Links.intent(c, id))
            "status" -> {
                if (id.startsWith("local:")) return
                if (Widgets.pref(wid, "kind") == "next") Widgets.setPref(wid, "undo", if (v == "done") "$id|${System.currentTimeMillis()}" else null)
                send(c, wid, JSONObject().put("op", "status").put("id", id).put("status", v))
            }
            "line" -> { val (block, on) = v.split('|'); send(c, wid, JSONObject().put("op", "check").put("id", id).put("block", block).put("checked", on == "1")) }
            "turn" -> { Widgets.setPref(wid, "i", ((Widgets.pref(wid, "i")?.toIntOrNull() ?: 0) + 1).toString()); Widgets.updateAll(c, first = wid) }
            "month" -> {
                val m = YearMonth.parse(id); Widgets.setToday(wid, "month", m.toString()); Widgets.setToday(wid, "day", null)
                Widgets.updateAll(c, first = wid)
                if (m != YearMonth.now() && Store.month(id)?.optLong("rev") != Store.rev) { val p = goAsync(); p.finishIn(8000); Sync.refresh(c) { p.finishOnce() } }
            }
            "day" -> { Widgets.setToday(wid, "day", id.takeIf { it != "-" }); Widgets.updateAll(c, first = wid) }
        }
    }
    private fun send(c: Context, wid: Int, op: JSONObject) { val p = goAsync(); p.finishIn(8000); Sync.push(c, op, first = wid) { p.finishOnce() } }

    companion object {
        fun fill(what: String, id: String, v: String? = null): Intent = Intent().putExtra("do", what).putExtra("id", id).putExtra("v", v)
        fun template(c: Context, wid: Int): PendingIntent = PendingIntent.getBroadcast(c, wid, Intent(c, ActionReceiver::class.java).putExtra("w", wid).addFlags(Intent.FLAG_RECEIVER_FOREGROUND),
            (if (Build.VERSION.SDK_INT >= 31) PendingIntent.FLAG_MUTABLE else 0) or PendingIntent.FLAG_UPDATE_CURRENT)
        fun tap(c: Context, wid: Int, what: String, id: String = "-", v: String? = null): PendingIntent = PendingIntent.getBroadcast(c, 0,
            Intent(c, ActionReceiver::class.java).setData(Uri.Builder().scheme("gps").authority("w").appendPath("$wid").appendPath(what).appendPath(id).build()).putExtra("v", v).addFlags(Intent.FLAG_RECEIVER_FOREGROUND),
            PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT)
    }
}
