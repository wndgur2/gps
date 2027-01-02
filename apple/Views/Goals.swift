import SwiftUI
import WidgetKit

private let noGoal = "첫 목표를 적으면 여기에 보여요", lostGoal = "위젯을 길게 눌러 보여 줄 목표를 다시 골라 주세요"

// MARK: 목표 한눈에

struct GlanceView: View {
    var entry: Entry
    @Environment(\.family) private var family
    @Environment(\.colorScheme) private var scheme
    @Environment(\.showsWidgetContainerBackground) private var hasBack
    @Environment(\.widgetRenderingMode) private var mode

    var body: some View {
        let all = entry.pick == nil ? entry.state.active : [entry.state.goal(entry.pick)].compactMap { $0 }
        if let g = all.isEmpty ? nil : all[(Plan.slotNumber(entry.date) + entry.turnGlance) % all.count] {
            #if os(iOS)
            if family == .accessoryRectangular { lock(g) } else { card(g, turn: all.count > 1) }
            #else
            card(g, turn: all.count > 1)
            #endif
        } else { Card(entry: entry, url: Route.open("new/goal").url) { Note(entry.pick == nil ? noGoal : lostGoal) } }
    }
    private func card(_ g: Goal, turn: Bool) -> some View {
        let cover = entry.covers.image(g.cover, 900), photo = cover != nil && hasBack && mode == .fullColor
        func ink(_ i: Ink) -> AnyShapeStyle { photo ? AnyShapeStyle(.white) : AnyShapeStyle(i) }
        let head = g.why.first ?? g.title, sizes: [CGFloat] = family == .systemSmall ? [19, 17, 15] : family == .systemMedium ? [25, 22, 19, 17] : [32, 28, 24, 20]
        return Card(entry: entry, url: Route.open(g.id).url) {
            VStack(alignment: .leading, spacing: 5) {
                Spacer(minLength: turn && family != .systemMedium ? 30 : 0)
                if !g.why.isEmpty { Text(g.title).font(.footnote.weight(.semibold)).foregroundStyle(ink(.ink2)).opacity(photo ? 0.95 : 1).lineLimit(1).padding(.trailing, turn && family == .systemMedium ? 36 : 0) }
                ViewThatFits(in: .vertical) {
                    ForEach(sizes, id: \.self) { Text(head).font(.system(size: $0, weight: .bold)) }
                    Text(head).font(.system(size: sizes.last!, weight: .bold)).lineLimit(family == .systemSmall ? 4 : 3)
                }.foregroundStyle(ink(.ink)).widgetAccentable().layoutPriority(1)
                if family != .systemSmall, family != .systemMedium {
                    if g.why.count > 1 { Text(g.why[1]).font(.subheadline).foregroundStyle(ink(.ink2)).opacity(0.92).lineLimit(3).padding(.top, 2) }
                    if let p = g.next.first {
                        HStack(spacing: 6) { Image(systemName: "smallcircle.filled.circle").font(.footnote); Text(p.title).font(.subheadline.weight(.medium)).lineLimit(1) }.foregroundStyle(ink(.ink)).padding(.top, 8)
                    }
                }
            }.frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .bottomLeading)
            .shadow(color: photo ? .black.opacity(0.35) : .clear, radius: 5, y: 1)
            .overlay(alignment: .topTrailing) { if turn { Round(icon: "chevron.right", label: "다음 목표", intent: Turn("glance"), onPhoto: photo) } }
        } back: {
            if let cover {
                Color.clear.overlay { Image(decorative: cover, scale: 1).resizable().scaledToFill() }.clipped()
                    .overlay { LinearGradient(stops: [.init(color: .black.opacity(0.18), location: 0), .init(color: .black.opacity(0.42), location: 0.45), .init(color: .black.opacity(0.72), location: 1)], startPoint: .top, endPoint: .bottom) }
            } else { Rectangle().fill(.paper).overlay((Color(css: g.accent) ?? Color(hex: 0x386f3b)).opacity(scheme == .dark ? 0.24 : 0.13)) }
        }
    }
    #if os(iOS)
    private func lock(_ g: Goal) -> some View {
        LockBox(entry: entry, url: Route.open(g.id).url) {
            Text(g.title).font(.caption2.weight(.semibold)).lineLimit(1).opacity(0.8)
            Text(g.why.first ?? g.next.first?.title ?? "").font(.footnote.weight(.semibold)).lineLimit(3).minimumScaleFactor(0.85).widgetAccentable()
        }
    }
    #endif
}

