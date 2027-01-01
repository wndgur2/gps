package app.gps

import android.app.Activity
import android.graphics.Insets
import android.os.Build
import android.view.View
import android.view.WindowInsets

/** 시스템 바, 카메라 구멍, 키보드를 피해 안쪽 여백을 준다. 안의 화면에는 여백을 다시 넘기지 않는다. */
fun Activity.fitInsets(v: View, onInsets: ((Insets) -> Unit)? = null) {
    if (Build.VERSION.SDK_INT >= 30) window.setDecorFitsSystemWindows(false)
    else @Suppress("DEPRECATION") { window.decorView.systemUiVisibility = View.SYSTEM_UI_FLAG_LAYOUT_STABLE or View.SYSTEM_UI_FLAG_LAYOUT_FULLSCREEN or View.SYSTEM_UI_FLAG_LAYOUT_HIDE_NAVIGATION }
    val (l, t, r, b) = listOf(v.paddingLeft, v.paddingTop, v.paddingRight, v.paddingBottom)
    v.setOnApplyWindowInsetsListener { _, w ->
        val i = if (Build.VERSION.SDK_INT >= 30) w.getInsets(WindowInsets.Type.systemBars() or WindowInsets.Type.displayCutout() or WindowInsets.Type.ime())
            else @Suppress("DEPRECATION") Insets.of(w.systemWindowInsetLeft, w.systemWindowInsetTop, w.systemWindowInsetRight, w.systemWindowInsetBottom)
        v.setPadding(l + i.left, t + i.top, r + i.right, b + i.bottom); onInsets?.invoke(i)
        if (Build.VERSION.SDK_INT >= 30) WindowInsets.CONSUMED else @Suppress("DEPRECATION") w.consumeSystemWindowInsets()
    }
    lightBars()
}

/** 밝은 화면에서는 시스템 바의 글자를 어둡게 */
fun Activity.lightBars() {
    val dark = resources.configuration.isNightModeActiveCompat()
    if (Build.VERSION.SDK_INT >= 30) {
        val m = android.view.WindowInsetsController.APPEARANCE_LIGHT_STATUS_BARS or android.view.WindowInsetsController.APPEARANCE_LIGHT_NAVIGATION_BARS
        window.decorView.windowInsetsController?.setSystemBarsAppearance(if (dark) 0 else m, m)
    } else @Suppress("DEPRECATION") {
        val m = View.SYSTEM_UI_FLAG_LIGHT_STATUS_BAR or View.SYSTEM_UI_FLAG_LIGHT_NAVIGATION_BAR
        window.decorView.systemUiVisibility = window.decorView.systemUiVisibility.let { if (dark) it and m.inv() else it or m }
    }
}
