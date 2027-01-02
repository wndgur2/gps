package app.gps

import android.Manifest
import android.app.AlarmManager
import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.net.Uri
import android.os.Build
import org.json.JSONObject
import java.time.LocalDateTime
import java.time.ZoneId

/** 알림 예약. 예약한 목록을 적어 두어, 꺼져 있던 동안 지난 알림도 켜지면 보여 준다. */
object Reminders {
    private const val CHANNEL = "reminder"
    private fun key(id: String, at: String) = "$at|$id"
    private fun millis(at: String) = try { LocalDateTime.parse(at).atZone(ZoneId.systemDefault()).toInstant().toEpochMilli() } catch (_: Exception) { null }
    private fun saved() = JSONObject(Store.prefs.getString("alarms", null) ?: "{}")

    private fun intent(c: Context, key: String) = PendingIntent.getBroadcast(c, 0, Intent(c, ReminderReceiver::class.java).setData(Uri.Builder().scheme("gps").authority("remind").appendPath(key).build()), PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT)

    fun exact(am: AlarmManager) = Build.VERSION.SDK_INT < 31 || am.canScheduleExactAlarms()

    @Synchronized fun sync(c: Context) {
        val s = Store.state() ?: return
        val am = c.getSystemService(AlarmManager::class.java); val old = saved(); val now = System.currentTimeMillis(); val next = JSONObject()
        for (r in s.reminders) {
            val k = key(r.id, r.at); val t = millis(r.at) ?: continue
            if (t <= now && !old.has(k)) continue // 이미 지난 것은 새로 울리지 않는다
            next.put(k, r.title)
            if (t <= now) { show(c, r.id, r.title); next.remove(k); continue }
            val pi = intent(c, k)
            if (exact(am)) am.setExactAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, t, pi) else am.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, t, pi)
        }
        old.keys().forEach { if (!next.has(it)) { val pi = intent(c, it); am.cancel(pi); pi.cancel() } }
        Store.prefs.edit().putString("alarms", next.toString()).apply()
    }

    /** 계정이나 서버가 바뀌면 이전 사람의 알림을 예약한 것과 떠 있는 것까지 없앤다. */
    @Synchronized fun clear(c: Context) {
        val am = c.getSystemService(AlarmManager::class.java)
        saved().keys().forEach { val pi = intent(c, it); am.cancel(pi); pi.cancel() }
        Store.prefs.edit().remove("alarms").commit()
        c.getSystemService(NotificationManager::class.java).cancelAll()
    }

    @Synchronized fun fire(c: Context, key: String) {
        val j = saved(); val title = j.str(key) ?: return
        j.remove(key); Store.prefs.edit().putString("alarms", j.toString()).commit()
        show(c, key.substringAfter('|'), title)
    }

    fun waiting() = saved().length() > 0
    fun allowed(c: Context) = Build.VERSION.SDK_INT < 33 || c.checkSelfPermission(Manifest.permission.POST_NOTIFICATIONS) == PackageManager.PERMISSION_GRANTED

    private fun show(c: Context, id: String, title: String) {
        if (!allowed(c)) return
        val nm = c.getSystemService(NotificationManager::class.java)
        nm.createNotificationChannel(NotificationChannel(CHANNEL, "알림", NotificationManager.IMPORTANCE_HIGH).apply { description = "날짜에 걸어 둔 알림" })
        nm.notify(id, 1, Notification.Builder(c, CHANNEL).setSmallIcon(R.drawable.ic_stat).setColor(Store.tint?.accent?.get(if (c.resources.configuration.isNightModeActiveCompat()) 1 else 0) ?: c.getColor(R.color.accent)).setContentTitle(title)
            .setCategory(Notification.CATEGORY_REMINDER).setAutoCancel(true).setContentIntent(Links.open(c, id)).build())
    }
}

class ReminderReceiver : BroadcastReceiver() {
    override fun onReceive(c: Context, i: Intent) { i.data?.lastPathSegment?.let { Reminders.fire(c, it) } }
}

/** 켜짐, 업데이트, 시각·시간대 변경, 자정, 목표 바꿔 보여 줄 때 */
class SystemReceiver : BroadcastReceiver() {
    override fun onReceive(c: Context, i: Intent) {
        if (Store.server == null) return
        if (i.action != Widgets.TICK) { Sync.schedule(c); Reminders.sync(c) }
        Widgets.updateAll(c, force = i.action == Intent.ACTION_MY_PACKAGE_REPLACED || i.action == Intent.ACTION_LOCALE_CHANGED)
        Widgets.scheduleTick(c)
        val p = goAsync(); p.finishIn(8000)
        // 날짜가 그대로인 차례 바꾸기라면 새로 받을 것이 없다
        if (i.action == Widgets.TICK && Store.dataDate == java.time.LocalDate.now().toString()) p.finishOnce() else Sync.refresh(c) { p.finishOnce() }
    }
}
