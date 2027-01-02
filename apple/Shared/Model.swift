import Foundation

// MARK: 서버가 주는 모양 (GET /api/widget, /api/widget/page/:id)

/// 빠진 칸이 있어도 그릴 수 있게 거의 모두 비워 둘 수 있다.
struct Feed: Codable, Sendable {
    struct Entry: Codable, Sendable {
        var id: String
        var type, title, status, date, icon, cover: String?
        var goals: [String]?
        var days: [Int]?
    }
    struct GoalEntry: Codable, Sendable {
        var id: String
        var title, icon, cover, accent, status, date: String?
        var why: [String]?
        var plans, systems, worries: [Entry]?
    }
    /// 계정의 테마 색. 저마다 [밝은 화면, 어두운 화면]의 `#rrggbb`
    struct Theme: Codable, Sendable, Equatable {
        var accent, on: [String]
    }
    var rev: Int?
    /// 고른 색이 있을 때만 온다
    var theme: Theme?
    /// 계정 번호. 계정이 없던 서버는 주지 않는다.
    var user: User?
    var goals: [GoalEntry]
    var today: [Entry]?
    var days: [String: [Entry]]?
    var favorites, recent, pages: [Entry]?
}

/// 숫자로 오든 글자로 오든 그대로 되돌려 보낼 값
struct User: Codable, Sendable, Equatable {
    var id: String
    init(from d: Decoder) throws { let c = try d.singleValueContainer(); if let n = try? c.decode(Int.self) { id = String(n) } else { id = try c.decode(String.self) } }
    func encode(to e: Encoder) throws { var c = e.singleValueContainer(); try c.encode(id) }
}

struct PageFeed: Codable, Sendable {
    struct Line: Codable, Sendable {
        var block: String?
        var kind, text: String?
        var checked: Bool?
        var indent: Int?
    }
    var id: String
    var title, icon, cover: String?
    var lines: [Line]?
}

// MARK: 아직 서버에 닿지 않은 변경 (POST /api/quick)

struct Op: Codable, Sendable, Equatable {
    enum Kind: String, Codable, Sendable { case status, check, create }
    var op: Kind
    var id: String?
    var status: String?
    var block: String?
    var checked: Bool?
    var type, title, body, link, date: String?
    /// 응답을 못 받고 다시 보내도 두 번 만들어지지 않게 하는 값
    var newId: String?

    /// 같은 곳을 여러 번 누르면 마지막 것만 보낸다.
    func replaces(_ old: Op) -> Bool { op != .create && op == old.op && id == old.id && block == old.block }

    static func status(_ id: String, _ status: String) -> Op { Op(op: .status, id: id, status: status) }
    static func check(_ page: String, _ block: String, _ on: Bool) -> Op { Op(op: .check, id: page, block: block, checked: on) }
    static func create(type: String, title: String, body: String? = nil, link: String? = nil, date: String? = nil) -> Op {
        Op(op: .create, type: type, title: title, body: body, link: link, date: date, newId: UUID().uuidString.lowercased())
    }
}

// MARK: 화면에 쓸 상태 = 받은 데이터 + 아직 반영되지 않은 변경

struct Item: Identifiable, Sendable, Hashable {
    var id: String
    var type: String
    var title: String
    var status: String
    var date: String?
    var goals: [String] = []
    var icon: String?
    var cover: String?
    /// 아직 서버에 없는, 방금 기기에서 만든 항목
    var local = false
    var done: Bool { status == "done" }
}

struct Goal: Identifiable, Sendable {
    var id, title: String
    var icon, cover: String?
    var accent, status: String
    var why: [String]
    var plans, systems, worries: [Item]
    var next: [Item] { plans.filter { !$0.done && $0.status != "paused" } }
    var doneCount: Int { plans.filter(\.done).count }
}

struct Worry: Sendable { var item: Item; var goal: Goal }

struct GPSState: Sendable {
    var goals: [Goal] = []
    var days: [String: [Item]] = [:]
    var favorites: [Item] = [], recent: [Item] = [], pages: [Item] = []
    var theme: Feed.Theme?
    private var fetchedToday: [Item] = []
    private var fetchedOn = ""

    func goal(_ id: String?) -> Goal? { goals.first { $0.id == id } }

    /// 돌아가며 보여 줄 목표. 진행 중인 것을 먼저 고르고, 없으면 끝나지 않은 것, 그것도 없으면 전부.
    var active: [Goal] {
        let doing = goals.filter { $0.status == "doing" }
        if !doing.isEmpty { return doing }
        let open = goals.filter { $0.status != "done" && $0.status != "paused" }
        return open.isEmpty ? goals : open
    }
    var worries: [Worry] {
        var seen = Set<String>()
        return goals.flatMap { g in g.worries.map { Worry(item: $0, goal: g) } }.filter { seen.insert($0.item.id).inserted }
    }
    func goalNames(_ x: Item) -> String? {
        let names = x.goals.compactMap { goal($0)?.title }
        return names.isEmpty ? nil : names.joined(separator: ", ")
    }