// MARK: 다음 단계

struct NextView: View {
    var entry: Entry
    @Environment(\.family) private var family
    var body: some View {
        let s = entry.state, one = s.goal(entry.pick), lost = entry.pick != nil && one == nil
        let list: [(Item, String?)] = one.map { g in g.next.map { ($0, Day.short(key: $0.date)) } } ?? s.active.compactMap { g in g.next.first.map { ($0, g.title) } }
        #if os(iOS)
        if family == .accessoryRectangular {
            LockBox(entry: entry, url: list.first.map { Route.item($0.0) }) {
                Text(one?.title ?? "다음 단계").font(.caption2.weight(.semibold)).lineLimit(1).opacity(0.8)
                if list.isEmpty { Text("남은 계획이 없어요").font(.footnote) }
                if let f = list.first { Text(f.0.title).font(.footnote.weight(.semibold)).lineLimit(list.count > 1 ? 1 : 2).widgetAccentable() }
                if list.count > 1 { Text(list[1].0.title).font(.footnote).lineLimit(1) }
            }
        } else if family == .accessoryInline { Text(list.first.map { "다음: \($0.0.title)" } ?? "남은 계획이 없어요").widgetURL(list.first.map { Route.item($0.0) }) }
        else { card(list, one, lost) }
        #else
        card(list, one, lost)
        #endif
    }
    private func card(_ list: [(Item, String?)], _ one: Goal?, _ lost: Bool) -> some View {
        Card(entry: entry, url: Route.open(one?.id ?? "").url) {
            if lost { Note(lostGoal) } else {
                VStack(alignment: .leading, spacing: 8) {
                    Head(title: one?.title ?? "다음 단계", sub: nil) {
                        if let u = entry.undo, entry.state.goals.contains(where: { $0.plans.contains { $0.id == u && $0.done } }) {
                            Button(intent: SetStatus(undo: u)) { Text("되돌리기").font(.footnote.weight(.semibold)).foregroundStyle(.moss) }.buttonStyle(.plain)
                        }
                    }
                    if list.isEmpty { Note(entry.state.active.allSatisfy { $0.plans.isEmpty } ? "아직 계획이 없어요" : "남은 계획이 없어요") }
                    else { Fit(list: list, spacing: 7) { _, x in Row(item: x.0, sub: x.1, lines: family == .systemSmall ? 2 : 1) } }
                }
            }
        }
    }
}

// MARK: GPS 구조

