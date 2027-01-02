package app.gps

import android.Manifest
import android.annotation.SuppressLint
import android.app.Activity
import android.app.AlarmManager
import android.app.AlertDialog
import android.content.ActivityNotFoundException
import android.content.ContentValues
import android.content.Intent
import android.content.res.Configuration
import android.net.Uri
import android.net.http.SslError
import android.os.Build
import android.os.Bundle
import android.os.Environment
import android.os.Handler
import android.os.Looper
import android.provider.MediaStore
import android.provider.Settings
import android.util.Base64
import android.view.View
import android.view.ViewGroup
import android.webkit.CookieManager
import android.webkit.JavascriptInterface
import android.webkit.MimeTypeMap
import android.webkit.RenderProcessGoneDetail
import android.webkit.SslErrorHandler
import android.webkit.URLUtil
import android.webkit.ValueCallback
import android.webkit.WebChromeClient
import android.webkit.WebResourceError
import android.webkit.WebResourceRequest
import android.webkit.WebSettings
import android.webkit.WebView
import android.webkit.WebViewClient
import android.widget.FrameLayout
import android.widget.TextView
import android.widget.Toast
import android.window.OnBackInvokedCallback
import android.window.OnBackInvokedDispatcher
import org.json.JSONObject
import java.security.MessageDigest
import java.security.SecureRandom
import java.util.UUID
import kotlin.concurrent.thread

/** 웹 앱을 담는 화면 */
class MainActivity : Activity() {
    private lateinit var web: WebView
    private val main = Handler(Looper.getMainLooper())
    private var chooser: ValueCallback<Array<Uri>>? = null
    private var ready = false
    private var front = false
    private var failed = false
    private var server = ""
    private val secret = UUID.randomUUID().toString()
    private val changed = Runnable { Sync.refresh(this) { runOnUiThread(::askNotifications) } }
    private var back: OnBackInvokedCallback? = null

    override fun onCreate(b: Bundle?) {
        super.onCreate(b)
        server = Store.server ?: run { startActivity(Intent(this, SetupActivity::class.java)); finish(); return }
        setContentView(R.layout.a_main)
        fitInsets(findViewById(R.id.root))
        findViewById<View>(R.id.retry).setOnClickListener { failed = false; web.reload() }
        findViewById<View>(R.id.change).setOnClickListener { startActivity(Intent(this, SetupActivity::class.java)) }
        makeWeb()
        val hash = Links.hash(intent)
        if (finishLogin(intent)) Unit else if (b == null || web.restoreState(b) == null) web.loadUrl("$server/" + if (hash.isNullOrEmpty()) "" else "#$hash")
        Sync.schedule(this)
    }

    @SuppressLint("SetJavaScriptEnabled")
    private fun makeWeb() {
        web = WebView(this)
        web.setBackgroundColor(getColor(R.color.bg))
        web.settings.apply {
            javaScriptEnabled = true; domStorageEnabled = true; mediaPlaybackRequiresUserGesture = true
            allowFileAccess = false; allowContentAccess = false; mixedContentMode = WebSettings.MIXED_CONTENT_NEVER_ALLOW
            setSupportMultipleWindows(false); setSupportZoom(false); textZoom = 100
        }
        CookieManager.getInstance().apply { setAcceptCookie(true); setAcceptThirdPartyCookies(web, false) }
        web.addJavascriptInterface(Bridge(), "GPSAndroid")
        web.webViewClient = Client()
        web.webChromeClient = object : WebChromeClient() {
            override fun onShowFileChooser(v: WebView, cb: ValueCallback<Array<Uri>>, p: FileChooserParams): Boolean {
                chooser?.onReceiveValue(null); chooser = cb
                val types = p.acceptTypes.flatMap { it.split(',') }.map { it.trim() }.filter { it.isNotEmpty() }.mapNotNull { if (it.startsWith(".")) MimeTypeMap.getSingleton().getMimeTypeFromExtension(it.drop(1)) else it }
                val i = Intent(Intent.ACTION_GET_CONTENT).addCategory(Intent.CATEGORY_OPENABLE).setType(types.singleOrNull() ?: "*/*").putExtra(Intent.EXTRA_ALLOW_MULTIPLE, p.mode == FileChooserParams.MODE_OPEN_MULTIPLE)
                if (types.size > 1) i.putExtra(Intent.EXTRA_MIME_TYPES, types.toTypedArray())
                return try { startActivityForResult(i, 1); true } catch (_: ActivityNotFoundException) { chooser = null; false }
            }
        }
        web.setDownloadListener { url, _, disposition, mime, _ -> if (Store.sameOrigin(url)) download(url, disposition, mime) else if (!url.startsWith("blob:") && !url.startsWith("data:")) external(Uri.parse(url)) }
        findViewById<FrameLayout>(R.id.web_box).addView(web, ViewGroup.LayoutParams(-1, -1))
    }

