package app.gps

import android.app.PendingIntent
import android.content.Context
import android.content.Intent
import android.content.res.ColorStateList
import android.graphics.Bitmap
import android.os.Build
import android.util.TypedValue
import android.view.View
import android.widget.RemoteViews
import android.widget.RemoteViewsService

/**
 * RemoteViews에 무엇을 적었는지 해시로 함께 남긴다. 해시가 같으면 런처에 다시 보내지 않는다.
 * 테마 색은 밝고 어두운 색을 함께 보낼 수 있는 Android 12부터 입힌다. 그 아래에서는 화면 밝기가 바뀌어도 그릴 때의 색이 남아서 리소스의 색을 그대로 쓴다.
 */
class RV(private val c: Context, private val layout: Int, private val tint: Tint? = if (Build.VERSION.SDK_INT >= 31) Store.tint else null) {
    val rv = RemoteViews(c.packageName, layout)
    var hash = layout.toLong(); private set
    private fun note(vararg a: Any?) { for (x in a) hash = hash * 1_000_003 + (x?.hashCode() ?: 0) }

    fun text(id: Int, s: String?) = apply { note(id, s); rv.setTextViewText(id, s.orEmpty()); show(id, !s.isNullOrEmpty()) }
    fun show(id: Int, on: Boolean) = apply { note(id, on); rv.setViewVisibility(id, if (on) View.VISIBLE else View.GONE) }
    fun size(id: Int, sp: Float) = apply { note(id, sp); rv.setTextViewTextSize(id, TypedValue.COMPLEX_UNIT_SP, sp) }
    fun int(id: Int, method: String, v: Int) = apply { note(id, method, v); rv.setInt(id, method, v) }
    fun lines(id: Int, n: Int) = int(id, "setMaxLines", n)
    fun describe(id: Int, s: String) = apply { note(id, s); rv.setContentDescription(id, s) }
    /** 밝은 화면과 어두운 화면이 바뀌면 런처가 알아서 다시 고른다. */
    fun color(id: Int, res: Int): RV = when {
        tint != null && res == R.color.accent -> colorInt(id, "setTextColor", tint.accent[0], tint.accent[1])
        tint != null && res == R.color.on_accent -> colorInt(id, "setTextColor", tint.on[0], tint.on[1])
        else -> plain(id, res)
    }
    private fun plain(id: Int, res: Int) = apply { note(id, res); if (Build.VERSION.SDK_INT >= 31) rv.setColor(id, "setTextColor", res) else rv.setTextColor(id, c.getColor(res)) }
    fun colorInt(id: Int, method: String, light: Int, dark: Int) = apply {
        note(id, method, light, dark)
        if (Build.VERSION.SDK_INT >= 31) rv.setColorInt(id, method, light, dark) else rv.setInt(id, method, if (c.resources.configuration.isNightModeActiveCompat()) dark else light)
    }
    fun image(id: Int, res: Int) = apply {
        val own = if (tint == null) null else TINTED[res]
        note(id, res); rv.setImageViewResource(id, own ?: res); show(id, true)
        if (own != null) colorInt(id, "setColorFilter", tint!!.accent[0], tint.accent[1]) else unfilter(id)
    }
    fun bitmap(id: Int, b: Bitmap) = apply { note(id, b.generationId, b.width, b.height); rv.setImageViewBitmap(id, b); show(id, true); unfilter(id) }
    /** 런처가 다시 쓰는 줄에 앞 그림의 색이 남지 않게 한다. */
    private fun unfilter(id: Int) = rv.setInt(id, "setColorFilter", 0)
    fun bar(id: Int, max: Int, n: Int) = apply { note(id, max, n); rv.setProgressBar(id, max, n, false); tintList(id, "setProgressTintList") }
    /** 오늘 날짜의 동그라미 */
    fun today(id: Int) = int(id, "setBackgroundResource", R.drawable.num_today).apply { if (tint != null) tintList(id, "setBackgroundTintList") }
    private fun tintList(id: Int, method: String) {
        note(id, method, tint?.accent?.get(0), tint?.accent?.get(1))
        if (Build.VERSION.SDK_INT >= 31) rv.setColorStateList(id, method, tint?.let { ColorStateList.valueOf(it.accent[0]) }, tint?.let { ColorStateList.valueOf(it.accent[1]) })
    }
    fun pad(id: Int, l: Int, t: Int, r: Int, b: Int) = apply { note(id, l, t, r, b); val d = c.resources.displayMetrics.density; rv.setViewPadding(id, (l * d).toInt(), (t * d).toInt(), (r * d).toInt(), (b * d).toInt()) }
    fun height(id: Int, dp: Float) = apply { note(id, dp); if (Build.VERSION.SDK_INT >= 31) rv.setViewLayoutHeight(id, dp, TypedValue.COMPLEX_UNIT_DIP) }
    fun add(parent: Int, child: RV) = apply { note(parent, child.hash); rv.addView(parent, child.rv) }
    fun clear(parent: Int) = apply { note(parent); rv.removeAllViews(parent) }
    fun click(id: Int, key: String, pi: PendingIntent) = apply { note(id, key); rv.setOnClickPendingIntent(id, pi) }
    fun fill(id: Int, i: Intent) = apply { note(id, i.getStringExtra("do"), i.getStringExtra("id"), i.getStringExtra("v")); rv.setOnClickFillInIntent(id, i) }

