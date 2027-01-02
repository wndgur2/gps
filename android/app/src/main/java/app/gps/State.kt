package app.gps

import android.graphics.Color
import org.json.JSONObject
import java.time.LocalDate

class Item(
    val id: String, val type: String, val title: String, val status: String,
    val date: String? = null, val goals: List<String> = emptyList(), val days: List<Int> = emptyList(),
    val icon: String? = null, val cover: String? = null,
) {
    val done get() = status == "done"
    /** 아직 서버에 없는, 방금 기기에서 만든 항목 */
    val local get() = id.startsWith("local:")
}

class Goal(
    val id: String, val title: String, val icon: String?, val cover: String?, val accent: String, val status: String, val date: String?,
    val why: List<String>, val plans: List<Item>, val systems: List<Item>, val worries: List<Item>,
) {
    val next get() = plans.filter { !it.done && it.status != "paused" }
}

class Reminder(val id: String, val title: String, val at: String)

/** 계정의 테마 색. [밝은 화면, 어두운 화면] */
class Tint(val accent: IntArray, val on: IntArray) {
    companion object {
        fun of(j: JSONObject?): Tint? = try { j?.let { Tint(pair(it, "accent"), pair(it, "on")) } } catch (_: Exception) { null }
        private fun pair(j: JSONObject, k: String) = j.getJSONArray(k).let { intArrayOf(Color.parseColor(it.getString(0)), Color.parseColor(it.getString(1))) }
    }
}

class State(
    val today: String, val goals: List<Goal>, val todayItems: List<Item>, val days: Map<String, List<Item>>,
    val favorites: List<Item>, val recent: List<Item>, val pages: List<Item>, val reminders: List<Reminder>, val tint: Tint? = null,
) {
    fun goal(id: String?) = goals.firstOrNull { it.id == id }
    /** 돌아가며 보여 줄 목표. 진행 중인 것을 먼저 고르고, 없으면 끝나지 않은 것, 그것도 없으면 전부. */
    val active by lazy { goals.filter { it.status == "doing" }.ifEmpty { goals.filter { it.status != "done" && it.status != "paused" } }.ifEmpty { goals } }
    val worries by lazy { goals.flatMap { g -> g.worries.map { it to g } }.distinctBy { it.first.id } }

    companion object {
        fun build(b: JSONObject, ops: List<JSONObject>, months: List<JSONObject>, today: String, dataDate: String?): State {
            val status = HashMap<String, String>()
            ops.forEach { if (it.optString("op") == "status") status[it.optString("id")] = it.optString("status") }
            fun title(j: JSONObject) = j.optString("title").trim().ifEmpty { "제목 없음" }
            fun item(j: JSONObject, type: String? = null) = Item(
                j.optString("id"), type ?: j.str("type") ?: "page", title(j), status[j.optString("id")] ?: j.optString("status"), j.str("date"),
                j.optJSONArray("goals")?.strings().orEmpty(), j.optJSONArray("days")?.let { a -> (0 until a.length()).map { a.optInt(it) } }.orEmpty(), j.str("icon"), j.str("cover"),
            )
            fun items(j: JSONObject, k: String, type: String? = null) = j.optJSONArray(k)?.objects().orEmpty().map { item(it, type) }

            // 기기에서 막 만든 것도 바로 보인다
            val made = ops.filter { it.optString("op") == "create" && !it.has("_file") }.map { Item("local:" + it.optString("_key"), it.optString("type"), title(it), "todo", it.str("date"), listOfNotNull(it.str("link"))) }
            fun added(type: String, goal: String) = made.filter { it.type == type && goal in it.goals }

            val goals = b.optJSONArray("goals")?.objects().orEmpty().map { g ->
                val id = g.optString("id")
                Goal(id, title(g), g.str("icon"), g.str("cover"), g.str("accent") ?: "#386f3b", status[id] ?: g.optString("status"), g.str("date"),
                    g.optJSONArray("why")?.strings().orEmpty().filter { it.isNotBlank() },
                    items(g, "plans", "plan") + added("plan", id), items(g, "systems", "system") + added("system", id), items(g, "worries", "worry") + added("worry", id))
            }
            val days = HashMap<String, List<Item>>()
            (months.map { it.optJSONObject("days") } + b.optJSONObject("days")).filterNotNull().forEach { d -> d.keys().forEach { k -> days[k] = d.optJSONArray(k)?.objects().orEmpty().map { item(it) } } }
            made.filter { it.date != null }.forEach { days[it.date!!] = days[it.date].orEmpty() + it }

            // 날이 바뀌었는데 아직 새로 받지 못했으면 날짜별 목록으로 오늘을 채운다
            val todays = if (dataDate == today) items(b, "today") + made.filter { it.date == today } else {
                val links = HashMap<String, MutableList<String>>()
                goals.forEach { g -> (g.plans + g.systems + g.worries).forEach { links.getOrPut(it.id) { mutableListOf() } += g.id } }
                days[today].orEmpty().map { Item(it.id, it.type, it.title, it.status, it.date, links[it.id].orEmpty().ifEmpty { it.goals }) }
            }
            val reminders = b.optJSONArray("reminders")?.objects().orEmpty().map { Reminder(it.optString("id"), title(it), it.optString("at")) }
            return State(today, goals, todays, days, items(b, "favorites"), items(b, "recent"), items(b, "pages"), reminders, Tint.of(b.optJSONObject("theme")))
        }
        fun day(s: String): LocalDate = LocalDate.parse(s)
    }
}
