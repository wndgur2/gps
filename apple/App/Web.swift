import AuthenticationServices
import CryptoKit
import QuickLook
import SwiftUI
import WebKit

#if os(iOS)
/// 웹 앱은 서비스 워커가 화면을 저장해 둬서 끊겨도 열린다. 아이폰은 Info.plist의 WKAppBoundDomains에 적힌 주소에서만 서비스 워커를 허용하는데,
/// 서버 주소는 앱에서 정하므로 WebKit이 그 값을 물을 때 지금 주소로 답한다. WebKit은 앱이 켜진 뒤 한 번만 묻는다.
private final class BoundBundle: Bundle, @unchecked Sendable {
    nonisolated(unsafe) static var server: String?
    static func bind(_ s: String) { server = s; object_setClass(Bundle.main, BoundBundle.self) }
    override func object(forInfoDictionaryKey key: String) -> Any? { key == "WKAppBoundDomains" ? Self.server.map { [$0] } : super.object(forInfoDictionaryKey: key) }
}
#endif

/// 웹 앱을 담는 화면. 로그인 쿠키를 위젯과 나누고, 바깥 주소는 브라우저로 보낸다.
@MainActor final class WebHost: NSObject {
    let view: WKWebView
    private weak var model: AppModel?
    private var cookies: WKHTTPCookieStore { view.configuration.websiteDataStore.httpCookieStore }
    private var ready = false
    private var login: ASWebAuthenticationSession?
    private var files: [ObjectIdentifier: URL] = [:]
    /// 내려받지 않고 바로 보여 줄 첨부
    private var showing: Set<ObjectIdentifier> = []
    private var shown: URL?

    init(model: AppModel) {
        self.model = model
        let c = WKWebViewConfiguration()
        #if os(iOS)
        if let s = Store.shared.session?.server { BoundBundle.bind(s); c.limitsNavigationsToAppBoundDomains = true }
        #endif
        // 웹이 서버에 저장을 마치면 GPSApple.refresh()를 불러 위젯을 새로 그리게 한다
        c.userContentController.addUserScript(WKUserScript(source: "window.GPSApple={refresh:()=>webkit.messageHandlers.gps.postMessage('refresh')}", injectionTime: .atDocumentStart, forMainFrameOnly: true))
        view = WKWebView(frame: .zero, configuration: c)
        super.init()
        c.userContentController.add(Weak(self), name: "gps")
        cookies.add(self)
        view.navigationDelegate = self; view.uiDelegate = self; view.allowsBackForwardNavigationGestures = true
        #if os(iOS)
        view.isOpaque = false; view.backgroundColor = .clear; view.scrollView.contentInsetAdjustmentBehavior = .never
        #else
        view.setValue(false, forKey: "drawsBackground")
        #endif
        start()
    }

    private func page(_ path: String) -> URL? { (Store.shared.session?.server).flatMap { URL(string: $0 + path) } }
    func start(_ hash: String = "") {
        guard let u = page("/" + (hash.isEmpty ? "" : "#" + hash)) else { return }
        #if os(iOS)
        if BoundBundle.server != Store.shared.session?.server { ready = false; model?.failure = "서버 주소를 바꿨어요. 앱을 완전히 닫았다가 다시 열어 주세요."; return }
        #endif
        ready = false; if model?.failure != nil { model?.failure = nil }; view.load(URLRequest(url: u))
    }
    func reload() { if ready { view.reload() } else { start() } }
    func open(_ hash: String) {
        guard ready else { start(hash); return }
        // 이미 같은 곳이면 주소가 바뀌지 않으므로, 새로 만들기와 검색은 직접 알린다
        view.callAsyncJavaScript("if(location.hash===h){if(/^#(new\\/|search)/.test(h))dispatchEvent(new PopStateEvent('popstate',{state:history.state}))}else location.hash=h", arguments: ["h": hash.isEmpty ? "" : "#" + hash], in: nil, in: .page)
    }

