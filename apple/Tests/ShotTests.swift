import SwiftUI
import WidgetKit
import XCTest

/// 위젯을 크기마다 그려 한 장으로 모은다. /tmp/gps-shots에서 본다.
@MainActor final class ShotTests: XCTestCase {
    private struct Shot: Identifiable { let id = UUID(); var family: WidgetFamily; var view: AnyView; init(_ f: WidgetFamily, _ v: some View) { family = f; view = AnyView(v) } }
    private func size(_ f: WidgetFamily) -> CGSize {
        switch f { case .systemSmall: CGSize(width: 158, height: 158); case .systemMedium: CGSize(width: 338, height: 158); case .systemExtraLarge: CGSize(width: 700, height: 338); default: CGSize(width: 338, height: 354) }
    }
    private func sheet(_ rows: [[Shot]]) -> some View {
        VStack(alignment: .leading, spacing: 14) {
            ForEach(rows.indices, id: \.self) { r in
                HStack(alignment: .top, spacing: 14) {
                    ForEach(rows[r]) { s in s.view.environment(\.family, s.family).environment(\.shot, true).frame(width: self.size(s.family).width, height: self.size(s.family).height).clipShape(RoundedRectangle(cornerRadius: 22)) }
                }
            }
        }.padding(18).background(Color(hex: 0x8d8a80))
    }
    private func save(_ v: some View, _ name: String) throws {
        let r = ImageRenderer(content: v); r.scale = 1.5
        let img = try XCTUnwrap(r.cgImage), dir = URL(filePath: "/tmp/gps-shots"); try FileManager.default.createDirectory(at: dir, withIntermediateDirectories: true)
        let d = try XCTUnwrap(CGImageDestinationCreateWithURL(dir.appending(path: "\(name).jpg") as CFURL, "public.jpeg" as CFString, 1, nil))
        CGImageDestinationAddImage(d, img, [kCGImageDestinationLossyCompressionQuality: 0.7] as CFDictionary); XCTAssertTrue(CGImageDestinationFinalize(d))
    }

    func testShots() async throws {
        let store = Store(dir: FileManager.default.temporaryDirectory.appending(path: "gps-shot")), root = URL(filePath: #filePath).deletingLastPathComponent().appending(path: "../../public/covers")
        for n in ["run", "talk"] { // 받은 것처럼 넣어 둔다
            let src = try XCTUnwrap(CGImageSourceCreateWithURL(root.appending(path: "\(n).jpg") as CFURL, nil)), img = try XCTUnwrap(Covers.scaled(src, 1000)), out = NSMutableData()
            let d = try XCTUnwrap(CGImageDestinationCreateWithData(out, "public.jpeg" as CFString, 1, nil)); CGImageDestinationAddImage(d, img, nil); CGImageDestinationFinalize(d)
            try (out as Data).write(to: Covers(store: store).file("/covers/\(n).jpg"))
        }
        var e = Entry.sample(Day.date("2027-01-13")!.addingTimeInterval(10 * 3600)); e.covers = Covers(store: store)
        func at(_ goal: String) -> Entry { var x = e; x.goal = goal; return x }
        var quiet = e; quiet.state = GPSState(); var out = e; out.phase = .signedOut; var lost = e; lost.page = nil; lost.pageID = nil
        var later = e; later.look = Store.Look(on: e.day, month: "2027-02", day: "2027-02-06", weekDay: "2027-01-15")
        let goals: [[Shot]] = [
            [Shot(.systemSmall, GlanceView(entry: at("g1"))), Shot(.systemSmall, GlanceView(entry: at("g3"))), Shot(.systemMedium, GlanceView(entry: at("g2"))), Shot(.systemMedium, GlanceView(entry: at("g3")))],
            [Shot(.systemLarge, GlanceView(entry: e)), Shot(.systemLarge, StructureView(entry: e)), Shot(.systemLarge, ProgressCard(entry: e))],
            [Shot(.systemSmall, NextView(entry: e)), Shot(.systemSmall, ProgressCard(entry: e)), Shot(.systemMedium, NextView(entry: at("g1"))), Shot(.systemMedium, StructureView(entry: e))],
            [Shot(.systemSmall, WorryView(entry: e)), Shot(.systemSmall, AddView(entry: e)), Shot(.systemMedium, ProgressCard(entry: at("g1"))), Shot(.systemMedium, WorryView(entry: e))],
        ]
        let days: [[Shot]] = [
            [Shot(.systemSmall, TodayView(entry: e)), Shot(.systemSmall, CalendarView(entry: e)), Shot(.systemMedium, TodayView(entry: e)), Shot(.systemMedium, CalendarView(entry: e))],
            [Shot(.systemLarge, CalendarView(entry: e)), Shot(.systemLarge, WeekView(entry: later)), Shot(.systemLarge, PageView(entry: e))],
            [Shot(.systemSmall, PageView(entry: e)), Shot(.systemSmall, TodayView(entry: out)), Shot(.systemMedium, WeekView(entry: e)), Shot(.systemMedium, RecentView(entry: e))],
            [Shot(.systemSmall, TodayView(entry: quiet)), Shot(.systemSmall, PageView(entry: lost)), Shot(.systemMedium, AddView(entry: e)), Shot(.systemMedium, CalendarView(entry: later))],
        ]
        var blue = e; blue.state.theme = Feed.Theme(accent: ["#2f66a8", "#7db0f5"], on: ["#ffffff", "#1f1c17"])
        let themed: [[Shot]] = [
            [Shot(.systemSmall, TodayView(entry: blue)), Shot(.systemSmall, AddView(entry: blue)), Shot(.systemMedium, ProgressCard(entry: blue)), Shot(.systemMedium, WeekView(entry: blue))],
            [Shot(.systemLarge, CalendarView(entry: blue)), Shot(.systemLarge, StructureView(entry: blue)), Shot(.systemLarge, PageView(entry: blue))],
        ]
        var inline = e; inline.goal = "g1"
        let lock: [(CGFloat, AnyView)] = [(160, AnyView(TodayView(entry: e).environment(\.family, .accessoryRectangular))), (160, AnyView(GlanceView(entry: at("g1")).environment(\.family, .accessoryRectangular))), (160, AnyView(NextView(entry: inline).environment(\.family, .accessoryRectangular))),
            (72, AnyView(ProgressCard(entry: at("g1")).environment(\.family, .accessoryCircular))), (72, AnyView(AddView(entry: e).environment(\.family, .accessoryCircular)))]
        try save(HStack(spacing: 20) { ForEach(lock.indices, id: \.self) { lock[$0].1.frame(width: lock[$0].0, height: 72) } }.padding(24).background(.black).foregroundStyle(.white).environment(\.colorScheme, .dark), "lock")
        for (k, scheme) in [("light", ColorScheme.light), ("dark", .dark)] {
            try save(sheet(themed).environment(\.colorScheme, scheme), "theme-\(k)")
            try save(sheet(goals).environment(\.colorScheme, scheme), "goals-\(k)"); try save(sheet(days).environment(\.colorScheme, scheme), "days-\(k)")
        }
    }
}
