import SwiftUI

/// 이끼 디자인의 색. 밝을 때와 어두울 때를 함께 들고 있다가 그리는 순간에 고른다.
struct Ink: ShapeStyle {
    var light: UInt32, dark: UInt32
    func resolve(in e: EnvironmentValues) -> Color { Color(hex: e.colorScheme == .dark ? dark : light) }
}
extension ShapeStyle where Self == Ink {
    static var paper: Ink { Ink(light: 0xfcfaf6, dark: 0x171511) }
    static var surface: Ink { Ink(light: 0xece8df, dark: 0x28251f) }
    static var line: Ink { Ink(light: 0xe4dfd4, dark: 0x35312a) }
    static var ink: Ink { Ink(light: 0x1f1c17, dark: 0xf1ece2) }
    static var ink2: Ink { Ink(light: 0x5a5449, dark: 0xc2baab) }
    static var ink3: Ink { Ink(light: 0x6f685b, dark: 0xa79f90) }
    static var moss: Ink { Ink(light: 0x386f3b, dark: 0x9cc68f) }
    static var onMoss: Ink { Ink(light: 0xffffff, dark: 0x18230f) }
    static var info: Ink { Ink(light: 0x2c5a78, dark: 0xa3c6de) }
}
extension Color {
    init(hex: UInt32) { self.init(.sRGB, red: Double(hex >> 16 & 255) / 255, green: Double(hex >> 8 & 255) / 255, blue: Double(hex & 255) / 255) }
    init?(css: String) { guard css.hasPrefix("#"), css.count == 7, let v = UInt32(css.dropFirst(), radix: 16) else { return nil }; self.init(hex: v) }
}