    private inner class Client : WebViewClient() {
        override fun shouldOverrideUrlLoading(v: WebView, r: WebResourceRequest): Boolean {
            if (!r.isForMainFrame) return false
            if (Store.sameOrigin(r.url.toString())) return SOCIAL.matches(r.url.path.orEmpty()).also { if (it) socialLogin(r.url) }
            external(r.url); return true
        }
        override fun onPageStarted(v: WebView, url: String, icon: android.graphics.Bitmap?) { ready = false; if (Store.sameOrigin(url)) v.evaluateJavascript(SAVE_JS.replace("SECRET", secret), null) }
        override fun onPageFinished(v: WebView, url: String) {
            if (failed || !Store.sameOrigin(url)) return
            ready = true; findViewById<View>(R.id.error).visibility = View.GONE
            v.evaluateJavascript(SAVE_JS.replace("SECRET", secret), null)
            changed()
        }
        override fun onReceivedError(v: WebView, r: WebResourceRequest, e: WebResourceError) { if (r.isForMainFrame) broken(e.errorCode, e.description) }
        override fun onReceivedSslError(v: WebView, h: SslErrorHandler, e: SslError) { h.cancel(); if (e.url == v.url || Uri.parse(e.url).path.let { it.isNullOrEmpty() || it == "/" }) broken(ERROR_FAILED_SSL_HANDSHAKE, "ssl ${e.primaryError}") }
        override fun doUpdateVisitedHistory(v: WebView, url: String, reload: Boolean) { catchBack(v.canGoBack()) }
        override fun onRenderProcessGone(v: WebView, d: RenderProcessGoneDetail): Boolean { (v.parent as? ViewGroup)?.removeView(v); v.destroy(); if (v === web) { makeWeb(); web.loadUrl("$server/") }; return true }
    }

