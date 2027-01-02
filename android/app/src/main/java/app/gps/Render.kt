package app.gps

import android.app.PendingIntent
import android.appwidget.AppWidgetManager
import android.content.Context
import android.content.Intent
import android.graphics.Color
import android.graphics.Typeface
import android.net.Uri
import android.os.Build
import android.text.StaticLayout
import android.text.TextPaint
import android.util.TypedValue
import java.time.LocalDate
import java.time.LocalDateTime
import java.time.YearMonth
import java.time.ZoneOffset

private val NAMES = arrayOf("일", "월", "화", "수", "목", "금", "토")
private val LocalDate.sunday get() = dayOfWeek.value % 7 // 0=일
private val HANGUL = Regex("(?<=[\\uAC00-\\uD7A3\\w.,?!'\"])(?=[\\uAC00-\\uD7A3\\w.,?!'\"])")
/** 한글이 낱말 가운데서 줄이 바뀌지 않게 글자 사이를 붙인다. */
private fun String.keepWords() = replace(HANGUL, "\u2060")
fun LocalDate.korean() = "${monthValue}월 ${dayOfMonth}일"

/** 위젯 하나를 [w]×[h]dp 크기로 그린다. 받아 둔 데이터만 쓰고 네트워크를 기다리지 않는다. */
class Render(private val c: Context, private val kind: Kind, private val id: Int, private val w: Int, private val h: Int) {
    private val px = c.resources.displayMetrics.density
    private lateinit var s: State

    fun build(): RV {
        if (Store.server == null) return message("인시핏을 열어 서버 주소를 알려 주세요", Links.open(c, ""))
        if (Store.signedOut) return message(c.getString(R.string.sign_in), Links.open(c, ""))
        if (kind == Kind.ADD) return add()
        s = Store.state() ?: return message(c.getString(R.string.loading), Links.open(c, ""))
        return when (kind) {
            Kind.GLANCE -> glance(); Kind.TODAY -> today(); Kind.NEXT -> next(); Kind.GPS -> structure(); Kind.CAL -> calendar(); Kind.WEEK -> week()
            Kind.ADD -> add(); Kind.RECENT -> recent(); Kind.PAGE -> page(); Kind.PROGRESS -> progress(); Kind.WORRY -> worry()
        }
    }

