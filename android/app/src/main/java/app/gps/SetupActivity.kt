package app.gps

import android.app.Activity
import android.content.Intent
import android.os.Bundle
import android.view.View
import android.widget.EditText
import android.widget.TextView

/** 서버 주소를 정하거나 바꾸는 화면 */
class SetupActivity : Activity() {
    override fun onCreate(b: Bundle?) {
        super.onCreate(b); setContentView(R.layout.a_setup); fitInsets(findViewById(R.id.root))
        val url = findViewById<EditText>(R.id.url); val msg = findViewById<TextView>(R.id.msg)
        if (b == null) { url.setText(Store.server ?: BuildConfig.SERVER); url.setSelection(url.text.length) }
        val save = {
            val o = Store.origin(url.text.toString())
            if (o == null) msg.text = "https://로 시작하는 주소를 적어 주세요"
            else {
                if (o != Store.server) Reminders.clear(this)
                Store.setServer(o); Widgets.updateAll(this, force = true)
                startActivity(Intent(this, MainActivity::class.java).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_CLEAR_TASK)); finish()
            }
        }
        findViewById<View>(R.id.save).setOnClickListener { save() }
        url.setOnEditorActionListener { _, _, _ -> save(); true }
        if (url.text.isEmpty()) url.requestFocus()
    }
}