    /// 날이 바뀌었는데 아직 새로 받지 못했으면 날짜별 목록으로 그날을 채운다.
    func today(_ day: String) -> [Item] {
        if day == fetchedOn { return fetchedToday }
        var links: [String: [String]] = [:]
        for g in goals { for x in g.plans + g.systems + g.worries { links[x.id, default: []].append(g.id) } }
        return (days[day] ?? []).map { var x = $0; x.goals = links[x.id] ?? x.goals; return x }
    }

    init() {}
    init(feed: Feed, fetchedOn: String, months: [[String: [Feed.Entry]]] = [], ops: [Op] = []) {
        self.fetchedOn = fetchedOn; theme = feed.theme
        var status: [String: String] = [:]
        for o in ops where o.op == .status { if let id = o.id { status[id] = o.status } }
        func name(_ t: String?) -> String { let s = (t ?? "").trimmingCharacters(in: .whitespacesAndNewlines); return s.isEmpty ? "제목 없음" : s }
        func item(_ e: Feed.Entry, _ type: String? = nil) -> Item {
            Item(id: e.id, type: type ?? e.type ?? "page", title: name(e.title), status: status[e.id] ?? e.status ?? "", date: e.date, goals: e.goals ?? [], icon: e.icon.flatMap { $0.isEmpty ? nil : $0 }, cover: e.cover)
        }
        // 기기에서 막 만든 것도 바로 보인다
        let made = ops.filter { $0.op == .create }.map {
            Item(id: $0.newId ?? "", type: $0.type ?? "page", title: name($0.title), status: "todo", date: $0.date, goals: [$0.link].compactMap { $0 }, local: true)
        }
        // 이미 받은 데이터에 들어 있으면 겹쳐 그리지 않는다
        func merged(_ list: [Item], _ more: [Item]) -> [Item] { list + more.filter { m in !list.contains { $0.id == m.id } } }
        func part(_ e: [Feed.Entry]?, _ type: String, _ goal: String) -> [Item] {
            merged((e ?? []).map { item($0, type) }, made.filter { $0.type == type && $0.goals.contains(goal) })
        }
        goals = feed.goals.map { g in
            Goal(id: g.id, title: name(g.title), icon: g.icon, cover: g.cover, accent: g.accent ?? "#386f3b", status: status[g.id] ?? g.status ?? "",
                 why: (g.why ?? []).filter { !$0.trimmingCharacters(in: .whitespaces).isEmpty },
                 plans: part(g.plans, "plan", g.id), systems: part(g.systems, "system", g.id), worries: part(g.worries, "worry", g.id))
        }
        for source in months + [feed.days ?? [:]] { for (k, v) in source { days[k] = v.map { item($0) } } }
        for m in made { if let d = m.date { days[d] = merged(days[d] ?? [], [m]) } }
        fetchedToday = merged((feed.today ?? []).map { item($0) }, made.filter { $0.date == fetchedOn })
        favorites = (feed.favorites ?? []).map { item($0) }
        recent = (feed.recent ?? []).map { item($0) }
        pages = (feed.pages ?? []).map { item($0) }
    }
}

// MARK: 날짜. 서버와 같은 `2027-01-31` 모양의 그레고리력 글자로 다룬다.

enum Day {
    static let calendar: Calendar = { var c = Calendar(identifier: .gregorian); c.locale = Locale(identifier: "ko_KR"); c.firstWeekday = 1; return c }()
    static let names = ["일", "월", "화", "수", "목", "금", "토"]

    static func key(_ d: Date) -> String { let c = calendar.dateComponents([.year, .month, .day], from: d); return String(format: "%04d-%02d-%02d", c.year!, c.month!, c.day!) }
    static func month(_ d: Date) -> String { String(key(d).prefix(7)) }
    static func date(_ key: String) -> Date? {
        let p = key.split(separator: "-").compactMap { Int($0) }
        guard p.count >= 2 else { return nil }
        return calendar.date(from: DateComponents(year: p[0], month: p[1], day: p.count > 2 ? p[2] : 1))
    }
    static func add(_ n: Int, to d: Date, _ unit: Calendar.Component = .day) -> Date { calendar.date(byAdding: unit, value: n, to: d)! }
    /// 0이 일요일
    static func weekday(_ d: Date) -> Int { calendar.component(.weekday, from: d) - 1 }
    static func number(_ d: Date) -> Int { calendar.component(.day, from: d) }
    static func short(_ d: Date) -> String { "\(calendar.component(.month, from: d))월 \(number(d))일" }
    static func long(_ d: Date) -> String { "\(short(d)) \(names[weekday(d)])요일" }
    static func short(key: String?) -> String? { key.flatMap(date).map { short($0) } }

    static func week(of d: Date) -> [Date] { let s = add(-weekday(d), to: calendar.startOfDay(for: d)); return (0..<7).map { add($0, to: s) } }
    /// 그 달을 덮는 주들
    static func weeks(month key: String) -> [[Date]] {
        guard let first = date(key), let n = calendar.range(of: .day, in: .month, for: first)?.count else { return [] }
        let lead = weekday(first), start = add(-lead, to: first)
        return (0..<((lead + n + 6) / 7)).map { w in (0..<7).map { add(w * 7 + $0, to: start) } }
    }
}
