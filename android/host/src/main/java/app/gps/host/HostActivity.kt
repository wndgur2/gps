package app.gps.host

import android.app.Activity
import android.appwidget.AppWidgetHost
import android.appwidget.AppWidgetHostView
import android.appwidget.AppWidgetManager
import android.content.ComponentName
import android.content.Context
import android.content.Intent
import android.os.Bundle
import android.util.Log
import android.util.SizeF
import android.widget.FrameLayout
import android.widget.ScrollView
import android.widget.RemoteViews

/**
 * 배포본의 위젯을 원하는 크기로 띄운다. 먼저 `adb shell appwidget grantbind --package app.gps.host --user 0`.
 *   am start -n app.gps.host/.HostActivity --es show "Glance:380x200,Today:180x300"   위젯을 새로 띄운다(값 없이 켜면 그대로 둔다)
 *   am start -n app.gps.host/.HostActivity --es config 12                              설정 화면을 연다
 *   am start -n app.gps.host/.HostActivity --es share 2                                사진 두 장을 공유한다
 */
class HostActivity : Activity() {
    private class View2(c: Context) : AppWidgetHostView(c) {
        override fun updateAppWidget(v: RemoteViews?) { super.updateAppWidget(v); Log.d("GPSHost", "update $appWidgetId ${System.currentTimeMillis()}") }
    }
    private class Host(c: Context) : AppWidgetHost(c, 7) { override fun onCreateView(c: Context, id: Int, i: android.appwidget.AppWidgetProviderInfo?) = View2(c) }
    private val host by lazy { Host(applicationContext) }

    override fun onCreate(b: Bundle?) { super.onCreate(b); actionBar?.hide(); handle(intent) }
    override fun onNewIntent(i: Intent) { super.onNewIntent(i); handle(i) }
    override fun onStart() { super.onStart(); host.startListening() }
    override fun onStop() { super.onStop(); host.stopListening() }

    override fun dispatchTouchEvent(e: android.view.MotionEvent): Boolean { if (e.action == android.view.MotionEvent.ACTION_UP) Log.d("GPSHost", "up ${System.currentTimeMillis()}"); return super.dispatchTouchEvent(e) }

    private fun handle(i: Intent) {
        i.getStringExtra("config")?.let { host.startAppWidgetConfigureActivityForResult(this, it.toInt(), 0, 1, null); return }
        i.getStringExtra("share")?.let { n -> // 사진 n장을 만들어 GPS로 공유한다
            val uris = ArrayList((1..n.toInt()).map { k ->
                val u = contentResolver.insert(android.provider.MediaStore.Images.Media.EXTERNAL_CONTENT_URI, android.content.ContentValues().apply { put("_display_name", "강변_$k.jpg"); put("mime_type", "image/jpeg") })!!
                contentResolver.openOutputStream(u)!!.use { android.graphics.Bitmap.createBitmap(1200, 800, android.graphics.Bitmap.Config.ARGB_8888).apply { eraseColor(0xff386f3b.toInt()) }.compress(android.graphics.Bitmap.CompressFormat.JPEG, 90, it) }; u
            })
            startActivity((if (uris.size == 1) Intent(Intent.ACTION_SEND).putExtra(Intent.EXTRA_STREAM, uris[0]) else Intent(Intent.ACTION_SEND_MULTIPLE).putParcelableArrayListExtra(Intent.EXTRA_STREAM, uris))
                .setType("image/jpeg").setPackage("io.github.wndgur2.incipit").addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION).apply { clipData = android.content.ClipData.newRawUri(null, uris[0]).also { c -> uris.drop(1).forEach { c.addItem(android.content.ClipData.Item(it)) } } }); return
        }
        val prefs = getSharedPreferences("h", 0)
        val spec = i.getStringExtra("show"); val m = AppWidgetManager.getInstance(this)
        val list = if (spec == null) prefs.getString("list", "")!!.split(',').filter { it.isNotEmpty() } else {
            host.appWidgetIds.forEach { host.deleteAppWidgetId(it) }
            spec.split(',').map { s ->
                val (name, size) = s.split(':'); val (w, h) = size.split('x').map { it.toFloat() }; val id = host.allocateAppWidgetId()
                check(m.bindAppWidgetIdIfAllowed(id, ComponentName("io.github.wndgur2.incipit", "app.gps.${name}Widget"), Bundle().apply {
                    putParcelableArrayList(AppWidgetManager.OPTION_APPWIDGET_SIZES, arrayListOf(SizeF(w, h)))
                    putInt(AppWidgetManager.OPTION_APPWIDGET_MIN_WIDTH, w.toInt()); putInt(AppWidgetManager.OPTION_APPWIDGET_MAX_WIDTH, w.toInt()); putInt(AppWidgetManager.OPTION_APPWIDGET_MIN_HEIGHT, h.toInt()); putInt(AppWidgetManager.OPTION_APPWIDGET_MAX_HEIGHT, h.toInt())
                })) { "grantbind 먼저" }
                Log.i("GPSHost", "$name $id"); "$id:$w:$h"
            }.also { prefs.edit().putString("list", it.joinToString(",")).apply() }
        }
        val d = resources.displayMetrics.density; val gap = (10 * d).toInt(); val width = resources.displayMetrics.widthPixels
        val box = FrameLayout(this); var x = gap; var y = (34 * d).toInt(); var rowH = 0
        for (e in list) {
            val (id, w, h) = e.split(':').map { it.toFloat() }; val pw = (w * d).toInt(); val ph = (h * d).toInt()
            if (x + pw > width) { x = gap; y += rowH + gap; rowH = 0 }
            val v = host.createView(applicationContext, id.toInt(), m.getAppWidgetInfo(id.toInt())); v.setPadding(0, 0, 0, 0)
            box.addView(v, FrameLayout.LayoutParams(pw, ph).apply { leftMargin = x; topMargin = y }); x += pw + gap; rowH = maxOf(rowH, ph)
        }
        box.setPadding(0, 0, 0, (40 * d).toInt())
        setContentView(ScrollView(this).apply { addView(box); setBackgroundColor(if (resources.configuration.uiMode and 48 == 32) 0xff44423c.toInt() else 0xffb9b4a8.toInt()) })
    }
}