    /// 위젯은 웹 화면의 쿠키를 볼 수 없어서, 로그인 쿠키를 함께 쓰는 저장소에 옮겨 둔다.
    func shareCookie() async { if Store.shared.setCookie(await cookie()) { Widgets.reload() } }
    private func cookie() async -> String? {
        guard let host = Store.shared.server?.host() else { return nil }
        return await cookies.allCookies().first { $0.name == "gps" && ($0.domain == host || $0.domain == "." + host) }?.value
    }

    fileprivate func say(_ text: String) {
        #if os(macOS)
        let a = NSAlert(); a.messageText = text; a.runModal()
        #else
        let a = UIAlertController(title: text, message: nil, preferredStyle: .alert); a.addAction(UIAlertAction(title: "확인", style: .default)); top?.present(a, animated: true)
        #endif
    }
    private func external(_ u: URL) {
        guard ["http", "https", "mailto", "tel"].contains(u.scheme ?? "") else { return }
        #if os(macOS)
        NSWorkspace.shared.open(u)
        #else
        UIApplication.shared.open(u)
        #endif
    }
    #if os(iOS)
    private var top: UIViewController? { var v = view.window?.rootViewController; while let p = v?.presentedViewController { v = p }; return v }
    #endif

    // MARK: 소셜 로그인. 구글은 앱 안 웹 화면에서의 로그인을 막으므로 시스템 브라우저에서 하고, 한 번만 쓰는 코드로 넘겨받는다.
    private func social(_ u: URL) {
        let verifier = Data((0..<32).map { _ in UInt8.random(in: .min ... .max) }).base64URL, app = Data(SHA256.hash(data: Data(verifier.utf8))).base64URL
        let s = ASWebAuthenticationSession(url: u.appending(queryItems: [.init(name: "app", value: app)]), callback: .customScheme("gps")) { [weak self] back, _ in
            let code = back.flatMap { URLComponents(url: $0, resolvingAgainstBaseURL: false) }?.queryItems?.first { $0.name == "code" }?.value
            Task { @MainActor in
                guard let self, let code, let u = self.page("/auth/app") else { return }
                self.view.load(URLRequest(url: u.appending(queryItems: [.init(name: "code", value: code), .init(name: "verifier", value: verifier)])))
            }
        }
        s.presentationContextProvider = self; login = s; s.start()
    }
}

/// 메시지 처리기는 붙인 쪽을 놓지 않으므로 사이에 하나 둔다.
private final class Weak: NSObject, WKScriptMessageHandler {
    weak var host: WebHost?
    init(_ h: WebHost) { host = h }
    func userContentController(_: WKUserContentController, didReceive m: WKScriptMessage) { if Store.shared.sameOrigin(m.frameInfo.request.url) { host?.changed() } }
}
private extension Data {
    var base64URL: String { base64EncodedString().replacingOccurrences(of: "+", with: "-").replacingOccurrences(of: "/", with: "_").replacingOccurrences(of: "=", with: "") }
}

/// 로그인은 화면을 옮기지 않고 끝나서, 쿠키가 바뀌는 것을 보고 알아챈다.
extension WebHost: WKHTTPCookieStoreObserver {
    func cookiesDidChange(in _: WKHTTPCookieStore) { Task { if await cookie() != Store.shared.session?.cookie { model?.refresh(after: 0) } } }
}

extension WebHost: WKNavigationDelegate, WKUIDelegate, WKDownloadDelegate, ASWebAuthenticationPresentationContextProviding {
    fileprivate func changed() { model?.refresh() }
    func presentationAnchor(for _: ASWebAuthenticationSession) -> ASPresentationAnchor { view.window ?? ASPresentationAnchor() }