    // ── 소셜 로그인 ──
    // 앱 안의 웹 화면에서는 Google이 로그인을 막으므로 브라우저에서 하고 돌아온다.
    // 이 앱만 아는 값(loginKey)이 있어야 마무리되므로, 다른 앱이 돌아오는 주소를 가로채도 쓸 수 없다.
    private fun socialLogin(u: Uri) {
        val key = url64(ByteArray(32).also { SecureRandom().nextBytes(it) })
        Store.prefs.edit().putString("loginKey", key).apply()
        val to = u.buildUpon().appendQueryParameter("app", url64(MessageDigest.getInstance("SHA-256").digest(key.toByteArray()))).build()
        // 로그인 전용 탭(Auth Tab, Chrome 137부터)은 gps:// 주소를 묻지 않고 바로 돌려준다. 모르는 브라우저는 Custom Tab으로 연다.
        // 브라우저를 지정해야 같은 주소로 홈 화면에 깔아 둔 웹 앱이 대신 열리지 않는다
        val i = Intent(Intent.ACTION_VIEW, to).setPackage(browser() ?: return external(to))
            .putExtras(Bundle().apply { putBinder("android.support.customtabs.extra.SESSION", null) })
            .putExtra("androidx.browser.auth.extra.LAUNCH_AUTH_TAB", true).putExtra("androidx.browser.auth.extra.REDIRECT_SCHEME", "gps")
        @Suppress("DEPRECATION") try { startActivityForResult(i, LOGIN) } catch (_: ActivityNotFoundException) { external(to) }
    }
    /** 탭으로 열 수 있는 브라우저. 기본 브라우저를 먼저 고른다 */
    @Suppress("DEPRECATION") private fun browser(): String? {
        val tabs = packageManager.queryIntentServices(Intent("android.support.customtabs.action.CustomTabsService"), 0).map { it.serviceInfo.packageName }
        val usual = packageManager.resolveActivity(Intent(Intent.ACTION_VIEW, Uri.parse("https://")).addCategory(Intent.CATEGORY_BROWSABLE), 0)?.activityInfo?.packageName
        return usual?.takeIf { it in tabs } ?: tabs.firstOrNull()
    }
    private fun finishLogin(i: Intent?): Boolean {
        val u = i?.data?.takeIf { it.scheme == "gps" && it.host == "login" } ?: return false
        u.getQueryParameter("login")?.takeIf { it == "cancel" || it == "fail" }?.let { Store.prefs.edit().remove("loginKey").apply(); failed = false; web.loadUrl("$server/?login=$it"); return true }
        val code = u.getQueryParameter("code") ?: return false; val key = Store.prefs.getString("loginKey", null) ?: return false
        Store.prefs.edit().remove("loginKey").apply(); failed = false
        web.loadUrl("$server/auth/app?code=${Uri.encode(code)}&verifier=$key"); return true
    }
    private fun url64(b: ByteArray) = Base64.encodeToString(b, Base64.URL_SAFE or Base64.NO_PADDING or Base64.NO_WRAP)

    /** 어느 주소가 왜 안 열렸는지 보여 준다. */
    private fun broken(code: Int, detail: CharSequence?) {
        failed = true
        val why = when (code) {
            WebViewClient.ERROR_HOST_LOOKUP -> "주소를 찾지 못했어요. 주소에 오타가 없는지, 인터넷이 되는지 확인해 주세요."
            WebViewClient.ERROR_CONNECT, WebViewClient.ERROR_TIMEOUT, WebViewClient.ERROR_IO -> "서버가 응답하지 않아요. 잠시 뒤 다시 열어 주세요."
            WebViewClient.ERROR_FAILED_SSL_HANDSHAKE -> "안전한 연결을 만들지 못했어요. 휴대폰의 날짜와 시간이 맞는지 확인해 주세요."
            else -> "인터넷 연결을 확인하고 다시 열어 주세요."
        }
        findViewById<TextView>(R.id.why).text = "$server\n\n$why\n\n$detail"
        findViewById<View>(R.id.error).visibility = View.VISIBLE
    }

    private fun external(u: Uri) {
        if (u.scheme !in setOf("http", "https", "mailto", "tel")) return
        try { startActivity(Intent(Intent.ACTION_VIEW, u).addCategory(Intent.CATEGORY_BROWSABLE)) } catch (_: ActivityNotFoundException) { toast("열 수 있는 앱이 없어요") }
    }

    /** 웹이 부르는 다리. 바깥 주소는 이 화면에 열리지 않으므로 우리 서버의 페이지만 쓸 수 있다. */
    private inner class Bridge {
        @JavascriptInterface fun refresh() { changed() }
        @JavascriptInterface fun version(): String = BuildConfig.VERSION_NAME
        /** 안에 넣은 다른 사이트의 틀에서도 이름은 보이므로, 파일 저장은 우리가 넣은 스크립트만 아는 값을 확인한다. */
        @JavascriptInterface fun save(key: String, name: String, mime: String, data: String) { if (key == secret) thread { store(name, mime, Base64.decode(data, Base64.DEFAULT)) } }
    }
    private fun changed() { main.removeCallbacks(changed); main.postDelayed(changed, 1000) }

