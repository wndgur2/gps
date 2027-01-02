import SwiftUI

@main struct GPSApp: App {
    @State private var model = AppModel()
    var body: some Scene {
        #if os(macOS)
        Window("GPS", id: "main") { Root(model: model).frame(minWidth: 420, minHeight: 480) }
            .defaultSize(width: 1100, height: 780)
            .commands {
                CommandGroup(replacing: .newItem) { Button("빠른 추가") { model.adding = .init(type: "plan", today: false) }.keyboardShortcut("n") }
                CommandGroup(after: .toolbar) { Button("다시 불러오기") { model.web.reload() }.disabled(!model.placed).keyboardShortcut("r") }
                CommandGroup(after: .appSettings) { Button("서버 주소 바꾸기…") { model.settingUp = true } }
            }
        #else
        WindowGroup { Root(model: model) }
        #endif
    }
}

@MainActor @Observable final class AppModel {
    struct Adding: Identifiable { let id = UUID(); var type: String; var today: Bool }
    var adding: Adding?
    var settingUp = Store.shared.session == nil
    /// 웹 화면은 서버 주소를 정한 뒤에 만든다. 아이폰은 만들 때 정한 주소에서만 끊겨도 열린다.
    var placed = Store.shared.session != nil
    var failure: String?
    @ObservationIgnored lazy var web = WebHost(model: self)

    func go(_ r: Route) {
        switch r {
        case .open(let hash): if placed { adding = nil; web.open(hash) } else { settingUp = true }
        case .add(let type, let today): if Store.shared.session == nil { settingUp = true } else { adding = Adding(type: type, today: today) }
        }
    }
    /// 위젯과 제어 센터의 단추가 남겨 둔 갈 곳
    func takeRoute() {
        guard let r: Route = Store.shared.read("route.json") else { return }
        Store.shared.remove("route.json"); go(r)
    }
    private var refreshing: Task<Void, Never>?
    /// 웹에서 고친 것이 위젯에 보이게 한다. 잇달아 바뀌면 마지막에 한 번만 한다.
    func refresh(after seconds: Double = 1) {
        guard placed else { return }
        refreshing?.cancel()
        refreshing = Task {
            try? await Task.sleep(for: .seconds(seconds))
            guard !Task.isCancelled else { return }
            await web.shareCookie()
            let before = Store.shared.meta?.etag
            await Sync.shared.refresh()
            if before != Store.shared.meta?.etag || before == nil { Widgets.reload() }
        }
    }
}

struct Root: View {
    @Bindable var model: AppModel
    @Environment(\.scenePhase) private var phase
    var body: some View {
        ZStack {
            Rectangle().fill(.paper).ignoresSafeArea()
            if model.placed { WebScreen(host: model.web).ignoresSafeArea(.container, edges: .bottom).ignoresSafeArea(.keyboard) } // 키보드는 웹 화면이 스스로 피한다
            if let f = model.failure {
                VStack(spacing: 14) {
                    Text("GPS를 열지 못했어요").font(.title3.weight(.bold)).foregroundStyle(.ink)
                    Text(f).font(.subheadline).foregroundStyle(.ink2).multilineTextAlignment(.center).textSelection(.enabled)
                    Button("다시 열기") { model.web.reload() }.buttonStyle(.borderedProminent).tint(Color(hex: 0x386f3b))
                    Button("주소 바꾸기") { model.settingUp = true }
                }.padding(28).frame(maxWidth: .infinity, maxHeight: .infinity).background { Rectangle().fill(.paper).ignoresSafeArea() }
            }
        }
        .sheet(isPresented: $model.settingUp) { Setup(model: model).interactiveDismissDisabled(Store.shared.session == nil) }
        .sheet(item: $model.adding) { QuickAdd(type: $0.type, today: $0.today) { model.refresh(after: 0) } }
        .onOpenURL { if let r = Route($0) { model.go(r) } }
        .onReceive(NotificationCenter.default.publisher(for: OpenAdd.routed)) { _ in model.takeRoute() }
        .onChange(of: phase, initial: true) { _, p in
            if p == .active { model.takeRoute(); model.refresh() } else if p == .background { model.refresh(after: 0) }
        }
    }
}

