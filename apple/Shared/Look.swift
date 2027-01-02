import SwiftUI

/// 이끼 디자인의 색. 밝을 때와 어두울 때를 함께 들고 있다가 그리는 순간에 고른다.
struct Ink: ShapeStyle {
    var light: UInt32, dark: UInt32
    /// 테마 색을 고른 계정에서는 그 색의 이 칸을 대신 쓴다
    var own: Own?
    enum Own { case accent, on }
    func resolve(in e: EnvironmentValues) -> Color {
        let night = e.colorScheme == .dark
        if let t = e.theme, let own, case let pair = own == .accent ? t.accent : t.on, pair.count == 2, let c = Color(css: pair[night ? 1 : 0]) { return c }
        return Color(hex: night ? dark : light)
    }
}
private struct ThemeKey: EnvironmentKey { static let defaultValue: Feed.Theme? = nil }
extension EnvironmentValues { var theme: Feed.Theme? { get { self[ThemeKey.self] } set { self[ThemeKey.self] = newValue } } }
extension ShapeStyle where Self == Ink {
    static var paper: Ink { Ink(light: 0xfcfaf6, dark: 0x171511) }
    static var surface: Ink { Ink(light: 0xece8df, dark: 0x28251f) }
    static var line: Ink { Ink(light: 0xe4dfd4, dark: 0x35312a) }
    static var ink: Ink { Ink(light: 0x1f1c17, dark: 0xf1ece2) }
    static var ink2: Ink { Ink(light: 0x5a5449, dark: 0xc2baab) }
    static var ink3: Ink { Ink(light: 0x6f685b, dark: 0xa79f90) }
    static var moss: Ink { Ink(light: 0x386f3b, dark: 0x9cc68f, own: .accent) }
    static var onMoss: Ink { Ink(light: 0xffffff, dark: 0x18230f, own: .on) }
    static var info: Ink { Ink(light: 0x2c5a78, dark: 0xa3c6de) }
}
extension Color {
    /// 앱 화면의 단추. 흰 글자가 얹히므로 늘 밝은 화면의 색을 쓴다.
    static var button: Color { button(Store.shared.state()?.theme) }
    /// 밝은 색이라 검은 글자와 짝지은 테마면 흰 글자가 읽히게 어둡게 한다. 그런 색도 흰색과의 대비가 3은 넘어서, 이만큼이면 4.5를 넘는다.
    static func button(_ t: Feed.Theme?) -> Color {
        guard let t, let css = t.accent.first, css.count == 7, let v = UInt32(css.dropFirst(), radix: 16) else { return Color(hex: 0x386f3b) }
        func dim(_ shift: UInt32) -> UInt32 { ((v >> shift & 255) * 78 / 100) << shift }
        return Color(hex: t.on.first == "#ffffff" ? v : dim(16) | dim(8) | dim(0))
    }
    init(hex: UInt32) { self.init(.sRGB, red: Double(hex >> 16 & 255) / 255, green: Double(hex >> 8 & 255) / 255, blue: Double(hex & 255) / 255) }
    init?(css: String) { guard css.hasPrefix("#"), css.count == 7, let v = UInt32(css.dropFirst(), radix: 16) else { return nil }; self.init(hex: v) }
}
