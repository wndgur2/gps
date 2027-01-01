import CryptoKit
import ImageIO
import SwiftUI
import UniformTypeIdentifiers

/// 배경 그림. 받을 때 한 번 줄여서 저장하고, 그릴 때는 필요한 크기로만 읽는다. 위젯은 쓸 수 있는 메모리가 적다.
struct Covers: Sendable {
    var store: Store
    func file(_ path: String) -> URL { store.url("covers/" + SHA256.hash(data: Data(path.utf8)).prefix(16).map { String(format: "%02x", $0) }.joined() + ".jpg") }

    func fetch(_ paths: [String]) async {
        let want = Set(paths), names = Set(want.map { file($0).lastPathComponent }), fm = FileManager.default
        for f in (try? fm.contentsOfDirectory(at: store.url("covers"), includingPropertiesForKeys: nil)) ?? [] where !names.contains(f.lastPathComponent) { try? fm.removeItem(at: f) }
        let missing = want.filter { !fm.fileExists(atPath: file($0).path) }
        await withTaskGroup(of: Void.self) { g in for p in missing.prefix(12) { g.addTask { await one(p) } } }
    }
    private func one(_ path: String) async {
        let server = store.session?.server
        let data: Data?
        if path.hasPrefix("/") { let r = try? await Net(store: store).call(path); data = r?.code == 200 ? r?.body : nil } else { data = await URL(string: path).asyncMap(Net.image) ?? nil }
        guard let data, let src = CGImageSourceCreateWithData(data as CFData, nil), let img = Covers.scaled(src, 1000) else { return }
        let out = NSMutableData()
        guard let d = CGImageDestinationCreateWithData(out, UTType.jpeg.identifier as CFString, 1, nil) else { return }
        CGImageDestinationAddImage(d, img, [kCGImageDestinationLossyCompressionQuality: 0.84] as CFDictionary)
        if CGImageDestinationFinalize(d), store.session?.server == server { store.write("covers/" + file(path).lastPathComponent, out as Data) }
    }
    static func scaled(_ s: CGImageSource, _ max: Int) -> CGImage? {
        CGImageSourceCreateThumbnailAtIndex(s, 0, [kCGImageSourceCreateThumbnailFromImageAlways: true, kCGImageSourceCreateThumbnailWithTransform: true, kCGImageSourceThumbnailMaxPixelSize: max, kCGImageSourceShouldCacheImmediately: true] as CFDictionary)
    }
    func image(_ path: String?, _ max: Int) -> CGImage? {
        guard let path, let s = CGImageSourceCreateWithURL(file(path) as CFURL, nil) else { return nil }
        return Covers.scaled(s, max)
    }
}

private extension Optional {
    func asyncMap<T>(_ f: (Wrapped) async -> T) async -> T? { if let self { return await f(self) }; return nil }
}
