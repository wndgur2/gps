import SwiftUI
import WidgetKit

// MARK: 오늘

struct TodayView: View {
    var entry: Entry
    @Environment(\.family) private var family
    var body: some View {
        let list = entry.state.today(entry.day), rest = list.filter { !$0.done }
        #if os(iOS)
        switch family {
        case .accessoryInline: Text(rest.first.map { "오늘: \($0.title)" } ?? (list.isEmpty ? "오늘은 비어 있어요" : "오늘 할 일을 마쳤어요")).widgetURL(Route.open("").url)
        case .accessoryRectangular:
            LockBox(entry: entry, url: Route.open("").url) {
                Text(Day.long(entry.date)).font(.caption2.weight(.semibold)).opacity(0.8).lineLimit(1)
                if rest.isEmpty { Text(list.isEmpty ? "비어 있어요" : "다 마쳤어요").font(.footnote.weight(.semibold)) }
                ForEach(rest.prefix(2)) { x in HStack(spacing: 4) { Image(systemName: x.type == "plan" ? "circle" : "smallcircle.filled.circle").font(.caption2); Text(x.title).font(.footnote.weight(.medium)).lineLimit(1) }.widgetAccentable() }
            }
        default: card(list)
        }
        #else
        card(list)
        #endif
    }
    private func card(_ list: [Item]) -> some View {
        Card(entry: entry) {
            VStack(alignment: .leading, spacing: 8) {
                Head(title: "오늘", sub: family == .systemSmall ? Day.short(entry.date) : Day.long(entry.date)) {
                    if family != .systemSmall { Go(to: Route.add(type: "plan", today: true).url) { Image(systemName: "plus").font(.system(size: 15, weight: .semibold)).foregroundStyle(.ink2).frame(width: 28, height: 22) }.accessibilityLabel("오늘 할 계획 적기") }
                }
                Rows(list: list, empty: "오늘은 비어 있어요", sub: { family == .systemSmall ? nil : entry.state.goalNames($0) })
            }
        }
    }
}

// MARK: 달력과 이번 주

private struct Cell: View {
    var day: Date, entry: Entry, week: Bool
    var selected = false, dim = false, name = false, dots = true, size: CGFloat = 22
    var body: some View {
        let key = Day.key(day), items = entry.state.days[key] ?? [], now = key == entry.day
        Button(intent: ShowDay(key, week: week)) {
            VStack(spacing: 2) {
                if name { Text(Day.names[Day.weekday(day)]).font(.caption2).foregroundStyle(.ink3) }
                Text("\(Day.number(day))").font(.system(size: size * 0.58, weight: now || selected ? .bold : .regular)).monospacedDigit().lineLimit(1).fixedSize()
                    .foregroundStyle(now ? .onMoss : dim ? .ink3 : .ink).opacity(dim && !now ? 0.6 : 1).frame(maxWidth: .infinity).frame(height: size - 3)
                    .background { if now { Circle().fill(.moss).frame(width: size, height: size) } else if selected { Circle().fill(.surface).frame(width: size, height: size) } }
                if dots {
                    HStack(spacing: 2) {
                        if items.contains(where: { $0.type == "plan" }) { Circle().fill(.moss).frame(width: 4) }
                        if items.contains(where: { $0.type == "system" }) { Circle().fill(.info).frame(width: 4) }
                        if items.contains(where: { $0.type != "plan" && $0.type != "system" }) { Circle().fill(.ink3).frame(width: 4) }
                    }.frame(height: 4)
                }
            }.frame(maxWidth: .infinity, maxHeight: .infinity).contentShape(Rectangle())
        }.buttonStyle(.plain).accessibilityLabel(Day.long(day) + (items.isEmpty ? "" : ", \(items.count)개"))
    }
}

