import AppIntents
import SwiftUI
import WidgetKit

private struct FamilyKey: EnvironmentKey { static let defaultValue: WidgetFamily? = nil }
private struct ShotKey: EnvironmentKey { static let defaultValue = false }
extension EnvironmentValues {
    /// 위젯 크기. 화면 검사에서는 직접 정한다.
    var family: WidgetFamily { get { self[FamilyKey.self] ?? widgetFamily } set { self[FamilyKey.self] = newValue } }
    /// 화면 검사에서는 시스템이 깔아 주는 배경과 여백을 직접 그린다.
    var shot: Bool { get { self[ShotKey.self] } set { self[ShotKey.self] = newValue } }
}

/// 모든 위젯이 쓰는 바탕. 아직 보여 줄 것이 없으면 할 일을 알려 준다.
struct Card<Content: View, Back: View>: View {
    var entry: Entry
    var url: URL? = Route.open("").url
    @ViewBuilder var content: () -> Content
    @ViewBuilder var back: () -> Back
    @Environment(\.shot) private var shot

    var body: some View {
        let inside = Group {
            switch entry.phase {
            case .ready: content()
            case .noServer: Note("GPS를 열어 서버 주소를 알려 주세요")
            case .signedOut: Note("GPS를 열어 로그인해 주세요")
            case .loading: Note("GPS에서 불러오고 있어요")
            }
        }
        .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .topLeading)
        .widgetURL(entry.phase == .ready ? url : Route.open("").url)
        if shot { inside.padding(16).background { back() } } else { inside.containerBackground(for: .widget) { back() } }
    }
}
extension Card where Back == Paper {
    init(entry: Entry, url: URL? = Route.open("").url, @ViewBuilder content: @escaping () -> Content) { self.init(entry: entry, url: url, content: content) { Paper() } }
}
struct Paper: View { var body: some View { Rectangle().fill(.paper) } }

/// 누르면 앱의 그곳을 연다. 그림으로 저장할 때는 Link가 그려지지 않아 내용만 그린다.
struct Go<Content: View>: View {
    var to: URL
    @ViewBuilder var content: () -> Content
    @Environment(\.shot) private var shot
    var body: some View { if shot { content() } else { Link(destination: to, label: content) } }
}

struct Note: View {
    var text: String
    init(_ t: String) { text = t }
    var body: some View { Text(text).font(.subheadline).foregroundStyle(.ink2).multilineTextAlignment(.center).frame(maxWidth: .infinity, maxHeight: .infinity) }
}

struct Head<Trail: View>: View {
    var title: String
    var sub: String?
    @ViewBuilder var trail: () -> Trail
    var body: some View {
        HStack(alignment: .firstTextBaseline, spacing: 6) {
            Text(title).font(.headline).foregroundStyle(.ink).lineLimit(1).layoutPriority(1).widgetAccentable()
            if let sub { Text(sub).font(.footnote).foregroundStyle(.ink3).lineLimit(1) }
            Spacer(minLength: 0)
            trail()
        }
    }
}
extension Head where Trail == EmptyView { init(_ title: String, sub: String? = nil) { self.init(title: title, sub: sub) { EmptyView() } } }

/// 유형마다 다른 표시. 색을 못 쓰는 화면에서도 모양으로 구별된다.
struct Mark: View {
    var item: Item
    var size: CGFloat = 18
    var body: some View {
        Group {
            switch item.type {
            case "plan": CheckBox(on: item.done, size: size)
            case "system": Image(systemName: "circle").font(.system(size: size * 0.6, weight: .bold)).foregroundStyle(.info)
            case "worry": Image(systemName: "circle.dashed").font(.system(size: size * 0.72, weight: .semibold)).foregroundStyle(.ink3)
            case "goal": Image(systemName: "target").font(.system(size: size * 0.85, weight: .medium)).foregroundStyle(.moss)
            default: Image(systemName: "doc.text").font(.system(size: size * 0.8)).foregroundStyle(.ink3)
            }
        }.frame(width: size + 2, height: size + 2).widgetAccentable()
    }
}
struct CheckBox: View {
    var on: Bool
    var size: CGFloat = 18
    var body: some View {
        Image(systemName: on ? "checkmark.circle.fill" : "circle").font(.system(size: size)).foregroundStyle(on ? AnyShapeStyle(.moss) : AnyShapeStyle(.ink3)).frame(width: size + 2, height: size + 2)
    }
}
/// 누르는 순간 시스템이 바로 켜진 모습을 보여 준다.
struct CheckStyle: ToggleStyle {
    var size: CGFloat = 18
    func makeBody(configuration c: Configuration) -> some View {
        Button { c.isOn.toggle() } label: { Label { c.label } icon: { CheckBox(on: c.isOn, size: size) }.labelStyle(.iconOnly).contentShape(Rectangle()) }.buttonStyle(.plain)
    }
}