/// 서버 주소를 정하거나 바꾸는 화면
struct Setup: View {
    var model: AppModel
    @State private var text = Store.shared.session?.server ?? Bundle.main.object(forInfoDictionaryKey: "GPSServer") as? String ?? ""
    @State private var wrong = false
    @Environment(\.dismiss) private var dismiss
    var body: some View {
        VStack(alignment: .leading, spacing: 14) {
            Text("GPS 서버 주소").font(.title2.weight(.bold))
            Text("위젯도 이 주소에서 내용을 받아요. 주소를 바꾸면 이 기기에 받아 둔 내용과 보내지 못한 변경은 지워져요.").font(.subheadline).foregroundStyle(.secondary).fixedSize(horizontal: false, vertical: true)
            TextField("https://", text: $text).textFieldStyle(.roundedBorder).autocorrectionDisabled().onSubmit(save)
                #if os(iOS)
                .keyboardType(.URL).textInputAutocapitalization(.never)
                #endif
            if wrong { Text("https://로 시작하는 주소를 적어 주세요").font(.footnote).foregroundStyle(.red) }
            HStack {
                if Store.shared.session != nil { Button("취소") { dismiss() } }
                Spacer()
                Button("열기", action: save).buttonStyle(.borderedProminent).tint(Color(hex: 0x386f3b)).keyboardShortcut(.defaultAction)
            }
        }.padding(24).frame(minWidth: 320, maxWidth: 480).presentationDetents([.medium])
    }
    private func save() {
        guard let o = Store.origin(text) else { wrong = true; return }
        Store.shared.setServer(o); Widgets.reload(); dismiss()
        if model.placed { model.web.start() } else { model.placed = true }
    }
}

/// 웹 화면을 기다리지 않고 바로 적는 작은 창
struct QuickAdd: View {
    @State var type: String
    @State var today: Bool
    var saved: () -> Void
    @State private var text = Store.shared.draft ?? ""
    @State private var goal: String?
    @FocusState private var focused: Bool
    @Environment(\.dismiss) private var dismiss
    private let goals = (Store.shared.state()?.goals ?? []).filter { $0.status != "done" }

    var body: some View {
        VStack(alignment: .leading, spacing: 14) {
            Picker("유형", selection: $type) { ForEach(Route.types, id: \.self) { Text(Route.typeNames[$0]!).tag($0) } }.pickerStyle(.segmented).labelsHidden()
            TextField("무엇을 적을까요? 둘째 줄부터는 본문이에요", text: $text, axis: .vertical).textFieldStyle(.plain).font(.body).lineLimit(4...8).focused($focused)
            HStack(spacing: 12) {
                if type != "page", type != "goal", !goals.isEmpty {
                    Picker("목표", selection: $goal) { Text("목표 없이").tag(String?.none); ForEach(goals) { Text($0.title).tag(String?.some($0.id)) } }.labelsHidden().fixedSize()
                }
                if type == "plan" { Toggle("오늘", isOn: $today).toggleStyle(.button) }
            }.frame(minHeight: 34)
            HStack {
                Button("닫기", role: .cancel) { dismiss() }.keyboardShortcut(.cancelAction)
                Spacer()
                Button("저장", action: save).buttonStyle(.borderedProminent).tint(Color(hex: 0x386f3b)).keyboardShortcut(.return, modifiers: .command).disabled(trimmed.isEmpty)
            }
        }
        .padding(20).frame(minWidth: 320, idealWidth: 440).presentationDetents([.height(330), .large])
        .onAppear { focused = true }
        // 저장하지 않고 닫아도 적던 글은 다음에 이어서 쓴다
        .onChange(of: text) { Store.shared.setDraft(text) }
    }
    private var trimmed: String { text.trimmingCharacters(in: .whitespacesAndNewlines) }
    private func save() {
        guard !trimmed.isEmpty else { return }
        let op = QuickAdd.op(type: type, text: trimmed, goal: goal, today: today)
        Store.shared.setDraft(nil); Store.shared.enqueue(op); Widgets.reload(); saved(); dismiss()
    }
    static func op(type: String, text: String, goal: String?, today: Bool) -> Op {
        let parts = text.split(separator: "\n", maxSplits: 1, omittingEmptySubsequences: false), body = parts.count > 1 ? parts[1].trimmingCharacters(in: .whitespacesAndNewlines) : ""
        return .create(type: type, title: String(parts[0].trimmingCharacters(in: .whitespaces).prefix(200)), body: body.isEmpty ? nil : body, link: type == "page" || type == "goal" ? nil : goal, date: type == "plan" && today ? Day.key(Date()) : nil)
    }
}