    func webView(_: WKWebView, decidePolicyFor a: WKNavigationAction) async -> WKNavigationActionPolicy {
        guard let u = a.request.url else { return .cancel }
        if a.shouldPerformDownload { return .download }
        guard a.targetFrame?.isMainFrame ?? true else { return .allow }
        if !Store.shared.sameOrigin(u) { external(u); return .cancel }
        if ["/auth/google", "/auth/kakao", "/auth/naver"].contains(u.path()) { social(u); return .cancel }
        return .allow
    }
    func webView(_: WKWebView, decidePolicyFor r: WKNavigationResponse) async -> WKNavigationResponsePolicy {
        let attached = (r.response as? HTTPURLResponse)?.value(forHTTPHeaderField: "Content-Disposition")?.lowercased().hasPrefix("attachment") ?? false
        return attached || !r.canShowMIMEType ? .download : .allow
    }
    func webView(_: WKWebView, didFinish _: WKNavigation!) { ready = true; model?.failure = nil; model?.refresh() }
    func webView(_: WKWebView, didFailProvisionalNavigation _: WKNavigation!, withError e: Error) {
        let n = e as NSError
        // 내려받기로 바뀌거나 우리가 막은 이동은 실패가 아니다
        if n.code == NSURLErrorCancelled || n.domain == "WebKitErrorDomain" { return }
        ready = false
        let why = switch n.code {
        case NSURLErrorCannotFindHost, NSURLErrorDNSLookupFailed: "주소를 찾지 못했어요. 주소에 오타가 없는지, 인터넷이 되는지 확인해 주세요."
        case NSURLErrorCannotConnectToHost, NSURLErrorTimedOut, NSURLErrorNetworkConnectionLost: "서버가 응답하지 않아요. 잠시 뒤 다시 열어 주세요."
        case NSURLErrorSecureConnectionFailed, NSURLErrorServerCertificateUntrusted, NSURLErrorServerCertificateHasBadDate: "안전한 연결을 만들지 못했어요. 기기의 날짜와 시간이 맞는지 확인해 주세요."
        default: "인터넷 연결을 확인하고 다시 열어 주세요."
        }
        model?.failure = "\(Store.shared.session?.server ?? "")\n\n\(why)\n\n\(n.localizedDescription)"
    }
    func webViewWebContentProcessDidTerminate(_: WKWebView) { start() }

    // 새 창으로 여는 링크
    func webView(_: WKWebView, createWebViewWith _: WKWebViewConfiguration, for a: WKNavigationAction, windowFeatures _: WKWindowFeatures) -> WKWebView? {
        guard let u = a.request.url else { return nil }
        // 첨부는 로그인해야 보이는데 브라우저에는 로그인이 없다. 여기서 받아 보여 준다.
        if Store.shared.sameOrigin(u), u.path().hasPrefix("/files/") || u.path().hasPrefix("/covers/") {
            view.startDownload(using: a.request) { [weak self] d in d.delegate = self; self?.showing.insert(ObjectIdentifier(d)) }
        } else { external(u) }
        return nil
    }
    func webView(_: WKWebView, runJavaScriptConfirmPanelWithMessage t: String, initiatedByFrame _: WKFrameInfo) async -> Bool {
        #if os(macOS)
        let a = NSAlert(); a.messageText = t; a.addButton(withTitle: "확인"); a.addButton(withTitle: "취소")
        return a.runModal() == .alertFirstButtonReturn
        #else
        guard let top else { return false }
        return await withCheckedContinuation { done in
            let a = UIAlertController(title: nil, message: t, preferredStyle: .alert)
            a.addAction(UIAlertAction(title: "취소", style: .cancel) { _ in done.resume(returning: false) })
            a.addAction(UIAlertAction(title: "확인", style: .default) { _ in done.resume(returning: true) })
            top.present(a, animated: true)
        }
        #endif
    }
    #if os(macOS)
    func webView(_: WKWebView, runOpenPanelWith p: WKOpenPanelParameters, initiatedByFrame _: WKFrameInfo) async -> [URL]? {
        let o = NSOpenPanel(); o.allowsMultipleSelection = p.allowsMultipleSelection; o.canChooseDirectories = p.allowsDirectories
        return await o.begin() == .OK ? o.urls : nil
    }
    #endif

