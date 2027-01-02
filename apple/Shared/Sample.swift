import Foundation

/// 위젯을 고르는 화면과 화면 검사에 쓰는 예시
enum Sample {
    static func feed(on now: Date) -> Feed {
        func d(_ n: Int) -> String { Day.key(Day.add(n, to: now)) }
        func plan(_ id: String, _ t: String, _ s: String, _ date: String? = nil) -> Feed.Entry { .init(id: id, type: "plan", title: t, status: s, date: date) }
        func other(_ type: String, _ id: String, _ t: String) -> Feed.Entry { .init(id: id, type: type, title: t, status: "doing") }
        let run = [plan("p1", "3km 달리기", "done", d(-9)), plan("p2", "5km를 멈추지 않고 달리기", "done", d(0)), plan("p3", "7km 달리기", "todo", d(3)), plan("p4", "봄 10km 대회 나가기", "todo", d(24))]
        let talk = [plan("p5", "회의 전에 첫 문장 적어 두기", "todo", d(0)), plan("p6", "먼저 질문 하나 하기", "todo", d(2))]
        let read = [plan("p7", "1장 읽고 한 줄 남기기", "done", d(-2)), plan("p8", "2장 읽고 한 줄 남기기", "todo", d(1))]
        let river = other("system", "s1", "퇴근하고 바로 강변으로"), shoes = other("system", "s2", "전날 밤 운동화를 문 앞에 꺼내두기")
        let knee = other("worry", "w1", "무릎이 다시 아프면 어떡하지"), late = other("worry", "w2", "퇴근이 늦은 날엔 못 할 것 같다")
        func with(_ e: Feed.Entry, _ g: String) -> Feed.Entry { var e = e; e.goals = [g]; return e }
        var days: [String: [Feed.Entry]] = [:]
        for p in run + talk + read { if let k = p.date { days[k, default: []].append(p) } }
        for n in -40...50 where n % 3 == 0 { days[d(n), default: []].append(river) }
        func ref(_ id: String, _ t: String, _ icon: String?, type: String = "page", cover: String? = nil) -> Feed.Entry { .init(id: id, type: type, title: t, icon: icon, cover: cover) }
        let pages = [ref("pg1", "대회 준비물", "🎒"), ref("pg2", "읽고 싶은 책", "📚"), ref("pg3", "주간 기록", nil), ref("pg4", "이사 체크리스트", "📦"), ref("pg5", "좋았던 문장", nil), ref("pg6", "여행 계획", "🌿")]
        return Feed(rev: 1, goals: [
            .init(id: "g1", title: "10km 쉬지 않고 달리기", cover: "/covers/run.jpg", accent: "#386f3b", status: "doing", date: d(24), why: ["기록은 상관없다. 힘들 때 멈추지 않는 사람이 되고 싶다.", "작년 가을, 3km에서 걸었던 날이 계속 마음에 남아 있다."], plans: run, systems: [river, shoes], worries: [knee, late]),
            .init(id: "g2", title: "영어 회의에서 먼저 말하기", cover: "/covers/talk.jpg", accent: "#2c5a78", status: "doing", why: ["말을 꺼낸 날이 더 많아지면 좋겠다."], plans: talk, systems: [], worries: []),
            .init(id: "g3", title: "2027 트렌드 책 읽기", icon: "📚", accent: "#8a5a2b", status: "doing", why: ["남의 요약 말고 내 생각으로 말하고 싶다."], plans: read, systems: [], worries: []),
        ], today: [with(run[1], "g1"), with(talk[0], "g2"), with(river, "g1")], days: days, favorites: [pages[0], ref("g1", "10km 쉬지 않고 달리기", nil, type: "goal", cover: "/covers/run.jpg")], recent: [ref("g3", "2027 트렌드 책 읽기", "📚", type: "goal")] + pages.dropFirst(), pages: pages)
    }
    static let page = PageFeed(id: "pg1", title: "대회 준비물", icon: "🎒", lines: [
        ("h2", "챙길 것", false, 0), ("check", "운동화", true, 0), ("check", "얇은 장갑", false, 0), ("check", "번호표 옷핀, 네 개 넉넉하게", false, 0), ("h2", "순서", false, 0),
        ("number", "한 시간 전에 도착하기", false, 0), ("number", "가볍게 몸 풀기", false, 0), ("bullet", "종아리", false, 1), ("number", "맨 뒤에서 출발하기", false, 0), ("quote", "처음 1km는 일부러 천천히.", false, 0),
    ].enumerated().map { i, l in .init(block: "b\(i)", kind: l.0, text: l.1, checked: l.2, indent: l.3) })
}
