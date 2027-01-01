package app.gps

import android.app.Application
import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.content.IntentFilter

class App : Application() {
    override fun onCreate() {
        super.onCreate()
        Store.init(this)
        // 잠금 해제 방송은 앱이 떠 있을 때만 받을 수 있다. 꺼져 있을 때는 주기 작업이 맡는다.
        registerReceiver(object : BroadcastReceiver() {
            override fun onReceive(c: Context, i: Intent) { if (Widgets.any(c)) Sync.refresh(c, minGap = 3 * 60_000L) }
        }, IntentFilter(Intent.ACTION_USER_PRESENT))
    }
}
