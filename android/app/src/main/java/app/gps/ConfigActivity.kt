package app.gps

import android.app.Activity
import android.appwidget.AppWidgetManager
import android.content.Intent
import android.os.Bundle
import android.text.Editable
import android.text.TextWatcher
import android.view.View
import android.view.ViewGroup
import android.widget.BaseAdapter
import android.widget.EditText
import android.widget.ImageView
import android.widget.ListView
import android.widget.TextView

/** 위젯에 무엇을 보여 줄지 고르는 화면. 하나 누르면 바로 끝난다. */
class ConfigActivity : Activity() {
    private class Row(val id: String, val title: String, val icon: String?, val cover: String?)
    private var wid = 0; private var page = false; private var provider = ""
    private var rows = emptyList<Row>()

    override fun onCreate(b: Bundle?) {
        super.onCreate(b); setResult(RESULT_CANCELED)
        wid = intent.getIntExtra(AppWidgetManager.EXTRA_APPWIDGET_ID, 0); provider = AppWidgetManager.getInstance(this).getAppWidgetInfo(wid)?.provider?.className.orEmpty()
        if (!provider.startsWith("app.gps.")) { finish(); return }
        setContentView(R.layout.a_config); fitInsets(findViewById(R.id.root)); page = provider.endsWith("PageWidget")
        findViewById<TextView>(R.id.title).text = if (page) "어떤 페이지를 보여 줄까요?" else "어떤 목표를 보여 줄까요?"
        findViewById<EditText>(R.id.find).addTextChangedListener(object : TextWatcher {
            override fun afterTextChanged(e: Editable) { fill() }
            override fun beforeTextChanged(s: CharSequence?, a: Int, b: Int, c: Int) {}
            override fun onTextChanged(s: CharSequence?, a: Int, b: Int, c: Int) {}
        })
        findViewById<ListView>(R.id.list).setOnItemClickListener { _, _, i, _ -> choose(rows[i].id) }
        findViewById<View>(R.id.open).setOnClickListener { startActivity(Links.intent(this, "")) }
    }
    override fun onResume() {
        super.onResume(); if (isFinishing) return
        fill()
        if (Store.server != null) Sync.refresh(this, minGap = if (Store.state() == null) 0 else 60_000) { runOnUiThread { if (!isDestroyed) fill() } }
    }

    private fun fill() {
        val s = Store.state(); val none = s == null || Store.signedOut
        val find = findViewById<EditText>(R.id.find); val note = findViewById<View>(R.id.note)
        if (s != null) {
            val all = if (page) s.pages.map { Row(it.id, it.title, it.icon, null) } else
                listOfNotNull(when { provider.endsWith("GlanceWidget") -> "돌아가며 보기"; provider.endsWith("GpsWidget") -> null; else -> "모든 목표" }?.let { Row(Widgets.ALL, it, null, null) }) + s.goals.filter { it.status != "done" }.map { Row(it.id, it.title, it.icon, it.cover) }
            find.visibility = if (page && all.size > 8) View.VISIBLE else View.GONE
            val q = find.text.toString().trim(); rows = all.filter { q.isEmpty() || it.title.contains(q, true) }
        }
        note.visibility = if (none || rows.isEmpty()) View.VISIBLE else View.GONE
        findViewById<TextView>(R.id.msg).text = when { Store.server == null -> "인시핏을 열어 서버 주소를 먼저 정해 주세요"; Store.signedOut -> getString(R.string.sign_in); s == null -> getString(R.string.loading); find.text.isNotEmpty() -> "찾는 페이지가 없어요"; page -> "아직 페이지가 없어요"; else -> "아직 목표가 없어요" }
        val now = Widgets.pref(wid, if (page) "page" else "goal"); val px = (36 * resources.displayMetrics.density).toInt()
        findViewById<ListView>(R.id.list).adapter = object : BaseAdapter() {
            override fun getCount() = rows.size
            override fun getItem(p: Int) = rows[p]
            override fun getItemId(p: Int) = p.toLong()
            override fun getView(p: Int, old: View?, g: ViewGroup): View = (old ?: layoutInflater.inflate(R.layout.row_pick, g, false)).apply {
                val r = rows[p]; val cover = Covers.bitmap(context, r.cover, px, px, px / 2f); val mark = findViewById<ImageView>(R.id.r_mark)
                findViewById<TextView>(R.id.r_title).text = r.title; findViewById<TextView>(R.id.r_emoji).text = if (cover == null) r.icon else null
                if (cover != null) mark.setImageBitmap(cover) else mark.setImageResource(if (r.icon != null) 0 else if (page) R.drawable.ic_page else if (r.id == Widgets.ALL) R.drawable.ic_s_goal else R.drawable.mk_goal)
                findViewById<View>(R.id.r_on).visibility = if (r.id == now) View.VISIBLE else View.INVISIBLE
            }
        }
    }

    private fun choose(id: String) {
        Widgets.setPref(wid, if (page) "page" else "goal", id); Widgets.setPref(wid, "i", null)
        Widgets.updateAll(this, first = wid); Widgets.scheduleTick(this)
        if (page || Store.state()?.goal(id)?.cover?.let { !Covers.has(this, it) } == true) Sync.refresh(this)
        setResult(RESULT_OK, Intent().putExtra(AppWidgetManager.EXTRA_APPWIDGET_ID, wid)); finish()
    }
}
