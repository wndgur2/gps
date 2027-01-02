import SwiftUI
import WidgetKit

/// 위젯 한 장을 그리는 데 필요한 것 전부. 그리는 동안에는 네트워크를 쓰지 않는다.
struct Entry: TimelineEntry {
    enum Phase: Sendable { case noServer, signedOut, loading, ready }
    var date: Date
    var phase = Phase.ready
    var state = GPSState()
    var goal: String?
    var page: PageFeed?
    var pageID: String?
    var checks: [String: Bool] = [:]
    var look = Store.Look(on: "")
    var turnGlance = 0, turnWorry = 0
    var undo: String?
    var covers = Covers(store: .shared)

    var day: String { Day.key(date) }
    /// 고르지 않았거나 ‘모든 목표’면 nil
    var pick: String? { goal == GoalEntity.all ? nil : goal }

    static func now(_ date: Date, goal: String? = nil, pageID: String? = nil, store: Store = .shared) -> Entry {
        var e = Entry(date: date, goal: goal, pageID: pageID, covers: Covers(store: store))
        guard let s = store.session else { e.phase = .noServer; return e }
        guard s.cookie != nil else { e.phase = .signedOut; return e }
        guard let state = store.state() else { e.phase = .loading; return e }
        e.state = state; e.look = store.look(at: date); e.turnGlance = store.turns("glance"); e.turnWorry = store.turns("worry"); e.undo = store.undo(at: date)
        if let pageID { e.page = store.page(pageID); e.checks = store.pendingChecks(pageID) }
        return e
    }
    static func sample(_ date: Date = Date()) -> Entry {
        var e = Entry(date: date, state: GPSState(feed: Sample.feed(on: date), fetchedOn: Day.key(date)))
        e.page = Sample.page; e.pageID = Sample.page.id
        return e
    }
}

// MARK: 언제 다시 그릴지

enum Plan {
    /// 받은 지 오래됐으면 새로 받고, 지금부터 하루 동안 바뀔 순간마다 한 장씩 만든다.
    static func timeline(goal: String? = nil, pageID: String? = nil) async -> Timeline<Entry> {
        await Sync.shared.refreshIfOld(gap: 120)
        if let pageID { await Sync.shared.page(pageID, gap: 120) }
        let now = Date(), first = Entry.now(now, goal: goal, pageID: pageID)
        var times = (1...6).map { slot(now).addingTimeInterval(Double($0) * slotLength) } + [Day.add(1, to: Day.calendar.startOfDay(for: now))]
        if first.undo != nil { times.append(now.addingTimeInterval(120)) }
        let rest = Set(times).sorted().map { t in
            var e = first; e.date = t; e.undo = nil
            if Day.key(t) != first.day { e.look = Store.Look(on: Day.key(t)) } // 다음 날에는 오늘로 돌아온다
            return e
        }
        let unsent = Store.shared.ops().contains { $0.sent == nil }
        return Timeline(entries: [first] + rest, policy: .after(now.addingTimeInterval(unsent || first.phase == .loading ? 5 * 60 : 30 * 60)))
    }
    /// 목표는 네 시간마다 바뀐다.
    static let slotLength: TimeInterval = 4 * 3600
    static func slot(_ d: Date) -> Date {
        let s = Day.calendar.startOfDay(for: d)
        return s.addingTimeInterval((d.timeIntervalSince(s) / slotLength).rounded(.down) * slotLength)
    }
    static func slotNumber(_ d: Date) -> Int { Int(d.timeIntervalSince1970 + Double(TimeZone.current.secondsFromGMT(for: d))) / Int(slotLength) }
    static func snapshot(_ preview: Bool, goal: String? = nil, pageID: String? = nil) -> Entry {
        let e = Entry.now(Date(), goal: goal, pageID: pageID)
        return preview && (e.phase != .ready || e.state.goals.isEmpty || (pageID != nil && e.page == nil)) ? .sample() : e
    }
}

struct Plain: TimelineProvider {
    func placeholder(in _: Context) -> Entry { .sample() }
    func getSnapshot(in c: Context, completion: @escaping @Sendable (Entry) -> Void) { completion(Plan.snapshot(c.isPreview)) }
    func getTimeline(in _: Context, completion: @escaping @Sendable (Timeline<Entry>) -> Void) { Task { completion(await Plan.timeline()) } }
}
struct ByGoal: AppIntentTimelineProvider {
    func placeholder(in _: Context) -> Entry { .sample() }
    func snapshot(for p: PickGoal, in c: Context) async -> Entry { Plan.snapshot(c.isPreview, goal: p.goal?.id) }
    func timeline(for p: PickGoal, in _: Context) async -> Timeline<Entry> { await Plan.timeline(goal: p.goal?.id) }
}
struct ByPage: AppIntentTimelineProvider {
    func placeholder(in _: Context) -> Entry { .sample() }
    func snapshot(for p: PickPage, in c: Context) async -> Entry { c.isPreview && p.page == nil ? .sample() : Plan.snapshot(c.isPreview, pageID: p.page?.id) }
    func timeline(for p: PickPage, in _: Context) async -> Timeline<Entry> { await Plan.timeline(pageID: p.page?.id) }
}