    // ── 내려받기 ──
    private fun download(url: String, disposition: String?, mime: String?) {
        val u = Uri.parse(url); val path = (u.encodedPath ?: "/") + (u.encodedQuery?.let { "?$it" } ?: "")
        thread {
            try { val r = Net.call(path, limit = 200 shl 20); if (r.code == 200) store(URLUtil.guessFileName(url, disposition, mime), mime ?: r.type.orEmpty(), r.body) else fail() } catch (_: Exception) { fail() }
        }
    }
    private fun fail() = runOnUiThread { toast("파일을 받지 못했어요. 다시 눌러 주세요") }
    private fun store(name: String, mime: String, bytes: ByteArray) = try {
        val type = mime.substringBefore(';').ifBlank { "application/octet-stream" }
        val v = ContentValues().apply { put(MediaStore.Downloads.DISPLAY_NAME, name.ifBlank { "인시핏" }.replace(Regex("""[/\\:]"""), " ")); put(MediaStore.Downloads.MIME_TYPE, type); put(MediaStore.Downloads.RELATIVE_PATH, Environment.DIRECTORY_DOWNLOADS) }
        val uri = contentResolver.insert(MediaStore.Downloads.EXTERNAL_CONTENT_URI, v)!!
        contentResolver.openOutputStream(uri)!!.use { it.write(bytes) }
        runOnUiThread { toast("다운로드 폴더에 저장했어요") }
    } catch (_: Exception) { fail() }
    private fun toast(t: String) = Toast.makeText(this, t, Toast.LENGTH_SHORT).show()

    // ── 열기와 뒤로 가기 ──
    override fun onNewIntent(i: Intent) {
        super.onNewIntent(i); setIntent(i)
        if (Store.server != server) { recreate(); return }
        if (finishLogin(i)) return
        val hash = Links.hash(i) ?: return
        if (!ready) { failed = false; web.loadUrl("$server/#$hash"); return }
        // 이미 같은 곳이면 주소가 바뀌지 않으므로, 새로 만들기와 검색은 직접 알린다
        val q = JSONObject.quote(if (hash.isEmpty()) "" else "#$hash")
        web.evaluateJavascript("(h=>{if(location.hash===h){if(/^#(new\\/|search)/.test(h))dispatchEvent(new PopStateEvent('popstate',{state:history.state}))}else location.hash=h})($q)", null)
    }
    private fun catchBack(on: Boolean) {
        if (Build.VERSION.SDK_INT < 33 || on == (back != null)) return
        if (on) back = OnBackInvokedCallback { if (web.canGoBack()) web.goBack() else finish() }.also { onBackInvokedDispatcher.registerOnBackInvokedCallback(OnBackInvokedDispatcher.PRIORITY_DEFAULT, it) }
        else { onBackInvokedDispatcher.unregisterOnBackInvokedCallback(back!!); back = null }
    }
    @SuppressLint("GestureBackNavigation") @Deprecated("Android 12 이하") override fun onBackPressed() { if (::web.isInitialized && web.canGoBack()) web.goBack() else @Suppress("DEPRECATION") super.onBackPressed() }

    @Deprecated("") override fun onActivityResult(q: Int, r: Int, d: Intent?) {
        if (q == LOGIN) { if (r == RESULT_OK && ::web.isInitialized) finishLogin(d); return }
        if (q != 1) return
        val clip = d?.clipData; val one = d?.data
        chooser?.onReceiveValue(if (r != RESULT_OK) null else if (clip != null) Array(clip.itemCount) { clip.getItemAt(it).uri } else if (one != null) arrayOf(one) else null); chooser = null
    }

