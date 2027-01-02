package app.gps

import android.app.Activity
import android.app.PendingIntent
import android.content.Intent
import android.content.res.ColorStateList
import android.os.Build
import android.os.Bundle
import android.service.quicksettings.TileService
import android.view.View
import android.view.WindowManager
import android.view.inputmethod.InputMethodManager
import android.widget.EditText
import android.widget.PopupMenu
import android.widget.TextView
import android.widget.Toast
import org.json.JSONObject
import java.time.LocalDate

/** 웹 화면 없이 바로 적는 작은 창 */
class QuickAddActivity : Activity() {
    private val types = mapOf("plan" to R.id.plan, "worry" to R.id.worry, "system" to R.id.system, "page" to R.id.page, "goal" to R.id.goal)
    private var type = "plan"; private var today = false; private var goal: String? = null
    private lateinit var text: EditText; private var saved = false

    override fun onCreate(b: Bundle?) {
        super.onCreate(b); setContentView(R.layout.a_quick); fitInsets(findViewById(R.id.root))
        text = findViewById(R.id.text)
        if (Store.server == null) { startActivity(Intent(this, SetupActivity::class.java)); finish(); return }
        val path = intent.data?.pathSegments.orEmpty()
        type = (b?.getString("type") ?: path.getOrNull(0)).takeIf { it in types } ?: Store.prefs.getString("lastType", null).takeIf { it in types } ?: "plan"
        today = b?.getBoolean("today") ?: (path.getOrNull(1) == "today"); goal = b?.getString("goal")
        // 서버가 받지 않았던 글이 있으면 잃지 않게 다시 꺼내 준다
        if (b == null) Store.takeFailed()?.let { text.setText(listOfNotNull(it.str("title"), it.str("body")).joinToString("\n")); type = it.optString("type").takeIf { t -> t in types } ?: type; text.setSelection(text.length()) }
        if (b == null && text.text.isEmpty()) Store.prefs.getString("draft", null)?.let { text.setText(it); text.setSelection(text.length()) }
        types.forEach { (t, v) -> findViewById<View>(v).setOnClickListener { type = t; show() } }
        findViewById<View>(R.id.today).setOnClickListener { today = !today; show() }
        findViewById<View>(R.id.link).setOnClickListener(::pickGoal)
        findViewById<View>(R.id.save).setOnClickListener { save() }
        findViewById<View>(R.id.root).setOnClickListener { finish() }
        Store.tint?.let(::paint); show(); text.requestFocus()
        window.setSoftInputMode(WindowManager.LayoutParams.SOFT_INPUT_STATE_VISIBLE or WindowManager.LayoutParams.SOFT_INPUT_ADJUST_RESIZE)
        text.postDelayed({ getSystemService(InputMethodManager::class.java).showSoftInput(text, 0) }, 80)
    }
    // 저장하지 않고 닫아도 적던 글은 다음에 이어서 쓴다
    override fun onPause() { super.onPause(); if (Store.server != null) Store.prefs.edit().putString("draft", text.text.toString().takeIf { !saved && it.isNotBlank() }).apply() }
    override fun onSaveInstanceState(b: Bundle) { super.onSaveInstanceState(b); b.putString("type", type); b.putBoolean("today", today); b.putString("goal", goal) }

    /** 단추와 고른 칩에 테마 색을 입힌다. */
    private fun paint(t: Tint) {
        val n = if (resources.configuration.isNightModeActiveCompat()) 1 else 0; val on = arrayOf(intArrayOf(android.R.attr.state_activated), intArrayOf())
        findViewById<TextView>(R.id.save).apply { backgroundTintList = ColorStateList.valueOf(t.accent[n]); setTextColor(t.on[n]) }
        (types.values + R.id.today).forEach { findViewById<TextView>(it).apply { backgroundTintList = ColorStateList(on, intArrayOf(t.accent[n], getColor(R.color.surface2))); setTextColor(ColorStateList(on, intArrayOf(t.on[n], getColor(R.color.ink)))) } }
    }
    private fun show() {
        types.forEach { (t, v) -> findViewById<View>(v).apply { isActivated = t == type; isSelected = t == type } }
        findViewById<TextView>(R.id.link).apply { visibility = if (type == "page" || type == "goal") View.INVISIBLE else View.VISIBLE; text = Store.state()?.goal(goal)?.title ?: "목표 고르기" }
        findViewById<View>(R.id.today).apply { visibility = if (type == "plan") View.VISIBLE else View.GONE; isActivated = today; isSelected = today }
    }
    private fun pickGoal(v: View) {
        val goals = Store.state()?.goals.orEmpty().filter { it.status != "done" }
        PopupMenu(this, v).apply {
            menu.add(0, 0, 0, "목표 없이"); goals.forEachIndexed { i, g -> menu.add(0, i + 1, i + 1, g.title) }
            setOnMenuItemClickListener { goal = goals.getOrNull(it.itemId - 1)?.id; this@QuickAddActivity.show(); true }
        }.show()
    }
    private fun save() {
        val t = text.text.toString().trim(); if (t.isEmpty()) { text.requestFocus(); return }
        val op = JSONObject().put("op", "create").put("type", type).put("title", t.lineSequence().first().trim().take(200))
        t.substringAfter('\n', "").trim().takeIf { it.isNotEmpty() }?.let { op.put("body", it) }
        if (type != "page" && type != "goal") goal?.let { op.put("link", it) }
        if (type == "plan" && today) op.put("date", LocalDate.now().toString())
        Store.prefs.edit().putString("lastType", type).apply()
        saved = true; Sync.push(this, op)
        Toast.makeText(this, if (Store.signedOut) "로그인하면 저장할게요" else "저장했어요", Toast.LENGTH_SHORT).show(); finish()
    }
}

/** 빠른 설정의 빠른 메모 타일 */
class MemoTile : TileService() {
    override fun onClick() = unlockAndRun {
        val i = Links.addIntent(this, "page")
        if (Build.VERSION.SDK_INT >= 34) startActivityAndCollapse(PendingIntent.getActivity(this, 0, i, PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT))
        else @Suppress("DEPRECATION", "StartActivityAndCollapseDeprecated") startActivityAndCollapse(i)
    }
    override fun onStartListening() { qsTile?.apply { state = android.service.quicksettings.Tile.STATE_INACTIVE; updateTile() } }
}