struct CalendarView: View {
    var entry: Entry
    @Environment(\.family) private var family
    var body: some View {
        let now = Day.month(entry.date), month = entry.look.month ?? now
        let day = entry.look.day.flatMap(Day.date) ?? (month == now ? entry.date : Day.date(month) ?? entry.date)
        Card(entry: entry, url: Route.open("gps").url) {
            switch family {
            case .systemSmall: grid(month, nil, dots: false)
            case .systemMedium, .systemExtraLarge: HStack(alignment: .top, spacing: 16) { grid(month, day, dots: family != .systemMedium); list(day) }
            default: VStack(spacing: 10) { grid(month, day, dots: true).frame(height: CGFloat(38 + 28 * Day.weeks(month: month).count)); Rectangle().fill(.line).frame(height: 1); list(day) }
            }
        }
    }
    private func grid(_ month: String, _ selected: Date?, dots: Bool) -> some View {
        let first = Day.date(month) ?? entry.date, weeks = Day.weeks(month: month), year = month.prefix(4) == entry.day.prefix(4) ? "" : "\(month.prefix(4))년 "
        return VStack(spacing: 2) {
            HStack(spacing: 4) {
                Button(intent: ShowMonth(Day.month(entry.date))) { Text("\(year)\(Day.calendar.component(.month, from: first))월").font(family == .systemSmall ? .subheadline.weight(.bold) : .headline).foregroundStyle(.ink).lineLimit(1) }.buttonStyle(.plain).widgetAccentable()
                Spacer(minLength: 0)
                move("chevron.left", "지난달", -1, first); move("chevron.right", "다음 달", 1, first)
            }
            if family != .systemSmall || weeks.count < 6 { HStack(spacing: 0) { ForEach(Day.names, id: \.self) { Text($0).font(.system(size: 10)).foregroundStyle(.ink3).frame(maxWidth: .infinity) } } }
            ForEach(weeks.indices, id: \.self) { w in
                HStack(spacing: 0) { ForEach(weeks[w], id: \.self) { d in Cell(day: d, entry: entry, week: false, selected: selected.map { Day.key($0) == Day.key(d) } ?? false, dim: Day.month(d) != month, dots: dots, size: dots ? 21 : 18) } }.frame(minHeight: 0, maxHeight: .infinity)
            }
        }
    }
    private func move(_ icon: String, _ label: String, _ n: Int, _ first: Date) -> some View {
        Button(intent: ShowMonth(Day.month(Day.add(n, to: first, .month)))) { Image(systemName: icon).font(.system(size: 12, weight: .bold)).foregroundStyle(.ink2).frame(width: 24, height: 20).contentShape(Rectangle()) }.buttonStyle(.plain).accessibilityLabel(label)
    }
    private func list(_ d: Date) -> some View {
        VStack(alignment: .leading, spacing: 6) {
            Text(Day.long(d)).font(.subheadline.weight(.semibold)).foregroundStyle(.ink2).lineLimit(1)
            Rows(list: entry.state.days[Day.key(d)] ?? [], empty: "이 날은 비어 있어요")
        }
    }
}

struct WeekView: View {
    var entry: Entry
    var body: some View {
        let days = Day.week(of: entry.date), chosen = entry.look.weekDay.flatMap(Day.date) ?? entry.date, from = Day.key(chosen)
        // 고른 날은 전부, 그 뒤로는 날짜를 정해 둔 것만. 매주 도는 시스템은 위의 점으로 충분하다.
        let rows: [(Date, Item, Bool)] = days.filter { Day.key($0) >= from }.flatMap { d in
            (entry.state.days[Day.key(d)] ?? []).filter { Day.key(d) == from || $0.type != "system" }.enumerated().map { (d, $1, $0 == 0) }
        }
        Card(entry: entry, url: Route.open("gps").url) {
            VStack(spacing: 6) {
                HStack(spacing: 0) { ForEach(days, id: \.self) { Cell(day: $0, entry: entry, week: true, selected: Day.key($0) == from, name: true) } }.frame(height: 44)
                if rows.isEmpty { Note("이번 주에 남은 것이 없어요") } else {
                    Fit(list: rows) { _, r in
                        HStack(spacing: 8) { Text(r.2 ? (Day.key(r.0) == entry.day ? "오늘" : "\(Day.names[Day.weekday(r.0)]) \(Day.number(r.0))") : "").font(.caption.weight(.semibold)).foregroundStyle(.ink3).frame(width: 34, alignment: .leading); Row(item: r.1) }
                    }
                }
            }
        }
    }
}