struct StructureView: View {
    var entry: Entry
    @Environment(\.family) private var family
    var body: some View {
        if let g = entry.pick == nil ? entry.state.active.first : entry.state.goal(entry.pick) {
            Card(entry: entry, url: Route.open(g.id).url) {
                VStack(alignment: .leading, spacing: 10) {
                    HStack(spacing: 10) {
                        Photo(goal: g, covers: entry.covers, size: 36)
                        VStack(alignment: .leading, spacing: 1) {
                            Text(g.title).font(.headline).foregroundStyle(.ink).lineLimit(1).widgetAccentable()
                            if family == .systemMedium, let w = g.why.first { Text(w).font(.caption).foregroundStyle(.ink2).lineLimit(1) }
                        }
                    }
                    // 넓으면 이유를 먼저, 충분히 보여 준다
                    if family != .systemMedium, let w = g.why.first {
                        VStack(alignment: .leading, spacing: 4) {
                            Text(w).font(.callout.weight(.semibold)).foregroundStyle(.ink).lineLimit(3)
                            if g.why.count > 1 { Text(g.why[1]).font(.footnote).foregroundStyle(.ink2).lineLimit(2) }
                        }.fixedSize(horizontal: false, vertical: true).padding(.bottom, 4)
                    }
                    HStack(alignment: .top, spacing: 14) {
                        part("Plan", !g.plans.isEmpty) { Rail(plans: g.plans) }
                        VStack(alignment: .leading, spacing: 8) {
                            part("System", !g.systems.isEmpty) { marks(family == .systemMedium ? g.systems : Array(g.systems.prefix(4))) }.fixedSize(horizontal: false, vertical: family != .systemMedium)
                            part("고민", !g.worries.isEmpty) { marks(g.worries) }
                        }
                    }.frame(maxHeight: .infinity, alignment: .top)
                }
            }
        } else { Card(entry: entry, url: Route.open("new/goal").url) { Note(entry.pick == nil ? noGoal : lostGoal) } }
    }
    @ViewBuilder private func part(_ name: String, _ on: Bool, @ViewBuilder _ body: () -> some View) -> some View {
        if on { VStack(alignment: .leading, spacing: 4) { Text(name).font(.caption.weight(.semibold)).foregroundStyle(.ink2); body() }.frame(maxWidth: .infinity, alignment: .leading) }
    }
    private func marks(_ l: [Item]) -> some View {
        Fit(list: l, spacing: 4) { _, x in HStack(spacing: 5) { Mark(item: x, size: 15); Text(x.title).font(.footnote).foregroundStyle(.ink).lineLimit(1) } }
    }
}
/// 계획을 위에서 아래로 잇는 줄. 지금 할 계획의 바로 앞부터 보여 준다.
struct Rail: View {
    var plans: [Item]
    var body: some View {
        let at = plans.firstIndex { !$0.done && $0.status != "paused" } ?? plans.count
        ViewThatFits(in: .vertical) {
            ForEach(Array(stride(from: min(plans.count, 10), through: 1, by: -1)), id: \.self) { n in
                let from = min(max(0, at - 1), plans.count - n)
                VStack(alignment: .leading, spacing: 0) { ForEach(from..<(from + n), id: \.self) { step($0, at) } }
            }
        }.frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .topLeading)
    }
    private func step(_ i: Int, _ at: Int) -> some View {
        let p = plans[i]
        return HStack(spacing: 7) {
            VStack(spacing: 0) {
                Rectangle().fill(i == 0 ? AnyShapeStyle(.clear) : plans[i - 1].done ? AnyShapeStyle(.moss) : AnyShapeStyle(.line)).frame(width: 2)
                Image(systemName: p.done ? "checkmark.circle.fill" : i == at ? "smallcircle.filled.circle" : "circle").font(.system(size: 14, weight: .medium)).foregroundStyle(p.done || i == at ? AnyShapeStyle(.moss) : AnyShapeStyle(.ink3)).frame(height: 14).widgetAccentable()
                Rectangle().fill(i == plans.count - 1 ? AnyShapeStyle(.clear) : p.done ? AnyShapeStyle(.moss) : AnyShapeStyle(.line)).frame(width: 2)
            }.frame(width: 16)
            Text(p.title).font(.footnote.weight(i == at ? .bold : .regular)).foregroundStyle(i == at ? .ink : .ink2).lineLimit(1)
        }.frame(height: 27)
    }
}

// MARK: 진행

