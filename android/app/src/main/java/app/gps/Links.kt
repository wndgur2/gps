package app.gps

import android.app.PendingIntent
import android.content.Context
import android.content.Intent
import android.net.Uri

/** 웹 화면의 주소 조각(#…)으로 여는 방법 */
object Links {
    private val OK = Regex("""[\w\-/:]{0,80}""")
    fun intent(c: Context, hash: String): Intent = Intent(c, MainActivity::class.java).setAction(Intent.ACTION_VIEW).setData(Uri.parse("gps://open/" + if (hash.startsWith("local:")) "" else hash)).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
    fun open(c: Context, hash: String): PendingIntent = PendingIntent.getActivity(c, 0, intent(c, hash), PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT)
    /** 열 곳이 적힌 인텐트면 조각을, 그냥 연 것이면 null */
    fun hash(i: Intent?): String? = i?.data?.takeIf { it.scheme == "gps" && it.host == "open" }?.path?.removePrefix("/")?.takeIf { OK.matches(it) }
    fun add(c: Context, type: String = "plan", today: Boolean = false): PendingIntent = PendingIntent.getActivity(c, 0, addIntent(c, type, today), PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT)
    fun addIntent(c: Context, type: String, today: Boolean = false): Intent = Intent(c, QuickAddActivity::class.java).setData(Uri.parse("gps://add/$type${if (today) "/today" else ""}")).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_CLEAR_TASK)
}
