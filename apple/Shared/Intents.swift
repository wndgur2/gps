import AppIntents
import WidgetKit

// MARK: 위젯에 무엇을 보여 줄지 고르기

struct GoalEntity: AppEntity {
    static let all = "*"
    static let typeDisplayRepresentation: TypeDisplayRepresentation = "목표"
    static let defaultQuery = GoalQuery()
    var id: String
    var title: String
    var displayRepresentation: DisplayRepresentation { DisplayRepresentation(title: "\(title)") }
    static let every = GoalEntity(id: all, title: "모든 목표")
}
struct GoalQuery: EntityQuery {
    func entities(for ids: [String]) async throws -> [GoalEntity] {
        let goals = Store.shared.state()?.goals ?? []
        // 지워진 목표도 빈 값으로 바뀌지 않게 그대로 돌려준다. 위젯이 다시 골라 달라고 알린다.
        return ids.map { id in id == GoalEntity.all ? .every : GoalEntity(id: id, title: goals.first { $0.id == id }?.title ?? "없어진 목표") }
    }
    func suggestedEntities() async throws -> [GoalEntity] { [.every] + (Store.shared.state()?.goals ?? []).filter { $0.status != "done" }.map { GoalEntity(id: $0.id, title: $0.title) } }
    func defaultResult() async -> GoalEntity? { .every }
}
struct PageEntity: AppEntity {
    static let typeDisplayRepresentation: TypeDisplayRepresentation = "페이지"
    static let defaultQuery = PageQuery()
    var id: String
    var title: String
    var displayRepresentation: DisplayRepresentation { DisplayRepresentation(title: "\(title)") }
    init(id: String, title: String) { self.id = id; self.title = title }
    init(_ x: Item) { self.init(id: x.id, title: [x.icon, x.title].compactMap { $0 }.joined(separator: " ")) }
}
struct PageQuery: EntityStringQuery {
    private var pages: [Item] { Store.shared.state()?.pages ?? [] }
    func entities(for ids: [String]) async throws -> [PageEntity] { ids.map { id in pages.first { $0.id == id }.map(PageEntity.init) ?? PageEntity(id: id, title: "없어진 페이지") } }
    func entities(matching s: String) async throws -> [PageEntity] { pages.filter { $0.title.localizedCaseInsensitiveContains(s) }.map(PageEntity.init) }
    func suggestedEntities() async throws -> [PageEntity] { pages.map(PageEntity.init) }
}
struct PickGoal: WidgetConfigurationIntent {
    static let title: LocalizedStringResource = "목표 고르기"
    @Parameter(title: "목표") var goal: GoalEntity?
}
struct PickPage: WidgetConfigurationIntent {
    static let title: LocalizedStringResource = "페이지 고르기"
    @Parameter(title: "페이지") var page: PageEntity?
}

// MARK: 위젯 안의 단추

struct SetStatus: AppIntent {
    static let title: LocalizedStringResource = "계획 완료"
    static let isDiscoverable = false
    @Parameter(title: "항목") var id: String
    @Parameter(title: "상태") var status: String
    init() {}
    init(_ x: Item) { id = x.id; status = x.done ? "todo" : "done" }
    init(undo: String) { id = undo; status = "todo" }
    func perform() async throws -> some IntentResult {
        if status == "done" { Store.shared.save("undo.json", Store.Undo(id: id, at: Date())) } else { Store.shared.remove("undo.json") }
        await Sync.shared.push(.status(id, status))
        Widgets.reload()
        return .result()
    }
}
struct CheckLine: AppIntent {
    static let title: LocalizedStringResource = "할 일 체크"
    static let isDiscoverable = false
    @Parameter(title: "페이지") var page: String
    @Parameter(title: "블록") var block: String
    @Parameter(title: "완료") var on: Bool
    init() {}
    init(page: String, block: String, on: Bool) { self.page = page; self.block = block; self.on = on }
    func perform() async throws -> some IntentResult {
        await Sync.shared.push(.check(page, block, on))
        Widgets.reload()
        return .result()
    }
}
/// 다음 목표나 다음 고민으로 넘기기
struct Turn: AppIntent {
    static let title: LocalizedStringResource = "다음으로 넘기기"
    static let isDiscoverable = false
    @Parameter(title: "위젯") var what: String
    init() {}
    init(_ what: String) { self.what = what }
    func perform() async throws -> some IntentResult { Store.shared.turn(what); await Sync.shared.touch(); return .result() }
}
struct ShowMonth: AppIntent {
    static let title: LocalizedStringResource = "달 넘기기"
    static let isDiscoverable = false
    @Parameter(title: "달") var month: String
    init() {}
    init(_ month: String) { self.month = month }
    func perform() async throws -> some IntentResult {
        let m = month == Day.month(Date()) ? nil : month
        Store.shared.setLook { $0.month = m; $0.day = nil }
        if let m { await Sync.shared.month(m) }
        await Sync.shared.touch()
        return .result()
    }
}
struct ShowDay: AppIntent {
    static let title: LocalizedStringResource = "날짜 보기"
    static let isDiscoverable = false
    @Parameter(title: "날짜") var day: String
    @Parameter(title: "주간") var week: Bool
    init() {}
    init(_ day: String, week: Bool) { self.day = day; self.week = week }
    func perform() async throws -> some IntentResult {
        Store.shared.setLook { if week { $0.weekDay = day } else { $0.day = day } }
        await Sync.shared.touch()
        return .result()
    }
}

// MARK: 앱을 열어 바로 적기

enum AddKind: String, AppEnum {
    case plan, worry, page, system, goal
    static let typeDisplayRepresentation: TypeDisplayRepresentation = "유형"
    static let caseDisplayRepresentations: [AddKind: DisplayRepresentation] = [.plan: "계획", .worry: "고민", .page: "페이지", .system: "시스템", .goal: "목표"]
}
struct OpenAdd: AppIntent {
    static let title: LocalizedStringResource = "인시핏에 적기"
    static let description = IntentDescription("빠른 추가 창을 엽니다.")
    static let openAppWhenRun = true
    static let routed = Notification.Name("gps.route")
    @Parameter(title: "유형", default: .plan) var kind: AddKind
    init() {}
    init(_ kind: AddKind) { self.kind = kind }
    func perform() async throws -> some IntentResult {
        Store.shared.save("route.json", Route.add(type: kind.rawValue, today: false))
        await MainActor.run { NotificationCenter.default.post(name: OpenAdd.routed, object: nil) }
        return .result()
    }
}