struct ProgressCard: View {
    var entry: Entry
    @Environment(\.family) private var family
    var body: some View {
        let some = entry.state.active.filter { !$0.plans.isEmpty }, g = entry.pick == nil ? some.first ?? entry.state.active.first : entry.state.goal(entry.pick)
        #if os(iOS)
        if family == .accessoryCircular {
            Gauge(value: Double(g?.doneCount ?? 0), in: 0...Double(max(1, g?.plans.count ?? 1))) { Image(systemName: "target") } currentValueLabel: { Text("\(g?.doneCount ?? 0)/\(g?.plans.count ?? 0)") }
                .gaugeStyle(.accessoryCircular).widgetAccentable().accessibilityLabel(g.map { "\($0.title), \($0.plans.count)개 중 \($0.doneCount)개" } ?? "진행").widgetURL(Route.open(g?.id ?? "").url).containerBackground(.clear, for: .widget)
        } else { card(g, some) }
        #else
        card(g, some)
        #endif
    }
    @ViewBuilder private func card(_ g: Goal?, _ some: [Goal]) -> some View {
        if entry.pick == nil, family != .systemSmall, !some.isEmpty {
            Card(entry: entry, url: Route.open("gps").url) {
                VStack(alignment: .leading, spacing: 10) {
                    Head("진행")
                    Fit(list: some, spacing: 11) { _, g in
                        Go(to: Route.open(g.id).url) {
                            VStack(alignment: .leading, spacing: 5) {
                                HStack(alignment: .firstTextBaseline) { Text(g.title).font(.subheadline).foregroundStyle(.ink).lineLimit(1); Spacer(minLength: 8); Text("\(g.plans.count)개 중 \(g.doneCount)개").font(.caption).foregroundStyle(.ink3).lineLimit(1).fixedSize() }
                                Bar(value: g.doneCount, total: g.plans.count)
                            }
                        }
                    }
                }
            }
        } else if let g {
            Card(entry: entry, url: Route.open(g.id).url) {
                let small = family == .systemSmall
                VStack(alignment: .leading, spacing: small ? 6 : 8) {
                    if family != .systemMedium { Photo(goal: g, covers: entry.covers, size: small ? 40 : 56) }
                    Spacer(minLength: 0)
                    if family == .systemMedium { Photo(goal: g, covers: entry.covers, size: 32) }
                    Text(g.title).font(small ? .subheadline.weight(.bold) : .title3.weight(.bold)).foregroundStyle(.ink).lineLimit(2).widgetAccentable()
                    if !small, let n = g.next.first { Text("다음: \(n.title)").font(.subheadline).foregroundStyle(.ink2).lineLimit(1) }
                    Text(g.plans.isEmpty ? "아직 계획이 없어요" : "\(g.plans.count)개 중 \(g.doneCount)개").font(.caption).foregroundStyle(.ink3)
                    Bar(value: g.doneCount, total: g.plans.count)
                }.frame(maxHeight: .infinity, alignment: .bottom)
            }
        } else { Card(entry: entry, url: Route.open("new/goal").url) { Note(entry.pick == nil ? noGoal : lostGoal) } }
    }
}

// MARK: 고민

struct WorryView: View {
    var entry: Entry
    @Environment(\.family) private var family
    var body: some View {
        let l = entry.state.worries
        if l.isEmpty { Card(entry: entry, url: Route.add(type: "worry", today: false).url) { Note("적어 둔 고민이 없어요") } } else {
            let w = l[entry.turnWorry % l.count], sizes: [CGFloat] = family == .systemSmall ? [18, 16, 15] : [23, 20, 17]
            Card(entry: entry, url: Route.item(w.item)) {
                VStack(alignment: .leading, spacing: 4) {
                    HStack { Text("고민").font(.footnote.weight(.semibold)).foregroundStyle(.ink2); Spacer(); if l.count > 1 { Round(icon: "chevron.right", label: "다음 고민", intent: Turn("worry")) } }.frame(height: 28)
                    Spacer(minLength: 0)
                    ViewThatFits(in: .vertical) {
                        ForEach(sizes, id: \.self) { Text(w.item.title).font(.system(size: $0, weight: .bold)) }
                        Text(w.item.title).font(.system(size: 15, weight: .bold)).lineLimit(3)
                    }.foregroundStyle(.ink).widgetAccentable()
                    Text(w.goal.title).font(.caption).foregroundStyle(.ink3).lineLimit(1)
                }
            }
        }
    }
}