    fun list(id: Int, widget: Int, rows: List<Pair<Long, RV>>, types: Int) = apply {
        note(id); rows.forEach { note(it.first, it.second.hash) }
        rv.setPendingIntentTemplate(id, ActionReceiver.template(c, widget))
        if (Build.VERSION.SDK_INT >= 31 && !legacyLists) {
            val b = RemoteViews.RemoteCollectionItems.Builder().setHasStableIds(true).setViewTypeCount(types)
            rows.forEach { b.addItem(it.first, it.second.rv) }
            rv.setRemoteAdapter(id, b.build())
        } else {
            ListService.rows[widget] = rows
            @Suppress("DEPRECATION") rv.setRemoteAdapter(id, Intent(c, ListService::class.java).setData(android.net.Uri.parse("gps://list/$widget")))
        }
    }

    companion object {
        /** 강조색으로 그린 그림과, 한 가지 색으로 물들일 수 있는 같은 그림 */
        private val TINTED = mapOf(R.drawable.ic_check_on to R.drawable.ic_check_on_cut, R.drawable.ic_step_next to R.drawable.ic_step_next_cut, R.drawable.mk_plan to R.drawable.mk_plan, R.drawable.dot_plan to R.drawable.dot_plan, R.color.accent to R.color.accent)
        /** Android 11 이하에서 쓰는 목록 방식. 새 기기에서도 시험할 수 있게 켤 수 있다. */
        val legacyLists by lazy { android.util.Log.isLoggable("GPSLegacy", android.util.Log.DEBUG) }
        val usesService get() = Build.VERSION.SDK_INT < 31 || legacyLists
    }
}

fun android.content.res.Configuration.isNightModeActiveCompat() = uiMode and android.content.res.Configuration.UI_MODE_NIGHT_MASK == android.content.res.Configuration.UI_MODE_NIGHT_YES

/** Android 11 이하: 런처가 목록을 한 줄씩 받아 가는 창구 */
class ListService : RemoteViewsService() {
    override fun onGetViewFactory(i: Intent): RemoteViewsFactory {
        val id = i.data?.lastPathSegment?.toIntOrNull() ?: 0; val c = applicationContext
        return object : RemoteViewsFactory {
            var items: List<Pair<Long, RV>> = emptyList()
            override fun onCreate() {}
            override fun onDataSetChanged() { if (rows[id] == null) Widgets.rebuild(c, id); items = rows[id].orEmpty() }
            override fun onDestroy() {}
            override fun getCount() = items.size
            override fun getViewAt(p: Int) = items.getOrNull(p)?.second?.rv
            override fun getLoadingView() = RemoteViews(c.packageName, R.layout.row_head).apply { setTextViewText(R.id.r_title, "") }
            override fun getViewTypeCount() = 8
            override fun getItemId(p: Int) = items.getOrNull(p)?.first ?: 0
            override fun hasStableIds() = true
        }
    }
    companion object { val rows = java.util.concurrent.ConcurrentHashMap<Int, List<Pair<Long, RV>>>() }
}
