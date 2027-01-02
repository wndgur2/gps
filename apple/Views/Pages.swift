import SwiftUI
import WidgetKit

// MARK: 빠른 추가

struct AddView: View {
    var entry: Entry
    @Environment(\.family) private var family
    static let icons: [AddKind: String] = [.plan: "checkmark.circle", .worry: "circle.dashed", .page: "doc.text", .goal: "target", .system: "arrow.trianglehead.2.clockwise"]
    var body: some View {
        #if os(iOS)
        if family == .accessoryCircular {
            ZStack { AccessoryWidgetBackground(); Image(systemName: "plus").font(.title2.weight(.semibold)) }.widgetURL(Route.add(type: "plan", today: false).url).accessibilityLabel("GPS에 적기").containerBackground(.clear, for: .widget)
        } else { card }
        #else
        card
        #endif
    }
    private var card: some View {
        Card(entry: entry, url: Route.add(type: "plan", today: false).url) {
            VStack(alignment: .leading, spacing: 10) {
                if family == .systemSmall {
                    HStack(spacing: 10) { key(.plan, "계획"); key(.worry, "고민") }
                    HStack(spacing: 10) { key(.page, "페이지"); key(.goal, "목표") }
                } else {
                    Button(intent: OpenAdd(.page)) { Text("무엇이든 적어 두세요").font(.subheadline).foregroundStyle(.ink3).frame(maxWidth: .infinity, alignment: .leading).padding(.horizontal, 14).frame(height: 42).background(.surface, in: RoundedRectangle(cornerRadius: 12)) }.buttonStyle(.plain)
                    HStack(spacing: 10) { key(.plan, "계획"); key(.worry, "고민"); key(.page, "페이지"); key(.goal, "목표") }
                }
            }
        }
    }
    private func key(_ k: AddKind, _ t: String) -> some View {
        Button(intent: OpenAdd(k)) {
            VStack(spacing: 5) { Image(systemName: AddView.icons[k]!).font(.system(size: 18, weight: .medium)).foregroundStyle(.moss).widgetAccentable(); Text(t).font(.caption.weight(.medium)).foregroundStyle(.ink) }
                .frame(maxWidth: .infinity, maxHeight: .infinity).background(.surface, in: RoundedRectangle(cornerRadius: 12))
        }.buttonStyle(.plain).accessibilityLabel("\(t) 적기")
    }
}

// MARK: 즐겨찾기와 최근

struct RecentView: View {
    var entry: Entry
    @Environment(\.family) private var family
    var body: some View {
        let fav = entry.state.favorites, recent = entry.state.recent.filter { r in !fav.contains { $0.id == r.id } }
        Card(entry: entry) {
            if fav.isEmpty && recent.isEmpty { Note("열어 본 페이지가 아직 없어요") }
            else if family == .systemLarge { VStack(alignment: .leading, spacing: 12) { part("즐겨찾기", Array(fav.prefix(5))).fixedSize(horizontal: false, vertical: true); part("최근", recent) } }
            else { HStack(alignment: .top, spacing: 16) { part("즐겨찾기", fav); part("최근", recent) } }
        }
    }
    @ViewBuilder private func part(_ name: String, _ l: [Item]) -> some View {
        if !l.isEmpty { VStack(alignment: .leading, spacing: 6) { Text(name).font(.caption.weight(.semibold)).foregroundStyle(.ink2); Fit(list: l, spacing: 4) { _, x in line(x) } } }
    }
    private func line(_ x: Item) -> some View {
        Go(to: Route.item(x)) {
            HStack(spacing: 8) {
                if let i = entry.covers.image(x.cover, 88) { Image(decorative: i, scale: 1).resizable().widgetAccentedRenderingMode(.desaturated).scaledToFill().frame(width: 20, height: 20).clipShape(Circle()) }
                else if let e = x.icon { Text(e).font(.system(size: 14)).frame(width: 20) } else { Mark(item: x) }
                Text(x.title).font(.subheadline).foregroundStyle(.ink).lineLimit(1)
                Spacer(minLength: 0)
            }.frame(height: 25)
        }
    }
}

// MARK: 페이지

struct PageView: View {
    var entry: Entry
    var body: some View {
        if let p = entry.page {
            let lines = p.lines ?? [], marks = PageView.numbers(lines)
            Card(entry: entry, url: Route.open(p.id).url) {
                VStack(alignment: .leading, spacing: 8) {
                    Head([p.icon, p.title ?? "제목 없음"].compactMap { $0 }.joined(separator: " "))
                    if lines.isEmpty { Note("아직 적은 내용이 없어요") } else { Fit(list: lines, most: 18, spacing: 4) { i, l in row(l, marks[i], p.id) } }
                }
            }
        } else if entry.pageID == nil { Card(entry: entry) { Note("위젯을 길게 눌러 보여 줄 페이지를 골라 주세요") } }
        else { Card(entry: entry, url: Route.open(entry.pageID ?? "").url) { Note("페이지를 불러오지 못했어요. 지운 페이지라면 위젯을 길게 눌러 다시 골라 주세요") } }
    }
    /// 번호 목록은 들여쓰기마다 따로 센다.
    static func numbers(_ lines: [PageFeed.Line]) -> [String?] {
        var count = [Int](repeating: 0, count: 8)
        return lines.map { l in
            let d = min(max(l.indent ?? 0, 0), 6)
            for k in (d + 1)..<8 { count[k] = 0 }
            if l.kind == "number" { count[d] += 1; return "\(count[d])." }
            count[d] = 0
            return l.kind == "bullet" ? "•" : nil
        }
    }
    private func row(_ l: PageFeed.Line, _ mark: String?, _ page: String) -> some View {
        let text = l.text ?? "", block = l.block ?? "", on = entry.checks[block] ?? l.checked ?? false
        return HStack(alignment: .firstTextBaseline, spacing: 7) {
            switch l.kind {
            case "check": Toggle(isOn: on, intent: CheckLine(page: page, block: block, on: !on)) { Text(text) }.toggleStyle(CheckStyle(size: 16)).widgetAccentable(); Text(text).font(.subheadline).foregroundStyle(on ? .ink3 : .ink).lineLimit(1)
            case "h1", "h2", "h3": Text(text).font(l.kind == "h1" ? .headline : .subheadline.weight(.bold)).foregroundStyle(.ink).lineLimit(1).padding(.top, 2)
            case "quote": Rectangle().fill(.line).frame(width: 3, height: 15); Text(text).font(.subheadline).foregroundStyle(.ink2).lineLimit(2)
            case "code": Text(text).font(.footnote.monospaced()).foregroundStyle(.ink2).lineLimit(2)
            default: if let mark { Text(mark).font(.subheadline).foregroundStyle(.ink3) }; Text(text).font(.subheadline).foregroundStyle(.ink).lineLimit(2)
            }
        }.padding(.leading, CGFloat(min(max(l.indent ?? 0, 0), 6)) * 16)
    }
}

#if os(iOS)
/// 잠금 화면의 네모난 칸
struct LockBox<Content: View>: View {
    var entry: Entry
    var url: URL?
    @ViewBuilder var content: () -> Content
    var body: some View {
        VStack(alignment: .leading, spacing: 1) { if entry.phase == .ready { content() } else { Text("GPS를 열어 주세요").font(.footnote) } }
            .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .leading).widgetURL(url).containerBackground(.clear, for: .widget)
    }
}
#endif
