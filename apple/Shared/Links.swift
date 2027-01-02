import Foundation

/// 앱을 여는 주소. 안드로이드 앱과 같은 모양을 쓴다: `gps://open/<항목>`, `gps://add/<유형>[/today]`
enum Route: Codable, Equatable, Sendable {
    case open(String)
    case add(type: String, today: Bool)

    static let types = ["plan", "worry", "system", "page", "goal"]
    static let typeNames = ["plan": "계획", "worry": "고민", "system": "시스템", "page": "페이지", "goal": "목표"]

    var url: URL {
        switch self {
        case .open(let hash): URL(string: "gps://open/" + (hash.addingPercentEncoding(withAllowedCharacters: .urlPathAllowed) ?? ""))!
        case .add(let type, let today): URL(string: "gps://add/\(type)" + (today ? "/today" : ""))!
        }
    }
    init?(_ u: URL) {
        guard u.scheme == "gps" else { return nil }
        let path = String(u.path().drop { $0 == "/" })
        switch u.host() {
        case "open":
            let h = path.removingPercentEncoding ?? ""
            guard h.range(of: #"^[\w\-/:]{0,80}$"#, options: .regularExpression) != nil else { return nil }
            self = .open(h)
        case "add":
            let p = path.split(separator: "/").map(String.init)
            self = .add(type: p.first.flatMap { Route.types.contains($0) ? $0 : nil } ?? "plan", today: p.dropFirst().first == "today")
        default: return nil
        }
    }
    /// 아직 서버에 없는 항목은 열 곳이 없으므로 첫 화면을 연다.
    static func item(_ x: Item) -> URL { Route.open(x.local ? "" : x.id).url }
}