/// 목록의 한 줄. 계획이면 왼쪽을 눌러 체크하고, 나머지를 누르면 연다.
struct Row: View {
    var item: Item
    var sub: String?
    var lines = 1
    var body: some View {
        HStack(alignment: .center, spacing: 8) {
            if item.type == "plan" && !item.local {
                Toggle(isOn: item.done, intent: SetStatus(item)) { Text(item.title) }.toggleStyle(CheckStyle()).widgetAccentable()
            } else { Mark(item: item) }
            Go(to: Route.item(item)) {
                VStack(alignment: .leading, spacing: 1) {
                    Text(item.title).font(.subheadline).foregroundStyle(item.done ? .ink3 : .ink).lineLimit(lines)
                    if let sub { Text(sub).font(.caption).foregroundStyle(.ink3).lineLimit(1) }
                }.frame(maxWidth: .infinity, alignment: .leading)
            }
        }.frame(minHeight: 24)
    }
}

/// 들어가는 만큼만 보여 주고 남은 개수를 적는다. 위젯은 밀어서 볼 수 없다.
struct Fit<Value, Line: View>: View {
    var list: [Value]
    var most = 14
    var spacing: CGFloat = 4
    @ViewBuilder var line: (Int, Value) -> Line
    var body: some View {
        ViewThatFits(in: .vertical) {
            ForEach(Array(stride(from: min(list.count, most), through: 1, by: -1)), id: \.self) { n in
                VStack(alignment: .leading, spacing: spacing) {
                    ForEach(0..<n, id: \.self) { line($0, list[$0]) }
                    if n < list.count { Text("외 \(list.count - n)개").font(.caption2).foregroundStyle(.ink3).padding(.leading, 28) }
                }
            }
            line(0, list[0])
        }.frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .topLeading)
    }
}
struct Rows: View {
    var list: [Item]
    var empty: String
    var sub: (Item) -> String? = { _ in nil }
    var body: some View { if list.isEmpty { Note(empty) } else { Fit(list: list) { _, x in Row(item: x, sub: sub(x)) } } }
}

struct Photo: View {
    var goal: Goal
    var covers: Covers
    var size: CGFloat
    var body: some View {
        if let i = covers.image(goal.cover, Int(size * 4)) {
            Image(decorative: i, scale: 1).resizable().widgetAccentedRenderingMode(.desaturated).scaledToFill().frame(width: size, height: size).clipShape(Circle())
        } else {
            ZStack {
                Circle().fill(.surface)
                if let e = goal.icon { Text(e).font(.system(size: size * 0.5)) } else { Image(systemName: "target").font(.system(size: size * 0.5)).foregroundStyle(.moss) }
            }.frame(width: size, height: size)
        }
    }
}
struct Bar: View {
    var value: Int, total: Int
    var body: some View {
        GeometryReader { g in
            ZStack(alignment: .leading) {
                Capsule().fill(.surface)
                if value > 0 { Capsule().fill(.moss).frame(width: max(6, g.size.width * CGFloat(value) / CGFloat(max(1, total)))).widgetAccentable() }
            }
        }.frame(height: 6)
    }
}
/// 둥근 단추. 위젯 안에서 넘길 때 쓴다.
struct Round<I: AppIntent>: View {
    var icon: String, label: String, intent: I
    var onPhoto = false
    var body: some View {
        Button(intent: intent) {
            Image(systemName: icon).font(.system(size: 12, weight: .bold)).foregroundStyle(onPhoto ? AnyShapeStyle(.white) : AnyShapeStyle(.ink2))
                .frame(width: 28, height: 28).background(onPhoto ? AnyShapeStyle(.black.opacity(0.35)) : AnyShapeStyle(.surface), in: Circle())
        }.buttonStyle(.plain).accessibilityLabel(label)
    }
}