    // MARK: 내려받기. Mac은 다운로드 폴더에, 아이폰은 공유 창으로.
    func webView(_: WKWebView, navigationAction _: WKNavigationAction, didBecome d: WKDownload) { d.delegate = self }
    func webView(_: WKWebView, navigationResponse _: WKNavigationResponse, didBecome d: WKDownload) { d.delegate = self }
    func download(_ d: WKDownload, decideDestinationUsing r: URLResponse, suggestedFilename name: String) async -> URL? {
        if let h = r as? HTTPURLResponse, h.statusCode >= 400 { showing.remove(ObjectIdentifier(d)); say("파일을 받지 못했어요. 다시 눌러 주세요"); return nil }
        let fm = FileManager.default, clean = name.replacingOccurrences(of: "/", with: " ")
        // 그림과 PDF만 바로 보여 주고, 나머지는 내려받기와 같다
        if !((r.mimeType ?? "").hasPrefix("image/") || r.mimeType == "application/pdf") { showing.remove(ObjectIdentifier(d)) }
        var dir = fm.temporaryDirectory.appending(path: UUID().uuidString)
        #if os(macOS)
        if !showing.contains(ObjectIdentifier(d)) { dir = fm.urls(for: .downloadsDirectory, in: .userDomainMask)[0] }
        #endif
        try? fm.createDirectory(at: dir, withIntermediateDirectories: true)
        var u = dir.appending(path: clean), n = 2
        while fm.fileExists(atPath: u.path) { let base = (clean as NSString).deletingPathExtension, ext = (clean as NSString).pathExtension; u = dir.appending(path: "\(base) \(n)" + (ext.isEmpty ? "" : "." + ext)); n += 1 }
        files[ObjectIdentifier(d)] = u
        return u
    }
    func downloadDidFinish(_ d: WKDownload) {
        guard let u = files.removeValue(forKey: ObjectIdentifier(d)) else { return }
        let show = showing.remove(ObjectIdentifier(d)) != nil
        #if os(macOS)
        if show { NSWorkspace.shared.open(u); return }
        NSWorkspace.shared.activateFileViewerSelecting([u])
        #else
        if show { shown = u; let q = QLPreviewController(); q.dataSource = self; top?.present(q, animated: true); return }
        let s = UIActivityViewController(activityItems: [u], applicationActivities: nil)
        s.popoverPresentationController?.sourceView = view; s.popoverPresentationController?.sourceRect = CGRect(x: view.bounds.midX, y: view.bounds.midY, width: 1, height: 1)
        top?.present(s, animated: true)
        #endif
    }
    func download(_ d: WKDownload, didFailWithError _: Error, resumeData _: Data?) { showing.remove(ObjectIdentifier(d)); guard files.removeValue(forKey: ObjectIdentifier(d)) != nil else { return }; say("파일을 받지 못했어요. 다시 눌러 주세요") }
}

#if os(iOS)
extension WebHost: QLPreviewControllerDataSource {
    func numberOfPreviewItems(in _: QLPreviewController) -> Int { shown == nil ? 0 : 1 }
    func previewController(_: QLPreviewController, previewItemAt _: Int) -> QLPreviewItem { shown! as NSURL }
}
#endif

#if os(macOS)
struct WebScreen: NSViewRepresentable {
    var host: WebHost
    func makeNSView(context _: Context) -> WKWebView { host.view }
    func updateNSView(_: WKWebView, context _: Context) {}
}
#else
struct WebScreen: UIViewRepresentable {
    var host: WebHost
    func makeUIView(context _: Context) -> WKWebView { host.view }
    func updateUIView(_: WKWebView, context _: Context) {}
}
#endif
