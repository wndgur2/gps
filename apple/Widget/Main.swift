import AppIntents
import SwiftUI
import WidgetKit

@main struct AllWidgets: WidgetBundle {
    var body: some Widget { GoalWidgets().body; DayWidgets().body }
}
struct GoalWidgets: WidgetBundle {
    var body: some Widget { Glance(); Next(); Structure(); Progressing(); Worries() }
}
struct DayWidgets: WidgetBundle {
    var body: some Widget {
        Today(); Month(); Week(); Add(); Recent(); Page()
        #if os(iOS)
        AddControl()
        #endif
    }
}

#if os(iOS)
private let lockBox: [WidgetFamily] = [.accessoryRectangular], lockRing: [WidgetFamily] = [.accessoryCircular], lockLine: [WidgetFamily] = [.accessoryInline]
#else
private let lockBox: [WidgetFamily] = [], lockRing: [WidgetFamily] = [], lockLine: [WidgetFamily] = []
#endif

struct Glance: Widget {
    var body: some WidgetConfiguration {
        AppIntentConfiguration(kind: "glance", intent: PickGoal.self, provider: ByGoal()) { GlanceView(entry: $0) }
            .configurationDisplayName("목표 한눈에").description("목표의 사진과 첫 문장. 모든 목표를 고르면 네 시간마다 바뀝니다.")
            .supportedFamilies([.systemSmall, .systemMedium, .systemLarge, .systemExtraLarge] + lockBox)
    }
}
struct Today: Widget {
    var body: some WidgetConfiguration {
        StaticConfiguration(kind: "today", provider: Plain()) { TodayView(entry: $0) }
            .configurationDisplayName("오늘").description("오늘의 계획과 시스템을 보고 바로 체크합니다.")
            .supportedFamilies([.systemSmall, .systemMedium, .systemLarge] + lockBox + lockLine)
    }
}
struct Next: Widget {
    var body: some WidgetConfiguration {
        AppIntentConfiguration(kind: "next", intent: PickGoal.self, provider: ByGoal()) { NextView(entry: $0) }
            .configurationDisplayName("다음 단계").description("목표마다 지금 할 계획. 체크하면 다음 계획으로 바뀝니다.")
            .supportedFamilies([.systemSmall, .systemMedium, .systemLarge] + lockBox + lockLine)
    }
}
struct Structure: Widget {
    var body: some WidgetConfiguration {
        AppIntentConfiguration(kind: "gps", intent: PickGoal.self, provider: ByGoal()) { StructureView(entry: $0) }
            .configurationDisplayName("GPS 구조").description("목표 하나의 Plan, System, 고민을 함께 봅니다.")
            .supportedFamilies([.systemMedium, .systemLarge])
    }
}
struct Month: Widget {
    var body: some WidgetConfiguration {
        StaticConfiguration(kind: "calendar", provider: Plain()) { CalendarView(entry: $0) }
            .configurationDisplayName("달력").description("날짜를 눌러 그날 항목을 봅니다.")
            .supportedFamilies([.systemSmall, .systemMedium, .systemLarge, .systemExtraLarge])
    }
}
struct Week: Widget {
    var body: some WidgetConfiguration {
        StaticConfiguration(kind: "week", provider: Plain()) { WeekView(entry: $0) }
            .configurationDisplayName("이번 주").description("이번 주에 할 것을 날짜별로 봅니다.")
            .supportedFamilies([.systemMedium, .systemLarge])
    }
}
struct Add: Widget {
    var body: some WidgetConfiguration {
        StaticConfiguration(kind: "add", provider: Plain()) { AddView(entry: $0) }
            .configurationDisplayName("빠른 추가").description("계획, 고민, 페이지, 목표를 바로 적습니다.")
            .supportedFamilies([.systemSmall, .systemMedium] + lockRing)
    }
}
struct Recent: Widget {
    var body: some WidgetConfiguration {
        StaticConfiguration(kind: "recent", provider: Plain()) { RecentView(entry: $0) }
            .configurationDisplayName("즐겨찾기와 최근").description("자주 보는 페이지를 바로 엽니다.")
            .supportedFamilies([.systemMedium, .systemLarge])
    }
}
struct Page: Widget {
    var body: some WidgetConfiguration {
        AppIntentConfiguration(kind: "page", intent: PickPage.self, provider: ByPage()) { PageView(entry: $0) }
            .configurationDisplayName("페이지").description("고정한 페이지를 보고 할 일을 체크합니다.")
            .supportedFamilies([.systemSmall, .systemMedium, .systemLarge])
    }
}
struct Progressing: Widget {
    var body: some WidgetConfiguration {
        AppIntentConfiguration(kind: "progress", intent: PickGoal.self, provider: ByGoal()) { ProgressCard(entry: $0) }
            .configurationDisplayName("진행").description("계획을 어디까지 했는지 봅니다.")
            .supportedFamilies([.systemSmall, .systemMedium, .systemLarge] + lockRing)
    }
}
struct Worries: Widget {
    var body: some WidgetConfiguration {
        StaticConfiguration(kind: "worry", provider: Plain()) { WorryView(entry: $0) }
            .configurationDisplayName("고민").description("적어 둔 고민을 하나씩 다시 봅니다.")
            .supportedFamilies([.systemSmall, .systemMedium])
    }
}
#if os(iOS)
/// 제어 센터, 잠금 화면 아래, 동작 버튼에 넣는 단추
struct AddControl: ControlWidget {
    var body: some ControlWidgetConfiguration {
        StaticControlConfiguration(kind: "add-control") { ControlWidgetButton(action: OpenAdd(.page)) { Label("GPS에 적기", systemImage: "square.and.pencil") } }
            .displayName("GPS에 적기").description("빠른 추가 창을 엽니다.")
    }
}
#endif
