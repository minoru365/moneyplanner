import Foundation

#if canImport(AppIntents)
import AppIntents
#endif

// iPhone側Siri（App Intents）からの発話をメモリ上だけで一時保持する。
// ファイル・永続領域・ログには一切保存しない。JS側が読み取った時点で即消去する。
@objc(NanboPhoneSiri)
public final class NanboPhoneSiri: NSObject {
    @objc public static let notificationName = Notification.Name("NanboPhoneSiriDidReceiveInput")
    private static let lock = NSLock()
    private static let ttlSeconds: TimeInterval = 90
    private static var pendingText: String?
    private static var pendingAt: Date?

    @objc public static func receive(_ raw: String) {
        let trimmed = raw.trimmingCharacters(in: .whitespacesAndNewlines)
        guard !trimmed.isEmpty, trimmed.count <= 160 else { return }
        lock.lock()
        pendingText = trimmed
        pendingAt = Date()
        lock.unlock()
        DispatchQueue.main.async {
            NotificationCenter.default.post(name: notificationName, object: nil)
        }
    }

    @objc public static func consume() -> String? {
        lock.lock()
        defer {
            pendingText = nil
            pendingAt = nil
            lock.unlock()
        }
        guard let text = pendingText, let at = pendingAt,
              Date().timeIntervalSince(at) <= ttlSeconds else {
            return nil
        }
        return text
    }

    @objc public static func clear() {
        lock.lock()
        pendingText = nil
        pendingAt = nil
        lock.unlock()
    }

    @objc public static func refreshShortcuts() {
        #if canImport(AppIntents)
        if #available(iOS 16.0, *) {
            NanboPhoneShortcuts.updateAppShortcutParameters()
        }
        #endif
    }
}

#if canImport(AppIntents)
@available(iOS 16.0, *)
struct RecordExpensePhoneIntent: AppIntent {
    static var title: LocalizedStringResource = "支出を記録"
    static var description = IntentDescription("音声で支出を伝え、NANBOの記録画面を開きます。")
    static var openAppWhenRun: Bool = true

    @Parameter(title: "使った内容", requestValueDialog: IntentDialog("何に使いましたか？"))
    var note: String

    init() {}

    static var parameterSummary: some ParameterSummary {
        Summary("\(\.$note)を記録")
    }

    @MainActor
    func perform() async throws -> some IntentResult {
        NanboPhoneSiri.receive(note)
        return .result()
    }
}

@available(iOS 16.0, *)
struct NanboPhoneShortcuts: AppShortcutsProvider {
    static var appShortcuts: [AppShortcut] {
        AppShortcut(
            intent: RecordExpensePhoneIntent(),
            phrases: [
                "\(.applicationName)で記録",
                "\(.applicationName)で記録して",
                "\(.applicationName)に記録",
                "\(.applicationName)に記録して",
                "\(.applicationName)で支出を記録",
                "\(.applicationName)で支出を記録して",
                "\(.applicationName)で家計簿",
                "\(.applicationName)で家計簿をつけて",
                "\(.applicationName)で入力",
                "\(.applicationName)で入力して",
            ],
            shortTitle: "支出を記録",
            systemImageName: "yensign.circle"
        )
    }
}
#endif