    // ── 함께 쓰는 것 ──
    private fun message(t: String, pi: PendingIntent) = RV(c, R.layout.w_message).text(R.id.m_text, t).click(android.R.id.background, t, pi)
    private fun RV.open(view: Int, hash: String) = click(view, "open:$hash", Links.open(c, hash))
    private fun RV.tap(view: Int, what: String, v: String = "-") = click(view, "$what:$v", ActionReceiver.tap(c, id, what, v))
    private fun pickAgain(t: String) = message(t, PendingIntent.getActivity(c, id, Intent(c, ConfigActivity::class.java).putExtra(AppWidgetManager.EXTRA_APPWIDGET_ID, id).setData(Uri.parse("gps://config/$id")).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_CLEAR_TASK), PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT))

    private fun layout(t: String, sp: Float, widthDp: Int, bold: Boolean, mult: Float) = StaticLayout.Builder.obtain(t, 0, t.length, TextPaint(TextPaint.ANTI_ALIAS_FLAG).apply {
        textSize = TypedValue.applyDimension(TypedValue.COMPLEX_UNIT_SP, sp, c.resources.displayMetrics); if (bold) typeface = Typeface.DEFAULT_BOLD
    }, (widthDp * px).toInt().coerceAtLeast(1)).setMaxLines(9).setIncludePad(false).setUseLineSpacingFromFallbacks(true).setLineSpacing(0f, mult).build()
    private fun lineCount(t: String, sp: Float, widthDp: Int, bold: Boolean = false) = layout(t, sp, widthDp, bold, 1f).lineCount
    /** 한글 한 줄의 높이(dp). 기기의 글꼴과 글자 크기 설정이 그대로 반영된다. */
    private fun lineDp(sp: Float, mult: Float = 1f) = layout("가\n가", sp, 100, false, mult).getLineTop(1) / px
    private fun headDp(sp: Float) = lineDp(sp, .92f)

    private fun mark(x: Item) = when (x.type) { "plan" -> if (x.done) R.drawable.ic_check_on else R.drawable.ic_check_off; "system" -> R.drawable.mk_system; "worry" -> R.drawable.mk_worry; "goal" -> R.drawable.mk_goal; else -> R.drawable.ic_page }
    private fun thumb(url: String?, dp: Int) = ((dp * px).toInt()).let { Covers.bitmap(c, url, it, it, it / 2f) }
    private fun RV.photo(view: Int, g: Goal, dp: Int) = apply { thumb(g.cover, dp)?.let { bitmap(view, it) } ?: image(view, R.drawable.mk_goal) }

    /** 목록의 한 줄. 계획이면 왼쪽을 눌러 체크하고, 나머지를 누르면 연다. */
    private fun row(x: Item, sub: String?, layout: Int = R.layout.row_item, day: String? = null, dayCol: Boolean = false) = RV(c, layout).apply {
        text(R.id.r_title, x.title.keepWords()); describe(R.id.r_title, x.title); text(R.id.r_sub, sub); image(R.id.r_mark, mark(x))
        color(R.id.r_title, if (x.done) R.color.ink3 else R.color.ink)
        if (layout == R.layout.row_item) { text(R.id.r_day, day); if (dayCol) int(R.id.r_day, "setVisibility", if (day == null) 4 else 0) }
        fill(R.id.row, ActionReceiver.fill("open", x.id))
        if (x.type == "plan" && !x.local) { fill(R.id.r_check, ActionReceiver.fill("status", x.id, if (x.done) "todo" else "done")); describe(R.id.r_check, if (x.done) "${x.title}, 완료 취소" else "${x.title}, 완료") }
        else fill(R.id.r_check, ActionReceiver.fill("open", x.id))
    }
    private fun key(t: String) = t.hashCode().toLong() shl 20
    private fun goalNames(x: Item) = x.goals.mapNotNull { s.goal(it)?.title }.joinToString(", ").ifEmpty { null }
    private fun RV.rows(list: List<Pair<Long, RV>>, empty: String) = apply {
        list(R.id.list, id, list.take(80).distinctBy { it.first }, 4); show(R.id.list, list.isNotEmpty())
        text(R.id.empty, empty); show(R.id.empty, list.isEmpty())
    }
    private fun RV.header(title: String?, sub: String? = null, open: String = "", btn: Boolean = false) = apply {
        show(R.id.h_row, title != null); text(R.id.h_title, title); text(R.id.h_sub, sub); open(R.id.h_open, open); show(R.id.h_btn, btn); show(R.id.h_undo, false); show(R.id.h_back, false); show(R.id.h_icon, false)
    }

    // ── 1. 목표 한눈에 ──
    private fun glance(): RV {
        val pick = Widgets.pref(id, "goal") ?: Widgets.ALL
        val all = if (pick == Widgets.ALL) s.active else listOfNotNull(s.goal(pick))
        if (all.isEmpty()) return if (pick == Widgets.ALL) message("첫 목표를 적으면 여기에 보여요", Links.open(c, "new/goal")) else pickAgain("보여 줄 목표를 다시 골라 주세요")
        val slot = LocalDateTime.now().toEpochSecond(ZoneOffset.UTC) / 3600 / Widgets.SLOT_HOURS
        val g = all[((slot + (Widgets.pref(id, "i")?.toLongOrNull() ?: 0)) % all.size).toInt()]
        val turn = all.size > 1; val narrow = h < 118 && turn
        val rv = RV(c, R.layout.w_glance)
        val big = minOf(1f, 1000f / (w * px)); val cover = Covers.bitmap(c, g.cover, (w * px * big).toInt(), (h * px * big).toInt(), if (Build.VERSION.SDK_INT < 31) 22 * px * big else 0f)
        val onPhoto = cover != null
        rv.show(R.id.g_tint, !onPhoto).show(R.id.g_scrim, onPhoto).show(R.id.g_cover, onPhoto)
        if (cover != null) rv.bitmap(R.id.g_cover, cover).image(R.id.g_scrim, if (bright(cover)) R.drawable.scrim else R.drawable.scrim_soft) else { val a = try { Color.parseColor(g.accent) } catch (_: Exception) { 0xff386f3b.toInt() }; rv.colorInt(R.id.g_tint, "setColorFilter", mix(0xfffcfaf6.toInt(), a, .13f), mix(0xff171511.toInt(), a, .24f)) }
        fun ink(v: Int, res: Int, white: Int) { if (onPhoto) rv.colorInt(v, "setTextColor", white, white) else rv.color(v, res) }
        ink(R.id.g_title, R.color.ink2, 0xf2ffffff.toInt()); ink(R.id.g_why, R.color.ink, Color.WHITE); ink(R.id.g_memo, R.color.ink2, 0xe6ffffff.toInt()); ink(R.id.g_plan, R.color.ink, Color.WHITE)
        rv.pad(R.id.g_open, 18, 12, if (narrow) 56 else 18, if (h < 118) 12 else 16)

        // 크게 보일 문장을 먼저 놓고, 남는 높이만큼만 나머지를 채운다
        val why = g.why.firstOrNull(); val raw = why ?: g.title; val head = raw.keepWords(); val tw = w - if (narrow) 74 else 36
        // 아주 낮은 위젯에서는 목표 이름보다 첫 문장이 먼저다
        val named = why != null && !(h < 104 && lineCount(head, 16f, tw, true) * headDp(16f) > h - 29 - lineDp(14f))
        var left = h - 28f - if (named) lineDp(14f) + 5 else 0f
        val size = listOf(26f, 23f, 20f, 18f, 16f).firstOrNull { it <= (if (w < 180) 18f else 26f) && it * 7 < h + 10 && lineCount(head, it, tw, true) * headDp(it) <= left * (if (h < 150) 1f else .74f) } ?: 16f
        val lines = minOf(lineCount(head, size, tw, true), (left / headDp(size)).toInt().coerceIn(1, 6)); left -= lines * headDp(size)
        rv.text(R.id.g_title, g.title.takeIf { named }).pad(R.id.g_title, 0, 0, if (turn && !narrow) 34 else 0, 0).text(R.id.g_why, head).describe(R.id.g_why, raw).size(R.id.g_why, size).lines(R.id.g_why, lines)
        val plan = g.next.firstOrNull(); val planH = 10 + maxOf(20f, lineDp(14f))
        val showPlan = plan != null && h >= 150 && left >= planH; if (showPlan) left -= planH
        val memo = g.why.getOrNull(1)?.keepWords(); val ml = if (memo != null && h >= 150) minOf(3, ((left - 8 - if (turn) 34 else 0) / lineDp(14f)).toInt(), lineCount(memo, 14f, tw)) else 0
        rv.text(R.id.g_memo, memo.takeIf { ml > 0 }).lines(R.id.g_memo, maxOf(1, ml))
        rv.show(R.id.g_next, showPlan); if (showPlan) rv.text(R.id.g_plan, plan!!.title).image(R.id.g_mark, if (onPhoto) R.drawable.mk_plan_white else R.drawable.mk_plan)
        rv.show(R.id.g_go, turn); if (turn) rv.image(R.id.g_go, if (onPhoto) R.drawable.ic_next_white else R.drawable.ic_next).int(R.id.g_go, "setBackgroundResource", if (onPhoto) R.drawable.scrim_btn else R.drawable.tap_round).tap(R.id.g_go, "turn")
        return rv.open(R.id.g_open, g.id)
    }
    /** 글자가 놓이는 아래쪽이 밝은 사진인지. 밝으면 그늘을 짙게 깔아 글자를 읽게 한다. */
    private fun bright(b: android.graphics.Bitmap): Boolean {
        var sum = 0f; for (y in 0..7) for (x in 0..7) sum += Color.luminance(b.getPixel((b.width - 1) * x / 7, b.height * 3 / 10 + (b.height * 7 / 10 - 1) * y / 7))
        return sum / 64 > .07f
    }
    private fun mix(a: Int, b: Int, t: Float) = Color.rgb((Color.red(a) + (Color.red(b) - Color.red(a)) * t).toInt(), (Color.green(a) + (Color.green(b) - Color.green(a)) * t).toInt(), (Color.blue(a) + (Color.blue(b) - Color.blue(a)) * t).toInt())

    // ── 2. 오늘 ──
    private fun today(): RV {
        val d = LocalDate.now()
        return RV(c, R.layout.w_list).header("오늘", "${d.korean()} ${NAMES[d.sunday]}요일".takeIf { w >= 200 }, btn = true).click(R.id.h_btn, "add", Links.add(c, "plan", today = true))
            .rows(s.todayItems.map { key(it.id) to row(it, goalNames(it)) }, "오늘은 비어 있어요")
    }

    // ── 3. 다음 단계 ──
    private fun next(): RV {
        if (Widgets.pref(id, "kind") == null) Widgets.setPref(id, "kind", "next")
        val pick = Widgets.pref(id, "goal") ?: Widgets.ALL; val one = if (pick == Widgets.ALL) null else s.goal(pick) ?: return pickAgain("보여 줄 목표를 다시 골라 주세요")
        val roomy = h >= 110
        val rv = RV(c, R.layout.w_list).header(if (roomy) one?.title ?: "다음 단계" else null, open = one?.id.orEmpty())
        if (one != null && roomy) rv.photo(R.id.h_icon, one, 26)
        val undo = Widgets.pref(id, "undo")?.split('|')?.takeIf { System.currentTimeMillis() - it[1].toLong() < 120_000 }?.get(0)
        if (undo != null && roomy && s.goals.any { g -> g.plans.any { it.id == undo && it.done } }) rv.text(R.id.h_undo, "되돌리기").click(R.id.h_undo, "undo:$undo", ActionReceiver.tap(c, id, "status", undo, "todo"))
        val list = if (one != null) one.next.mapIndexed { i, p -> val sub = p.date?.let { State.day(it).korean() }; if (i == 0) key("top" + p.id) to row(p, sub, R.layout.row_next) else key(p.id) to row(p, sub) }
            else s.active.mapNotNull { g -> g.next.firstOrNull()?.let { p -> key(g.id + p.id) to row(p, g.title) } }
        return rv.rows(if (roomy) list else list.take(maxOf(1, (h - 8) / 50)), if (one != null && one.plans.isEmpty() || s.active.all { it.plans.isEmpty() }) "아직 계획이 없어요" else "남은 계획이 없어요")
    }

    // ── 4. GPS 구조 ──
    private fun structure(): RV {
        val g = (Widgets.pref(id, "goal")?.takeIf { it != Widgets.ALL }?.let { s.goal(it) ?: return pickAgain("보여 줄 목표를 다시 골라 주세요") } ?: s.active.firstOrNull()) ?: return message("첫 목표를 적으면 여기에 보여요", Links.open(c, "new/goal"))
        val wide = w >= 260; val rv = RV(c, if (wide) R.layout.w_gps_wide else R.layout.w_gps_narrow)
        rv.photo(R.id.p_photo, g, 40).text(R.id.p_title, g.title.keepWords()).describe(R.id.p_title, g.title).text(R.id.p_why, g.why.firstOrNull().takeIf { wide }).lines(R.id.p_title, if (wide) 1 else 2).clear(R.id.plans).clear(R.id.systems).clear(R.id.worries).open(android.R.id.background, g.id)
        val label = lineDp(13f) + 4; val body = h - 32f - 42 - 14
        fun rail(room: Float) {
            val roomy = Build.VERSION.SDK_INT >= 31 && room / 44 >= minOf(g.plans.size, 4); val n = (room / if (roomy) 44 else 34).toInt().coerceAtLeast(1)
            val at = g.plans.indexOfFirst { !it.done && it.status != "paused" }.let { if (it < 0) g.plans.size else it }
            val from = (at - 1).coerceIn(0, maxOf(0, g.plans.size - n)); val end = minOf(g.plans.size, from + n)
            for (i in from until end) { val p = g.plans[i]
                rv.add(R.id.plans, RV(c, R.layout.row_rail).apply {
                    val line = { v: Int, on: Boolean, done: Boolean -> if (on) image(v, if (done) R.color.accent else R.color.border) else int(v, "setVisibility", 4) }
                    line(R.id.t_up, i > 0, g.plans.getOrNull(i - 1)?.done == true); line(R.id.t_down, i < g.plans.size - 1, p.done)
                    image(R.id.t_dot, if (p.done) R.drawable.ic_check_on else if (i == at) R.drawable.ic_step_next else R.drawable.ic_check_off)
                    text(R.id.r_title, p.title.keepWords().takeIf { i != at }); text(R.id.r_bold, p.title.keepWords().takeIf { i == at }); color(R.id.r_title, R.color.ink2)
                    if (roomy) height(R.id.rail, 44f).size(R.id.r_title, 13f).size(R.id.r_bold, 13f).lines(R.id.r_title, 2).lines(R.id.r_bold, 2)
                })
            }
        }
        fun marks(box: Int, labelId: Int, list: List<Item>, n: Int, icon: Int) { val shown = if (n <= 0) emptyList() else list.take(n); rv.show(labelId, shown.isNotEmpty()); shown.forEach { rv.add(box, RV(c, R.layout.row_mark).image(R.id.r_mark, icon).text(R.id.r_title, it.title)) } }
        if (wide) {
            rail(body - label); rv.show(R.id.plans_label, g.plans.isNotEmpty())
            val room = ((body - 2 * label - 10) / 26).toInt().coerceAtLeast(1)
            // 고민은 적어도 하나는 보이게 남긴다
            val wn = if (g.worries.isEmpty()) 0 else maxOf(1, minOf(g.worries.size, room - g.systems.size)); val sn = room - wn
            marks(R.id.systems, R.id.systems_label, g.systems, if (wn == 0) room + 1 else sn, R.drawable.mk_system); marks(R.id.worries, R.id.worries_label, g.worries, wn, R.drawable.mk_worry)
        } else {
            var left = body
            val sections = 1 + (if (g.systems.isNotEmpty()) 1 else 0) + (if (g.worries.isNotEmpty()) 1 else 0)
            val pn = minOf(g.plans.size, maxOf(1, ((left - label - (sections - 1) * (label + 36)) / 34).toInt())); rail(pn * 34f); rv.show(R.id.plans_label, g.plans.isNotEmpty())
            left -= pn * 34 + label
            val wn = if (g.worries.isNotEmpty() && left - (if (g.systems.isNotEmpty()) 2 else 1) * (label + 36) >= 0) 1 else 0
            val sn = ((left - label - 8 - wn * (label + 36)) / 26).toInt(); marks(R.id.systems, R.id.systems_label, g.systems, sn, R.drawable.mk_system)
            left -= if (g.systems.isNotEmpty() && sn > 0) minOf(sn, g.systems.size) * 26 + label + 8 else 0f
            marks(R.id.worries, R.id.worries_label, g.worries, if (wn == 0) 0 else ((left - label - 8) / 26).toInt(), R.drawable.mk_worry)
        }
        return rv
    }

    // ── 5. 달력 ──
    private fun cell(d: LocalDate, sel: LocalDate?, dim: Boolean, name: Boolean, dots: Boolean) = RV(c, R.layout.cal_cell).apply {
        val items = s.days[d.toString()].orEmpty(); val now = d.toString() == s.today; val on = d == sel
        text(R.id.c_name, if (name) NAMES[d.sunday] else null); text(R.id.c_num, d.dayOfMonth.toString())
        if (now) today(R.id.c_num) else int(R.id.c_num, "setBackgroundResource", if (on) R.drawable.num_sel else 0)
        color(R.id.c_num, if (now) R.color.on_accent else if (dim) R.color.ink3 else R.color.ink)
        show(R.id.c_dots, dots); if (dots && items.any { it.type == "plan" }) image(R.id.d1, R.drawable.dot_plan) else show(R.id.d1, false); show(R.id.d2, dots && items.any { it.type == "system" }); show(R.id.d3, dots && items.any { it.type != "plan" && it.type != "system" })
        describe(R.id.cell, "${d.korean()} ${NAMES[d.sunday]}요일${if (items.isEmpty()) "" else ", ${items.size}개"}")
        tap(R.id.cell, "day", d.toString())
    }
    private fun dayRows(d: LocalDate) = s.days[d.toString()].orEmpty().map { key("$d" + it.id) to row(it, null) }
    private fun calendar(): RV {
        val now = LocalDate.now(); val m = Widgets.viewedMonth(id) ?: YearMonth.now(); val sel = Widgets.today(id, "day")?.let { LocalDate.parse(it) }
        val first = m.atDay(1); val start = first.minusDays(first.sunday.toLong()); val weeks = ((first.sunday + m.lengthOfMonth()) + 6) / 7
        val grid = weeks * 42; val room = h - 12 - 48 - 20 - grid; val split = Build.VERSION.SDK_INT >= 31 && room >= 110
        if (!split && sel != null) return RV(c, R.layout.w_list).header("${sel.korean()} ${NAMES[sel.sunday]}요일").show(R.id.h_back, true).tap(R.id.h_back, "day").rows(dayRows(sel), "이 날은 비어 있어요")
        val rv = RV(c, R.layout.w_cal).text(R.id.c_title, (if (m.year != now.year) "${m.year}년 " else "") + "${m.monthValue}월").tap(R.id.c_prev, "month", m.minusMonths(1).toString()).tap(R.id.c_next, "month", m.plusMonths(1).toString()).tap(R.id.c_title, "month", YearMonth.now().toString())
        rv.clear(R.id.c_names).clear(R.id.c_grid)
        val rowH = (h - 12f - 48 - 20) / weeks; val names = rowH >= 31
        if (names) NAMES.forEach { rv.add(R.id.c_names, RV(c, R.layout.cal_name).text(R.id.r_title, it)) }
        val day = if (split) sel ?: (if (m == YearMonth.now()) now else first) else null
        for (r in 0 until weeks) rv.add(R.id.c_grid, RV(c, R.layout.cal_week).apply { clear(R.id.week); for (i in 0..6) { val d = start.plusDays(r * 7L + i); add(R.id.week, cell(d, day, d.monthValue != m.monthValue, false, rowH >= 33)) } })
        rv.show(R.id.c_box, split)
        if (split) { rv.height(R.id.c_box, room.toFloat().coerceAtMost(h * .5f)).text(R.id.c_day, "${day!!.korean()} ${NAMES[day.sunday]}요일"); val l = dayRows(day); rv.list(R.id.list, id, l, 4).show(R.id.list, l.isNotEmpty()).show(R.id.empty, l.isEmpty()) }
        return rv
    }

    // ── 6. 이번 주 ──
    private fun week(): RV {
        val now = LocalDate.now(); val start = now.minusDays(now.sunday.toLong()); val sel = Widgets.today(id, "day")?.let { LocalDate.parse(it) } ?: now
        val rv = RV(c, R.layout.w_week).clear(R.id.week); val tall = h >= 124
        for (i in 0..6) rv.add(R.id.week, cell(start.plusDays(i.toLong()), sel, false, true, true))
        rv.show(R.id.w_box, tall).int(android.R.id.background, "setGravity", if (tall) 48 else 16)
        if (!tall) return rv.open(android.R.id.background, "gps")
        // 고른 날은 전부, 그 뒤로는 날짜를 정해 둔 것만. 매주 도는 시스템은 위의 점으로 충분하다.
        val rows = (0..6).map { start.plusDays(it.toLong()) }.filter { it >= sel }.flatMap { d ->
            s.days[d.toString()].orEmpty().filter { d == sel || it.type != "system" }.mapIndexed { i, x -> key("$d${x.id}") to row(x, null, day = (if (d == now) "오늘" else "${NAMES[d.sunday]} ${d.dayOfMonth}").takeIf { i == 0 }, dayCol = true) }
        }
        return rv.list(R.id.list, id, rows, 4).show(R.id.list, rows.isNotEmpty()).show(R.id.empty, rows.isEmpty())
    }

    // ── 7. 빠른 추가 ──
    private fun add(): RV {
        val field = w >= 280
        return RV(c, R.layout.w_add).show(R.id.a_field, field).image(R.id.a_mark, R.drawable.mk_plan).int(android.R.id.background, "setGravity", 17).click(R.id.a_field, "last", Links.add(c, "last"))
            .click(R.id.a_plan, "plan", Links.add(c, "plan")).click(R.id.a_worry, "worry", Links.add(c, "worry")).click(R.id.a_page, "page", Links.add(c, "page"))
    }

    // ── 8. 즐겨찾기와 최근 ──
    private fun recent(): RV {
        fun line(x: Item) = key(x.id) to RV(c, R.layout.row_page).apply {
            val t = thumb(x.cover, 26)
            if (t != null) bitmap(R.id.r_mark, t) else if (x.icon != null) show(R.id.r_mark, false) else image(R.id.r_mark, if (x.type == "plan") R.drawable.mk_plan else mark(x))
            text(R.id.r_emoji, x.icon.takeIf { t == null }).text(R.id.r_title, x.title).fill(R.id.row, ActionReceiver.fill("open", x.id))
        }
        fun head(t: String) = key("#$t") to RV(c, R.layout.row_head).text(R.id.r_title, t)
        val fav = s.favorites; val rec = s.recent.filter { r -> fav.none { it.id == r.id } }
        val rows = (if (fav.isEmpty()) emptyList() else listOf(head("즐겨찾기")) + fav.map(::line)) + (if (rec.isEmpty()) emptyList() else listOf(head("최근")) + rec.map(::line))
        return RV(c, R.layout.w_list).header(null).pad(R.id.list, 0, 8, 0, 10).rows(rows, "열어 본 페이지가 아직 없어요")
    }

    // ── 9. 페이지 ──
    private fun page(): RV {
        val pid = Widgets.pref(id, "page") ?: return pickAgain("보여 줄 페이지를 골라 주세요")
        val p = Store.page(pid) ?: return message(c.getString(R.string.loading), Links.open(c, pid))
        if (p.optBoolean("gone")) return pickAgain("페이지가 없어졌어요. 다시 골라 주세요")
        val pending = Store.pendingChecks(pid); val count = IntArray(8)
        val lines = p.optJSONArray("lines")?.objects().orEmpty()
        val rows = lines.take(79).mapIndexed { i, l ->
            val kind = l.optString("kind", "text"); val depth = l.optInt("indent").coerceIn(0, 6); val block = l.optString("block"); val t = l.optString("text")
            if (kind == "number") count[depth]++ else count[depth] = 0
            for (k in depth + 1..7) count[k] = 0
            val on = pending[block] ?: l.optBoolean("checked")
            (if (block.isEmpty()) i.toLong() else key(block)) to RV(c, R.layout.row_line).apply {
                pad(R.id.row, 16 + depth * 18, 0, 16, 0); val head = kind in setOf("h1", "h2", "h3")
                int(R.id.row, "setGravity", if (kind == "check") 16 else 48); show(R.id.l_check, kind == "check"); show(R.id.l_bar, kind == "quote")
                text(R.id.l_mark, when (kind) { "bullet" -> "•"; "number" -> "${count[depth]}."; else -> null })
                text(R.id.l_text, if (!head && kind != "code") t.ifEmpty { " " } else null); text(R.id.l_bold, t.takeIf { head }); text(R.id.l_code, t.takeIf { kind == "code" })
                if (head) size(R.id.l_bold, when (kind) { "h1" -> 20f; "h2" -> 18f; else -> 16f })
                color(R.id.l_text, if (kind == "check" && on) R.color.ink3 else if (kind == "quote") R.color.ink2 else R.color.ink)
                fill(R.id.row, ActionReceiver.fill("open", pid))
                if (kind == "check") image(R.id.l_box, if (on) R.drawable.ic_check_on else R.drawable.ic_check_off).describe(R.id.l_check, if (on) "$t, 완료 취소" else "$t, 완료").fill(R.id.l_check, ActionReceiver.fill("line", pid, "$block|${if (on) 0 else 1}"))
            }
        } + if (lines.size > 79) listOf(1L to RV(c, R.layout.row_head).text(R.id.r_title, "앱에서 이어 봐요")) else emptyList()
        val icon = p.str("icon"); val title = p.optString("title").ifBlank { "제목 없음" }
        return RV(c, R.layout.w_list).header(if (icon != null) "$icon  $title" else title, open = pid).rows(rows, "아직 적은 내용이 없어요")
    }

    // ── 10. 진행 ──
    private fun progress(): RV {
        val pick = Widgets.pref(id, "goal") ?: Widgets.ALL; val withPlans = s.active.filter { it.plans.isNotEmpty() }
        if (pick == Widgets.ALL && h >= 130 && w >= 180) return RV(c, R.layout.w_list).header("진행", open = "gps").rows(withPlans.map { g ->
            key(g.id) to RV(c, R.layout.row_bar).text(R.id.r_title, g.title).text(R.id.r_sub, "${g.plans.size}개 중 ${g.plans.count { it.done }}개").bar(R.id.r_bar, g.plans.size, g.plans.count { it.done }).fill(R.id.row, ActionReceiver.fill("open", g.id))
        }, "아직 계획이 없어요")
        val g = (if (pick == Widgets.ALL) withPlans.firstOrNull() ?: s.active.firstOrNull() else s.goal(pick)) ?: return if (pick == Widgets.ALL) message("첫 목표를 적으면 여기에 보여요", Links.open(c, "new/goal")) else pickAgain("보여 줄 목표를 다시 골라 주세요")
        val wide = w >= 200 || h < 130 && w >= 170; val n = g.plans.size; val d = g.plans.count { it.done }
        val rv = RV(c, if (wide) R.layout.w_progress_wide else R.layout.w_progress_narrow).photo(R.id.p_photo, g, 52).bar(R.id.r_bar, maxOf(1, n), d).text(R.id.p_title, g.title.keepWords()).describe(R.id.p_title, g.title).open(android.R.id.background, g.id)
        rv.text(R.id.p_count, if (n == 0) "아직 계획이 없어요" else if (d == n && wide) "계획 ${n}개를 마쳤어요" else (if (w >= 220) "계획 " else "") + "${n}개 중 ${d}개")
        if (wide) rv.size(R.id.p_title, if (w < 220) 14f else 17f).size(R.id.p_count, if (w < 220) 13f else 14f).lines(R.id.p_title, if (h >= 92) 2 else 1).text(R.id.p_next, g.next.takeIf { h >= 120 || lineCount(g.title, 17f, w - 122, true) == 1 }?.firstOrNull()?.let { "다음: ${it.title}" }) else if (h < 130) rv.show(R.id.p_count, h >= 118).lines(R.id.p_title, 1)
        return rv
    }

    // ── 11. 고민 ──
    private fun worry(): RV {
        if (s.worries.isEmpty()) return message("적어 둔 고민이 없어요", Links.add(c, "worry"))
        val (x, g) = s.worries[(Widgets.pref(id, "i")?.toIntOrNull() ?: 0) % s.worries.size]; val turn = s.worries.size > 1; val small = h < 112
        val head = x.title.keepWords(); val room = h - (if (small) 24f else 64f + lineDp(13f) + 6); val tw = w - if (small) 76 else 32
        val size = listOf(22f, 19f, 17f, 15f).firstOrNull { (it < 20 || w >= 220) && lineCount(head, it, tw, true) * headDp(it) <= room } ?: 15f
        return RV(c, R.layout.w_worry).text(R.id.g_why, head).describe(R.id.g_why, x.title).size(R.id.g_why, size).lines(R.id.g_why, (room / headDp(size)).toInt().coerceIn(1, 6)).text(R.id.g_title, g.title.takeIf { !small }).text(R.id.g_memo, if (small) " " else "고민")
            .pad(R.id.g_open, if (small) 36 else 16, 12, if (small && turn) 52 else 16, if (small) 12 else 16).int(R.id.g_open, "setGravity", if (small) 16 else 80)
            .show(R.id.g_go, turn).tap(R.id.g_go, "turn").open(R.id.g_open, x.id)
    }
}