    // ── 흐름 ──
    override fun onSaveInstanceState(b: Bundle) { super.onSaveInstanceState(b); if (::web.isInitialized) web.saveState(b) }
    override fun onConfigurationChanged(n: Configuration) {
        super.onConfigurationChanged(n); lightBars()
        if (::web.isInitialized) { web.setBackgroundColor(getColor(R.color.bg)); findViewById<View>(R.id.root).setBackgroundColor(getColor(R.color.bg)); findViewById<View>(R.id.error).setBackgroundColor(getColor(R.color.bg)) }
    }
    override fun onResume() { super.onResume(); front = true; if (::web.isInitialized) { web.onResume(); askNotifications() } }
    override fun onPause() { front = false; if (::web.isInitialized) { CookieManager.getInstance().flush(); web.onPause() }; super.onPause() }
    override fun onStop() { super.onStop(); if (::web.isInitialized && !isFinishing) { main.removeCallbacks(changed); Sync.refresh(this) } }
    override fun onDestroy() { if (::web.isInitialized) { main.removeCallbacks(changed); (web.parent as? ViewGroup)?.removeView(web); web.destroy() }; super.onDestroy() }

    /** 울릴 알림이 있고 앱을 보고 있을 때만 묻는다. 두 번(다른 날)까지만 묻고 더 조르지 않는다. */
    private fun askNotifications() {
        if (Build.VERSION.SDK_INT < 33 || !front || !Reminders.waiting()) return
        if (Reminders.allowed(this)) return askExact()
        val today = java.time.LocalDate.now().toString(); val days = Store.prefs.getString("askedOn", null)?.split(',').orEmpty()
        if (days.size >= 2 || today in days) return
        Store.prefs.edit().putString("askedOn", (days + today).joinToString(",")).apply()
        requestPermissions(arrayOf(Manifest.permission.POST_NOTIFICATIONS), 2)
    }

    /** 정확한 시각에 울리는 권한은 설정에서만 켤 수 있다. 한 번만 묻고, 켜지 않으면 조금 늦게 울린다. */
    private fun askExact() {
        if (Reminders.exact(getSystemService(AlarmManager::class.java)) || Store.prefs.getBoolean("askedExact", false)) return
        Store.prefs.edit().putBoolean("askedExact", true).apply()
        AlertDialog.Builder(this).setTitle("알림을 제시간에 받을까요?").setMessage("설정에서 '알람 및 리마인더'를 허용하면 정한 시각에 바로 울려요. 허용하지 않으면 조금 늦을 수 있어요.")
            .setNegativeButton("괜찮아요", null)
            .setPositiveButton("설정 열기") { _, _ -> try { startActivity(Intent(Settings.ACTION_REQUEST_SCHEDULE_EXACT_ALARM, Uri.parse("package:$packageName"))) } catch (_: ActivityNotFoundException) { toast("설정을 열지 못했어요") } }.show()
    }

    private companion object {
        const val LOGIN = 2
        val SOCIAL = Regex("/auth/(?!app$)[a-z]+")
        // 앱 CSP가 blob 주소를 다시 읽는 것을 막으므로, 주소를 만들 때 원본을 잠시 들고 있다가 그대로 넘긴다.
        const val SAVE_JS = """(()=>{if(window.__gpsSave)return;window.__gpsSave=1;const B=new Map,mk=URL.createObjectURL.bind(URL),rv=URL.revokeObjectURL.bind(URL);
URL.createObjectURL=o=>{const u=mk(o);if(o instanceof Blob)B.set(u,o);return u};URL.revokeObjectURL=u=>{setTimeout(()=>B.delete(u),2000);rv(u)};
const go=a=>{if(!a.hasAttribute('download'))return false;const n=a.download,send=(d,t)=>GPSAndroid.save('SECRET',n,t||'',d.slice(d.indexOf(',')+1));
if(a.href.startsWith('data:')&&/;base64,/.test(a.href)){send(a.href,a.href.slice(5).split(';')[0]);return true}
const b=B.get(a.href);if(!b)return false;const f=new FileReader;f.onload=()=>send(f.result,b.type);f.readAsDataURL(b);return true};
const c=HTMLAnchorElement.prototype.click;HTMLAnchorElement.prototype.click=function(){if(!go(this))c.call(this)};
document.addEventListener('click',e=>{const a=e.target&&e.target.closest&&e.target.closest('a[download]');if(a&&go(a))e.preventDefault()},true)})()"""
    }
}
