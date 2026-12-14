import AppIntents
import SwiftUI
import WatchConnectivity
import WatchKit

@main
struct NanboWatchApp: App {
    init() {
        NanboWatchShortcuts.updateAppShortcutParameters()
    }

    var body: some Scene {
        WindowGroup { ExpenseView(store: WatchStore.shared) }
    }
}

struct RecordExpenseIntent: AppIntent {
    static var title: LocalizedStringResource = "支出を記録"
    static var description = IntentDescription("音声で支出を伝え、NANBOの確認画面を開きます。")
    static var openAppWhenRun: Bool = true

    @Parameter(title: "使った内容", requestValueDialog: IntentDialog("何にいくら使いましたか？"))
    var note: String

    init() {}

    static var parameterSummary: some ParameterSummary {
        Summary("\(\.$note)を記録")
    }

    @MainActor
    func perform() async throws -> some IntentResult {
        WatchStore.shared.receiveSiriInput(note)
        return .result()
    }
}

struct NanboWatchShortcuts: AppShortcutsProvider {
    static var appShortcuts: [AppShortcut] {
        AppShortcut(
            intent: RecordExpenseIntent(),
            phrases: [
                "\(.applicationName)で家計簿",
                "\(.applicationName)で家計簿をつけて",
                "\(.applicationName)に家計簿",
                "\(.applicationName)の家計簿",
                "\(.applicationName)で家計簿を記録",
                "\(.applicationName)で支出を記録",
                "\(.applicationName)で支出",
                "\(.applicationName)で記録",
                "\(.applicationName)で記録して",
            ],
            shortTitle: "家計簿をつける",
            systemImageName: "yensign.circle"
        )
    }
}

private struct Category: Codable, Hashable {
    let id, name, type: String
}

private struct Breakdown: Codable, Hashable {
    let id, categoryId, name: String
}

private struct StoreOption: Codable, Hashable {
    let id, name: String
    let categoryId: String?
}

private struct Catalog: Codable, Equatable {
    let scope, owner, account: String
    let categories: [Category]
    let breakdowns: [Breakdown]
    let stores: [StoreOption]
    // 過去取引から集めたカテゴリ別の最近使った店舗名（最大20件）。旧保存データと互換のため任意。
    let recentStoresByCategory: [String: [String]]?
    let acked, review: [String]
    let reasons: [String: String]
    let issued: Double?
    let revs: [String: Int]

    enum CodingKeys: String, CodingKey {
        case scope, owner, account, categories, breakdowns, stores, recentStoresByCategory, acked, review, reasons, issued, revs
    }

    init(from decoder: Decoder) throws {
        let container = try decoder.container(keyedBy: CodingKeys.self)
        scope = try container.decode(String.self, forKey: .scope)
        owner = try container.decode(String.self, forKey: .owner)
        account = try container.decode(String.self, forKey: .account)
        categories = try container.decode([Category].self, forKey: .categories)
        breakdowns = try container.decodeIfPresent([Breakdown].self, forKey: .breakdowns) ?? []
        stores = try container.decodeIfPresent([StoreOption].self, forKey: .stores) ?? []
        recentStoresByCategory = try container.decodeIfPresent([String: [String]].self, forKey: .recentStoresByCategory)
        acked = try container.decodeIfPresent([String].self, forKey: .acked) ?? []
        review = try container.decodeIfPresent([String].self, forKey: .review) ?? []
        reasons = try container.decodeIfPresent([String: String].self, forKey: .reasons) ?? [:]
        issued = try container.decodeIfPresent(Double.self, forKey: .issued)
        revs = try container.decodeIfPresent([String: Int].self, forKey: .revs) ?? [:]
    }
}

private struct Entry: Codable, Identifiable {
    let token, date, account: String
    let amount: Int
    let category: Category
    let breakdown: Breakdown?
    let store: StoreOption?
    let newStoreName: String?
    // 選び直しの版。iPhoneの判定はこの版と一致するときだけ受け入れる。
    let rev: Int?
    var id: String { token }
}

// Every key is optional on decode so files saved by older builds still open.
private struct Snapshot: Codable {
    var catalog: Catalog?
    var pending: [String: [Entry]] = [:]
    var owners: [String: String] = [:]
    var review: Set<String> = []
    var reasons: [String: String]?

    init() {}

    init(from decoder: Decoder) throws {
        let container = try decoder.container(keyedBy: CodingKeys.self)
        catalog = try container.decodeIfPresent(Catalog.self, forKey: .catalog)
        pending = try container.decodeIfPresent([String: [Entry]].self, forKey: .pending) ?? [:]
        owners = try container.decodeIfPresent([String: String].self, forKey: .owners) ?? [:]
        review = try container.decodeIfPresent(Set<String>.self, forKey: .review) ?? []
        reasons = try container.decodeIfPresent([String: String].self, forKey: .reasons)
    }
}

private struct Queue: Encodable {
    let scope: String
    let rows: [Entry]
}

// iPhone（lib/watchSession.ts）と同じ上限。Unicodeスカラー数＝JSのコードポイント数。
private let storeNameMax = 40
private let revMax = 1000

private func validStoreName(_ raw: String) -> String? {
    let name = raw.trimmingCharacters(in: .whitespacesAndNewlines)
    guard !name.isEmpty, name.unicodeScalars.count <= storeNameMax,
          !name.unicodeScalars.contains(where: { CharacterSet.controlCharacters.contains($0) }) else { return nil }
    return name
}

// 一覧に同名（大文字小文字無視）があればそれを選ぶ。無ければ新しい店舗名として扱う。
private func storeChoice(_ raw: String, _ catalog: Catalog) -> (store: StoreOption?, newName: String?)? {
    guard let name = validStoreName(raw) else { return nil }
    let key = name.lowercased()
    if let hit = catalog.stores.first(where: {
        $0.name.trimmingCharacters(in: .whitespacesAndNewlines).lowercased() == key
    }) {
        return (hit, nil)
    }
    return (nil, name)
}

// 選択カテゴリの最近使った店舗（最大20件）を先頭にし、残りの店舗を重複なく並べる。
private func storeCandidates(for category: Category?, in catalog: Catalog) -> [String] {
    var result: [String] = []
    var seen: Set<String> = []
    func appendUnique(_ raw: String) {
        guard let name = validStoreName(raw) else { return }
        let key = name.lowercased()
        guard seen.insert(key).inserted else { return }
        result.append(name)
    }
    if let cat = category, let recent = catalog.recentStoresByCategory?[cat.id] {
        for name in recent.prefix(20) { appendUnique(name) }
    }
    for st in catalog.stores { appendUnique(st.name) }
    return result
}

fileprivate struct SiriPayload: Equatable {
    let id = UUID()
    let text: String
}

fileprivate final class WatchStore: NSObject, ObservableObject, WCSessionDelegate {
    static let shared = WatchStore()
    @Published private var state = Snapshot()
    @Published private(set) var problem = ""
    // Siriからの発話をメモリ上だけで一時保持する。保護ファイルや待機一覧には保存しない。
    @Published private(set) var siriInput: SiriPayload?
    private var loaded = false
    var catalog: Catalog? { state.catalog }
    var pending: [Entry] { state.pending[catalog?.scope ?? ""] ?? [] }
    var waiting: [Entry] { pending.filter { !state.review.contains($0.token) } }
    var waitingCount: Int { waiting.count }
    // 今の連携先で、iPhoneが登録を見送った記録。
    var currentReview: [Entry] { pending.filter { state.review.contains($0.token) } }
    // 別の連携先（世帯変更・再加入・ログアウト）の記録。自動では登録せず、削除だけできる。
    var previous: [Entry] {
        let current = catalog?.scope ?? ""
        return state.pending.filter { $0.key != current }.flatMap(\.value).sorted { $0.date < $1.date }
    }
    func reason(_ token: String) -> String? { state.reasons?[token] }
    private let file = URL.applicationSupportDirectory.appending(path: "expenses.json")

    private override init() {
        super.init()
        load()
        if WCSession.isSupported() {
            WCSession.default.delegate = self
            WCSession.default.activate()
        }
    }

    func receiveSiriInput(_ raw: String) {
        let trimmed = raw.trimmingCharacters(in: .whitespacesAndNewlines)
        guard !trimmed.isEmpty else { return }
        siriInput = SiriPayload(text: trimmed)
    }

    func consumeSiriInput() -> String? {
        defer { siriInput = nil }
        return siriInput?.text
    }

    func clearSiriInput() {
        siriInput = nil
    }

    private func load() {
        guard !loaded else { return }
        do {
            if FileManager.default.fileExists(atPath: file.path) {
                state = try JSONDecoder().decode(Snapshot.self, from: Data(contentsOf: file))
            }
            loaded = true
            problem = ""
        } catch {
            problem = "保存データを開けません。ロック解除後に再度お試しください。"
        }
    }

    private func persist(_ next: Snapshot) throws {
        var directory = file.deletingLastPathComponent()
        try FileManager.default.createDirectory(at: directory, withIntermediateDirectories: true)
        var attributes = URLResourceValues()
        attributes.isExcludedFromBackup = true
        try directory.setResourceValues(attributes)
        try JSONEncoder().encode(next).write(to: file, options: [.atomic, .completeFileProtection])
        state = next
        problem = ""
    }

    // replacing: 要確認の記録を同じIDのまま選び直す。iPhoneで登録済み（conflict）のものは不可。
    func save(_ entry: Entry, scope: String, replacing: Bool = false) -> Bool {
        guard loaded, let current = catalog, scope == current.scope, current.account == entry.account,
              current.categories.contains(entry.category), (1...100_000_000).contains(entry.amount) else {
            problem = "連携情報が変わりました。内容を確認してください。"
            return false
        }
        if let bd = entry.breakdown {
            guard bd.categoryId == entry.category.id, current.breakdowns.contains(bd) else {
                problem = "連携情報が変わりました。内訳を確認してください。"
                return false
            }
        }
        if let st = entry.store {
            guard current.stores.contains(st) else {
                problem = "連携情報が変わりました。店舗を確認してください。"
                return false
            }
        }
        if let name = entry.newStoreName {
            guard entry.store == nil, validStoreName(name) == name else {
                problem = "店舗名を確認してください（\(storeNameMax)文字以内）。"
                return false
            }
        }
        var next = state
        if replacing {
            guard state.review.contains(entry.token), pending.contains(where: { $0.token == entry.token }),
                  reason(entry.token) != "conflict" else {
                problem = "この記録は選び直せません。"
                return false
            }
            next.pending[scope]?.removeAll { $0.token == entry.token }
            next.review.remove(entry.token)
            next.reasons?.removeValue(forKey: entry.token)
            if next.reasons?.isEmpty == true { next.reasons = nil }
        } else if pending.contains(where: { $0.token == entry.token }) {
            return true
        }
        next.owners[scope] = current.owner
        next.pending[scope, default: []].append(entry)
        do {
            try persist(next)
            publish()
            return true
        } catch {
            problem = "Watchに保存できません。空き容量とロックを確認してください。"
            return false
        }
    }

    // 以前の記録（別の連携先）をまとめて削除する。今の連携先の記録には触れない。
    func deletePrevious() {
        guard loaded else { return }
        let current = catalog?.scope ?? ""
        var next = state
        let tokens = Set(next.pending.filter { $0.key != current }.flatMap(\.value).map(\.token))
        guard !tokens.isEmpty else { return }
        next.pending = next.pending.filter { $0.key == current }
        next.owners = next.owners.filter { $0.key == current }
        next.review.subtract(tokens)
        if var reasons = next.reasons {
            for token in tokens { reasons.removeValue(forKey: token) }
            next.reasons = reasons.isEmpty ? nil : reasons
        }
        do {
            try persist(next)
            publish()
        } catch {
            problem = "削除を保存できません。再度お試しください。"
        }
    }

    func delete(token: String) {
        guard loaded else { return }
        var next = state
        var removed = false
        for scope in Array(next.pending.keys) {
            let before = next.pending[scope]?.count ?? 0
            next.pending[scope]?.removeAll { $0.token == token }
            if (next.pending[scope]?.count ?? 0) != before { removed = true }
            if next.pending[scope]?.isEmpty == true { next.pending.removeValue(forKey: scope) }
        }
        if next.review.remove(token) != nil { removed = true }
        next.reasons?.removeValue(forKey: token)
        if next.reasons?.isEmpty == true { next.reasons = nil }
        guard removed else { return }
        do {
            try persist(next)
            publish()
        } catch {
            problem = "削除を保存できません。再度お試しください。"
        }
    }

    // The Watch owns the durable outbox. Never remove an entry on transport success.
    func publish() {
        guard loaded, WCSession.isSupported(), WCSession.default.activationState == .activated else { return }
        let batch = pending.filter { !state.review.contains($0.token) }.prefix(20)
        let queue = Queue(scope: catalog?.scope ?? "", rows: Array(batch))
        do {
            let json = String(decoding: try JSONEncoder().encode(queue), as: UTF8.self)
            try WCSession.default.updateApplicationContext(["queue": json])
            problem = ""
        } catch {
            problem = "通信待ちです。後で同期してください。"
        }
    }

    // Live Apple Intelligence suggestion from the paired iPhone. Not part of the outbox:
    // it never persists, queues or retries, and the text is not stored.
    func suggest(_ text: String, completion: @escaping ([String: Any]) -> Void) -> Bool {
        guard WCSession.isSupported(), WCSession.default.activationState == .activated,
              WCSession.default.isReachable, let scope = catalog?.scope, !scope.isEmpty else { return false }
        WCSession.default.sendMessage(["classify": text, "scope": scope], replyHandler: { reply in
            DispatchQueue.main.async { completion(reply) }
        }, errorHandler: { _ in
            DispatchQueue.main.async { completion([:]) }
        })
        return true
    }

    func refresh() {
        load()
        guard loaded, WCSession.isSupported(), WCSession.default.activationState == .activated else { return }
        let context = WCSession.default.receivedApplicationContext
        var next = state
        if context["revoked"] as? Bool == true {
            next.catalog = nil
        } else if let json = context["catalog"] as? String,
                  let incoming = try? JSONDecoder().decode(Catalog.self, from: Data(json.utf8)),
                  !incoming.scope.isEmpty {
            // 同じ連携情報（発行時刻が同じ）の再受信では、選び直した記録を要確認へ戻さない。
            let fresh = incoming != state.catalog
            next.catalog = incoming
            if fresh {
                // iPhoneが判定した版と今の版が違う（選び直す前の古い一覧への応答）なら無視する。
                let revs = Dictionary((next.pending[incoming.scope] ?? []).map { ($0.token, $0.rev ?? 0) },
                                      uniquingKeysWith: { first, _ in first })
                let sameRev = { (token: String) in (incoming.revs[token] ?? 0) == (revs[token] ?? 0) }
                let ack = Set(incoming.acked.filter(sameRev))
                next.pending[incoming.scope]?.removeAll { ack.contains($0.token) }
                next.review.subtract(ack)
                let known = Set(next.pending[incoming.scope]?.map(\.token) ?? [])
                let flagged = known.intersection(incoming.review).filter(sameRev)
                next.review.formUnion(flagged)
                var reasons = next.reasons ?? [:]
                for token in ack { reasons.removeValue(forKey: token) }
                for token in flagged { if let value = incoming.reasons[token] { reasons[token] = value } }
                next.reasons = reasons.isEmpty ? nil : reasons
            }
        }
        let scope = next.catalog?.scope ?? ""
        let changed = next.review != state.review || next.catalog?.scope != catalog?.scope ||
            next.pending[scope]?.count != state.pending[scope]?.count || next.reasons != state.reasons
        guard next.catalog != catalog || changed else { return }
        do {
            try persist(next)
            if changed { publish() }
        } catch {
            problem = "連携情報を更新できません。再度同期してください。"
        }
    }

    func session(_ session: WCSession, activationDidCompleteWith activationState: WCSessionActivationState,
                 error: Error?) {
        DispatchQueue.main.async {
            self.refresh()
            self.publish()
        }
    }

    func session(_ session: WCSession, didReceiveApplicationContext applicationContext: [String: Any]) {
        DispatchQueue.main.async { self.refresh() }
    }
}

private struct DictRule {
    let keywords: [String]
    let categoryNames: [String]
    let breakdownNames: [String]
}

private let dictionaryRules: [DictRule] = [
    DictRule(
        keywords: ["焼肉", "焼き肉", "ラーメン", "寿司", "すし", "うどん", "そば", "パスタ", "カレー", "牛丼", "マック", "マクドナルド", "ランチ", "昼飯", "昼食", "朝飯", "朝食", "晩飯", "夕食", "夜飯", "外食", "居酒屋", "飲み会", "ファミレス", "レストラン", "定食"],
        categoryNames: ["食費", "外食"],
        breakdownNames: ["外食", "外食費", "ランチ", "昼食", "食事"]
    ),
    DictRule(
        keywords: ["スタバ", "スターバックス", "カフェ", "コーヒー", "珈琲", "ドトール", "タリーズ", "コメダ", "喫茶店", "喫茶", "ラテ"],
        categoryNames: ["食費", "外食"],
        breakdownNames: ["カフェ", "コーヒー", "喫茶", "外食"]
    ),
    DictRule(
        keywords: ["ローソン", "ファミマ", "ファミリーマート", "セブン", "セブンイレブン", "ミニストップ", "コンビニ", "弁当", "パン", "スイーツ"],
        categoryNames: ["食費"],
        breakdownNames: ["コンビニ", "軽食", "お菓子"]
    ),
    DictRule(
        keywords: ["スーパー", "イオン", "業務スーパー", "ライフ", "西友", "ヤオコー", "オーケー", "成城石井", "八百屋", "食材"],
        categoryNames: ["食費"],
        breakdownNames: ["食材", "スーパー", "自炊"]
    ),
    DictRule(
        keywords: ["電車", "地下鉄", "バス", "タクシー", "新幹線", "suica", "スイカ", "pasmo", "パスモ", "icoca", "イコカ", "ガソリン", "駐車場", "高速", "etc"],
        categoryNames: ["交通費", "交通"],
        breakdownNames: []
    ),
    DictRule(
        keywords: ["ドラッグストア", "薬局", "マツキヨ", "ウエルシア", "ツルハ", "ダイソー", "セリア", "キャンドゥ", "ホームセンター", "洗剤", "ティッシュ", "トイレットペーパー", "シャンプー", "日用品"],
        categoryNames: ["日用品", "生活用品"],
        breakdownNames: []
    ),
    DictRule(
        keywords: ["病院", "クリニック", "歯医者", "歯科", "処方箋", "調剤", "医療"],
        categoryNames: ["医療費", "医療"],
        breakdownNames: []
    ),
    DictRule(
        keywords: ["ユニクロ", "gu", "美容院", "美容室", "床屋", "散髪", "クリーニング"],
        categoryNames: ["衣服", "被服費", "美容", "衣服・美容"],
        breakdownNames: []
    ),
    DictRule(
        keywords: ["プレゼント", "お土産", "ご祝儀", "お年玉"],
        categoryNames: ["交際費"],
        breakdownNames: []
    ),
]

private func normalizeKeyword(_ value: String) -> String {
    value.precomposedStringWithCompatibilityMapping
        .trimmingCharacters(in: .whitespacesAndNewlines)
        .lowercased()
}

private func longestMatches<T>(_ text: String, items: [T], name: (T) -> String) -> [T] {
    let pairs = items.compactMap { item -> (T, String)? in
        let key = normalizeKeyword(name(item))
        guard !key.isEmpty, text.contains(key) else { return nil }
        return (item, key)
    }
    guard let maxLen = pairs.map(\.1.count).max() else { return [] }
    return pairs.filter { $0.1.count == maxLen }.map(\.0)
}

private struct Draft {
    let token: String
    let scope, account, date: String
    var amount: Int
    var category: Category?
    var breakdown: Breakdown?
    var store: StoreOption?
    var newStoreName: String?
    var replacing = false
    var rev = 0
    // 発話に名前がそのまま含まれていた項目。AIの推測で上書きしない。
    var literal: Set<String> = []

    init(amount: Int, catalog: Catalog) {
        token = "watch-" + UUID().uuidString
        self.amount = amount
        scope = catalog.scope
        account = catalog.account
        let formatter = DateFormatter()
        formatter.locale = Locale(identifier: "en_US_POSIX")
        formatter.calendar = Calendar(identifier: .gregorian)
        formatter.dateFormat = "yyyy-MM-dd"
        date = formatter.string(from: Date())
    }

    // 要確認の記録を同じIDのまま選び直す。今のマスタに無い項目は未選択に戻す。
    init(repick entry: Entry, catalog: Catalog) {
        token = entry.token
        amount = entry.amount
        scope = catalog.scope
        account = catalog.account
        date = entry.date
        category = catalog.categories.first { $0 == entry.category }
        if let cat = category, let bd = entry.breakdown {
            breakdown = catalog.breakdowns.first { $0 == bd && $0.categoryId == cat.id }
        }
        if let st = entry.store { store = catalog.stores.first { $0 == st } }
        newStoreName = entry.newStoreName
        replacing = true
        rev = min((entry.rev ?? 0) + 1, revMax)
    }

    init?(_ input: String, _ catalog: Catalog) {
        let text = input.precomposedStringWithCompatibilityMapping
            .trimmingCharacters(in: .whitespacesAndNewlines)
        let pattern = #"^([^\d]*?)([1-9]\d{0,2}(?:,\d{3})+|[1-9]\d*)\s*円([^\d]*?)。?$"#
        guard text.count <= 160, let regex = try? NSRegularExpression(pattern: pattern),
              let match = regex.firstMatch(in: text, range: NSRange(text.startIndex..., in: text)) else { return nil }
        func part(_ i: Int) -> String {
            (text as NSString).substring(with: match.range(at: i)).trimmingCharacters(in: .whitespaces)
        }
        guard let value = Int(part(2).replacingOccurrences(of: ",", with: "")),
              (1...100_000_000).contains(value), part(1).isEmpty || part(3).isEmpty else { return nil }
        var hint = part(1).isEmpty ? part(3) : part(1)
        if !part(1).isEmpty && hint.hasSuffix("で") { hint.removeLast() }
        guard hint.range(of: #"[^ぁ-んァ-ヶー一-龯々・a-zA-Z\s]|[零〇一二三四五六七八九十百千万億円約]|マイナス|まいなす|およそ|だいたい|大体|くらい|ぐらい|ほど|前後|程度|オフ|off|引き|割引|値引|以上|以下|未満"#,
                         options: [.regularExpression, .caseInsensitive]) == nil else { return nil }

        let normalized = normalizeKeyword(hint)
        let options = catalog.categories
        var matchedStore: StoreOption?
        var matchedNewStoreName: String?
        var matchedRecentStoreCatId: String?
        var matchedCategory: Category?
        var matchedBreakdown: Breakdown?
        var literalFields: Set<String> = []

        if !normalized.isEmpty {
            let storeHits = longestMatches(normalized, items: catalog.stores, name: \.name)
            if storeHits.count == 1 {
                matchedStore = storeHits.first
                literalFields.insert("store")
            } else if let recentMap = catalog.recentStoresByCategory {
                var recentByKey: [String: (name: String, catIds: Set<String>)] = [:]
                for (catId, names) in recentMap {
                    for rawName in names {
                        guard let name = validStoreName(rawName) else { continue }
                        let key = normalizeKeyword(name)
                        guard !key.isEmpty else { continue }
                        if var existing = recentByKey[key] {
                            existing.catIds.insert(catId)
                            recentByKey[key] = existing
                        } else {
                            recentByKey[key] = (name: name, catIds: [catId])
                        }
                    }
                }
                let recentHits = longestMatches(normalized, items: Array(recentByKey.values), name: \.name)
                if recentHits.count == 1, let hit = recentHits.first, let choice = storeChoice(hit.name, catalog) {
                    matchedStore = choice.store
                    matchedNewStoreName = choice.newName
                    if hit.catIds.count == 1 { matchedRecentStoreCatId = hit.catIds.first }
                    literalFields.insert("store")
                }
            }

            let exactCat = options.filter { normalizeKeyword($0.name) == normalized }
            if exactCat.count == 1 {
                matchedCategory = exactCat.first
            } else {
                let partialCat = longestMatches(normalized, items: options, name: \.name)
                if partialCat.count == 1 { matchedCategory = partialCat.first }
            }
            if matchedCategory != nil { literalFields.insert("category") }

            let validCatIds = Set(options.map(\.id))
            let validBreakdowns = catalog.breakdowns.filter { validCatIds.contains($0.categoryId) }
            let breakdownHits = longestMatches(normalized, items: validBreakdowns, name: \.name)

            var matchedRule: DictRule?
            var bestLen = 0
            for rule in dictionaryRules {
                for kw in rule.keywords {
                    let k = normalizeKeyword(kw)
                    if normalized.contains(k) && k.count > bestLen {
                        bestLen = k.count
                        matchedRule = rule
                    }
                }
            }

            if matchedCategory == nil && !breakdownHits.isEmpty {
                let parentIds = Set(breakdownHits.map(\.categoryId))
                if parentIds.count == 1, let onlyId = parentIds.first {
                    matchedCategory = options.first { $0.id == onlyId }
                }
            }
            if matchedCategory == nil, let storeCatId = matchedStore?.categoryId ?? matchedRecentStoreCatId {
                matchedCategory = options.first { $0.id == storeCatId }
            }
            if matchedCategory == nil, let rule = matchedRule {
                for name in rule.categoryNames {
                    let hits = options.filter { normalizeKeyword($0.name) == normalizeKeyword(name) }
                    if hits.count == 1 { matchedCategory = hits.first; break }
                }
            }

            if let resolvedCat = matchedCategory {
                let catBreakdowns = validBreakdowns.filter { $0.categoryId == resolvedCat.id }
                let directHits = breakdownHits.filter { $0.categoryId == resolvedCat.id }
                if directHits.count == 1 {
                    matchedBreakdown = directHits.first
                    literalFields.insert("breakdown")
                } else if let rule = matchedRule {
                    for name in rule.breakdownNames {
                        let hits = catBreakdowns.filter { normalizeKeyword($0.name) == normalizeKeyword(name) }
                        if hits.count == 1 { matchedBreakdown = hits.first; break }
                    }
                }
            }
        }

        self.init(amount: value, catalog: catalog)
        category = matchedCategory
        breakdown = matchedBreakdown
        store = matchedStore
        newStoreName = matchedStore == nil ? matchedNewStoreName : nil
        literal = literalFields
    }
}

private func reasonText(_ code: String?) -> String {
    switch code {
    case "conflict": return "iPhoneで記録が変更・削除されました"
    case "account": return "口座が変更されました"
    case "category": return "カテゴリが変更・削除されました"
    case "breakdown": return "内訳が変更・削除されました"
    case "store": return "店舗が変更・削除されました"
    default: return "登録先が変わりました"
    }
}

// 数字キー。音声・手書きに切り替わらない専用入力。
private struct AmountPad: View {
    let title: String
    let onNext: (Int) -> Void
    @State private var digits: String

    init(title: String, initial: Int?, onNext: @escaping (Int) -> Void) {
        self.title = title
        self.onNext = onNext
        _digits = State(initialValue: initial.map(String.init) ?? "")
    }

    private var value: Int? {
        Int(digits).flatMap { (1...100_000_000).contains($0) ? $0 : nil }
    }

    // シート内の実測高さ（GeometryReader）＋下部セーフエリア活用で、隙間なく1画面にフィットさせる。
    var body: some View {
        GeometryReader { geo in
            let spacing: CGFloat = 3
            let headerHeight: CGFloat = 24
            let bottomPad: CGFloat = 6
            let keyHeight = max(24, floor((geo.size.height - headerHeight - bottomPad - spacing * 4) / 4))
            VStack(spacing: spacing) {
                Text("¥\((Int(digits) ?? 0).formatted(.number.locale(Locale(identifier: "ja_JP"))))")
                    .font(.headline).monospacedDigit().lineLimit(1).minimumScaleFactor(0.6)
                    .frame(maxWidth: .infinity, minHeight: headerHeight, maxHeight: headerHeight)
                    .accessibilityLabel("\(title) 金額 \(Int(digits) ?? 0)円")
                LazyVGrid(columns: Array(repeating: GridItem(.flexible(), spacing: spacing), count: 3), spacing: spacing) {
                    ForEach(["1", "2", "3", "4", "5", "6", "7", "8", "9"], id: \.self) { key($0, height: keyHeight) }
                    Button {
                        if !digits.isEmpty { digits.removeLast() }
                    } label: {
                        Image(systemName: "delete.left").font(.body)
                    }
                    .buttonStyle(PadKey(height: keyHeight))
                    .accessibilityLabel("1文字消す")
                    key("0", height: keyHeight)
                    Button {
                        if let value { onNext(value) }
                    } label: {
                        Text("次へ").font(.callout.bold()).foregroundStyle(.black).minimumScaleFactor(0.75)
                    }
                    .buttonStyle(PadKey(height: keyHeight, fill: .cyan))
                    .disabled(value == nil)
                    .opacity(value == nil ? 0.4 : 1)
                }
            }
            .padding(.horizontal, 2)
            .padding(.bottom, bottomPad)
            .frame(width: geo.size.width, height: geo.size.height, alignment: .bottom)
        }
        .ignoresSafeArea(edges: .bottom)
    }

    private func key(_ digit: String, height: CGFloat) -> some View {
        Button {
            guard digits.count < 9, !(digits.isEmpty && digit == "0") else { return }
            digits += digit
        } label: {
            Text(digit).font(.title3.bold()).monospacedDigit().minimumScaleFactor(0.7)
        }
        .buttonStyle(PadKey(height: height))
    }
}

// 確認画面の行の高さを画面の高さから決める（40mm 197pt 〜 49mm 251pt）。
// 固定部分（上バー・見出し・金額・推測の出どころ・間隔）を除いて4行で割り、1画面に収めやすくする。
private enum ScreenFit {
    static let height = WKInterfaceDevice.current().screenBounds.height
    static let row: CGFloat = min(34, max(26, (height - 132) / 4))
}

private struct PadKey: ButtonStyle {
    var height: CGFloat
    var fill: Color = Color.white.opacity(0.2)

    func makeBody(configuration: Configuration) -> some View {
        configuration.label
            .frame(maxWidth: .infinity, minHeight: height, maxHeight: height)
            .background(fill.opacity(configuration.isPressed ? 0.5 : 1), in: RoundedRectangle(cornerRadius: 10))
            .contentShape(Rectangle())
    }
}

// 確認画面の行。標準ボタンより低く、1画面に収まりやすくする。
private struct CompactRow: ButtonStyle {
    var fill: Color = Color.white.opacity(0.15)
    var text: Color = .white

    func makeBody(configuration: Configuration) -> some View {
        configuration.label
            .font(.footnote).lineLimit(1).minimumScaleFactor(0.8)
            .foregroundStyle(text)
            .padding(.horizontal, 8)
            .frame(maxWidth: .infinity, minHeight: ScreenFit.row, maxHeight: ScreenFit.row)
            .background(fill.opacity(configuration.isPressed ? 0.5 : 1), in: RoundedRectangle(cornerRadius: 8))
            .contentShape(Rectangle())
    }
}

// 手入力: 金額 → カテゴリ → 内訳（無ければ飛ばす）→ 店舗（新規入力可）。
private struct ManualFlow: View {
    let catalog: Catalog
    let onDone: (Draft) -> Void
    @State private var amount: Int?
    @State private var category: Category?
    @State private var breakdownDone = false
    @State private var breakdown: Breakdown?
    @State private var storeError = ""

    private func breakdowns(_ cat: Category) -> [Breakdown] {
        catalog.breakdowns.filter { $0.categoryId == cat.id }
    }

    private func finish(_ store: StoreOption?, _ newName: String?) {
        guard let amount, let category else { return }
        var draft = Draft(amount: amount, catalog: catalog)
        draft.category = category
        draft.breakdown = breakdown
        draft.store = store
        draft.newStoreName = newName
        onDone(draft)
    }

    var body: some View {
        if amount == nil {
            AmountPad(title: "手入力 1/4 金額", initial: nil) { amount = $0 }
        } else if let cat = category {
            if !breakdownDone {
                List {
                    Button("‹ 戻る") { category = nil }.foregroundStyle(.cyan)
                    Text("手入力 3/4 内訳").font(.caption2).foregroundStyle(.secondary)
                    Button("なし") { breakdown = nil; breakdownDone = true }.foregroundStyle(.secondary)
                    ForEach(breakdowns(cat), id: \.id) { bd in
                        Button(bd.name) { breakdown = bd; breakdownDone = true }
                    }
                }
            } else {
                List {
                    Button("‹ 戻る") {
                        if breakdowns(cat).isEmpty { category = nil } else { breakdownDone = false }
                    }.foregroundStyle(.cyan)
                    Text("手入力 4/4 店舗").font(.caption2).foregroundStyle(.secondary)
                    TextFieldLink(prompt: Text("店舗名（\(storeNameMax)文字以内）")) {
                        Label("新しい店舗を入力", systemImage: "plus").foregroundStyle(.cyan)
                    } onSubmit: { raw in
                        guard !raw.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty else { return }
                        if let choice = storeChoice(raw, catalog) {
                            storeError = ""
                            finish(choice.store, choice.newName)
                        } else {
                            storeError = "店舗名を確認してください（\(storeNameMax)文字以内、一部の絵文字は使えません）"
                        }
                    }
                    if !storeError.isEmpty { Text(storeError).font(.caption2).foregroundStyle(.yellow) }
                    Button("なし") { finish(nil, nil) }.foregroundStyle(.secondary)
                    ForEach(storeCandidates(for: cat, in: catalog), id: \.self) { name in
                        Button(name) {
                            if let choice = storeChoice(name, catalog) {
                                finish(choice.store, choice.newName)
                            }
                        }
                    }
                }
            }
        } else {
            List {
                Button("‹ 戻る") { amount = nil }.foregroundStyle(.cyan)
                Text("手入力 2/4 カテゴリ").font(.caption2).foregroundStyle(.secondary)
                ForEach(catalog.categories, id: \.id) { cat in
                    Button(cat.name) {
                        category = cat
                        breakdown = nil
                        breakdownDone = breakdowns(cat).isEmpty
                    }
                }
            }
        }
    }
}

private struct ExpenseView: View {
    @ObservedObject var store: WatchStore
    @Environment(\.scenePhase) private var phase
    @State private var draft: Draft?
    @State private var choosingCategory = false
    @State private var choosingBreakdown = false
    @State private var choosingStore = false
    @State private var editingAmount = false
    @State private var manualEntry = false
    @State private var notice = ""
    @State private var storeError = ""
    @State private var showingQueue = false
    @State private var confirmingPurge = false
    @State private var aiToken: String?
    @State private var touched: Set<String> = []
    @State private var guessNote = ""

    private func resetTransient() {
        draft = nil
        aiToken = nil
        guessNote = ""
        choosingCategory = false
        choosingBreakdown = false
        choosingStore = false
        editingAmount = false
        manualEntry = false
        storeError = ""
        notice = ""
    }

    var body: some View {
        ScrollView {
            VStack(spacing: 8) {
                if !store.problem.isEmpty { Text(store.problem).font(.caption) }
                if let catalog = store.catalog, !catalog.categories.isEmpty {
                    if let item = draft {
                        confirm(item, catalog)
                    } else {
                        home(catalog)
                    }
                } else {
                    Text("iPhoneでNANBOを開いて口座とカテゴリを連携してください。")
                    Button("連携を確認") { store.refresh(); store.publish() }
                    if !store.previous.isEmpty {
                        Button("以前の記録 \(store.previous.count)件") { showingQueue = true }
                    }
                }
            }.multilineTextAlignment(.center)
        }
        .sheet(isPresented: $showingQueue) { queue }
        .privacySensitive()
        .onAppear { applySiriInput() }
        .onChange(of: store.siriInput) { _ in applySiriInput() }
        .onChange(of: store.catalog?.scope) { _ in
            store.clearSiriInput()
            resetTransient()
            showingQueue = false
        }
        .onChange(of: phase) { value in
            if value == .active {
                store.refresh()
                store.publish()
                applySiriInput()
            }
            if value == .background {
                store.clearSiriInput()
                resetTransient()
            }
        }
    }

    private func applySiriInput() {
        guard let raw = store.consumeSiriInput() else { return }
        guard let catalog = store.catalog, !catalog.categories.isEmpty else { return }
        resetTransient()
        showingQueue = false
        let numeric = raw.range(of: #"^[0-9０-９,，]+$"#, options: .regularExpression) != nil
        draft = Draft(numeric ? raw + "円" : raw, catalog)
        notice = draft == nil ? "金額を一つ伝えてください（例: ローソンで800円）" : ""
        touched = draft?.literal ?? []
        aiToken = nil
        guessNote = ""
        // 数字だけの入力は推測材料がないので問い合わせない。
        if let item = draft, !numeric {
            let token = item.token
            if store.suggest(raw, completion: { reply in
                applySuggestion(reply, token: token, catalog: catalog)
            }) {
                aiToken = token
                // 初回はモデルの読み込みで時間がかかるため、長めに待つ。
                DispatchQueue.main.asyncAfter(deadline: .now() + 10) {
                    if aiToken == token {
                        aiToken = nil
                        guessNote = "AIの応答なし（名前の一致で推測）"
                    }
                }
            } else {
                guessNote = "iPhone未接続（名前の一致で推測）"
            }
        }
    }

    @ViewBuilder
    private func home(_ catalog: Catalog) -> some View {
        HStack(spacing: 8) {
            Image("NanboMark")
                .resizable()
                .scaledToFill()
                .frame(width: 34, height: 34)
                .clipShape(Circle())
            Text("NANBO")
                .font(.headline.bold())
        }
        .padding(.top, 2)
        .accessibilityElement(children: .combine)
        if !notice.isEmpty { Text(notice).font(.caption) }
        Button {
            notice = ""
            manualEntry = true
        } label: {
            Label("手入力", systemImage: "plus.circle.fill")
                .font(.body.bold())
                .frame(maxWidth: .infinity)
                .padding(.vertical, 6)
        }
        .tint(.cyan)
        .sheet(isPresented: $manualEntry) {
            ManualFlow(catalog: catalog) { result in
                touched = ["category", "breakdown", "store"]
                aiToken = nil
                guessNote = ""
                draft = result
                manualEntry = false
            }
        }
        if store.waitingCount > 0 {
            Button("同期待ち \(store.waitingCount)件") { showingQueue = true }.font(.caption)
        }
        if !store.currentReview.isEmpty {
            Button("要確認 \(store.currentReview.count)件") { showingQueue = true }
                .font(.caption).foregroundStyle(.yellow)
        }
        if !store.previous.isEmpty {
            Button("以前の記録 \(store.previous.count)件") { showingQueue = true }.font(.caption)
        }
        // アプリ内からSiriを直接起動するAPIは無いため、ボタンに見えないテキストヒントとして表示する。
        VStack(spacing: 4) {
            Divider()
            HStack(spacing: 4) {
                Image(systemName: "waveform").font(.caption2).foregroundStyle(.secondary)
                Text("Siriに「なんぼで家計簿」")
                    .font(.caption2)
                    .foregroundStyle(.secondary)
                    .lineLimit(1)
                    .minimumScaleFactor(0.8)
            }
        }
        .padding(.top, 2)
        .allowsHitTesting(false)
    }

    @ViewBuilder
    private func confirm(_ item: Draft, _ catalog: Catalog) -> some View {
        // どのWatchでも保存まで1画面に収まりやすいよう、行の高さを画面に合わせて詰める（ScreenFit）。
        VStack(spacing: 4) {
            Text("\(item.account) · \(item.date.suffix(5).replacingOccurrences(of: "-", with: "/"))")
                .font(.caption2).foregroundStyle(.secondary).lineLimit(1)
            Button { editingAmount = true } label: {
                HStack(spacing: 4) {
                    price(item.amount)
                    Image(systemName: "pencil").font(.caption).foregroundStyle(.cyan)
                }
            }
            .buttonStyle(.plain)
            .accessibilityLabel("金額 \(item.amount)円、タップで修正")
            .sheet(isPresented: $editingAmount) {
                AmountPad(title: "金額を修正", initial: item.amount) { value in
                    draft?.amount = value
                    editingAmount = false
                }
            }
            if aiToken == item.token {
                Text("AIで推測中…").font(.caption2).foregroundStyle(.secondary)
            } else if !guessNote.isEmpty {
                Text(guessNote).font(.caption2).foregroundStyle(.secondary).lineLimit(1).minimumScaleFactor(0.8)
            }
            Button(item.category?.name ?? "カテゴリを選択") { choosingCategory = true }
                .buttonStyle(CompactRow())
                .sheet(isPresented: $choosingCategory) {
                    List(catalog.categories, id: \.id) { category in
                        Button(category.name) {
                            touched.insert("category")
                            draft?.category = category
                            if draft?.breakdown?.categoryId != category.id {
                                draft?.breakdown = nil
                            }
                            choosingCategory = false
                        }
                    }
                }
            if let cat = item.category {
                let catBreakdowns = catalog.breakdowns.filter { $0.categoryId == cat.id }
                if !catBreakdowns.isEmpty {
                    Button("内訳: \(item.breakdown?.name ?? "なし")") { choosingBreakdown = true }
                        .buttonStyle(CompactRow())
                        .sheet(isPresented: $choosingBreakdown) {
                            List {
                                Button("なし") {
                                    touched.formUnion(["category", "breakdown"])
                                    draft?.breakdown = nil
                                    choosingBreakdown = false
                                }
                                ForEach(catBreakdowns, id: \.id) { bd in
                                    Button(bd.name) {
                                        touched.formUnion(["category", "breakdown"])
                                        draft?.breakdown = bd
                                        choosingBreakdown = false
                                    }
                                }
                            }
                        }
                }
            }
            Button(storeLabel(item)) { storeError = ""; choosingStore = true }
                .buttonStyle(CompactRow())
                .sheet(isPresented: $choosingStore) {
                    List {
                        TextFieldLink(prompt: Text("店舗名（\(storeNameMax)文字以内）")) {
                            Label("新しい店舗を入力", systemImage: "plus").foregroundStyle(.cyan)
                        } onSubmit: { raw in
                            guard !raw.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty else { return }
                            if let choice = storeChoice(raw, catalog) {
                                touched.insert("store")
                                draft?.store = choice.store
                                draft?.newStoreName = choice.newName
                                choosingStore = false
                            } else {
                                storeError = "店舗名を確認してください（\(storeNameMax)文字以内、一部の絵文字は使えません）"
                            }
                        }
                        if !storeError.isEmpty { Text(storeError).font(.caption2).foregroundStyle(.yellow) }
                        Button("なし") {
                            touched.insert("store")
                            draft?.store = nil
                            draft?.newStoreName = nil
                            choosingStore = false
                        }
                        ForEach(storeCandidates(for: item.category, in: catalog), id: \.self) { name in
                            Button(name) {
                                if let choice = storeChoice(name, catalog) {
                                    touched.insert("store")
                                    draft?.store = choice.store
                                    draft?.newStoreName = choice.newName
                                    choosingStore = false
                                }
                            }
                        }
                    }
                }
            HStack(spacing: 4) {
                Button("取消") { draft = nil; aiToken = nil; guessNote = "" }
                    .buttonStyle(CompactRow())
                Button("保存") {
                    guard draft?.token == item.token, let category = item.category else { return }
                    let row = Entry(token: item.token, date: item.date, account: item.account,
                                    amount: item.amount, category: category,
                                    breakdown: item.breakdown, store: item.store,
                                    newStoreName: item.store == nil ? item.newStoreName : nil,
                                    rev: item.rev == 0 ? nil : item.rev)
                    if store.save(row, scope: item.scope, replacing: item.replacing) {
                        draft = nil
                        aiToken = nil
                        guessNote = ""
                        notice = item.replacing ? "選び直して保存しました" : "Watchに保存しました"
                    }
                }
                .buttonStyle(CompactRow(fill: .cyan, text: .black))
                .disabled(item.category == nil)
                .opacity(item.category == nil ? 0.4 : 1)
            }
        }
    }

    private var queue: some View {
        List {
            Text("iPhoneでNANBOを開くと同期します。左スワイプでも削除できます（同期済みの分はiPhoneに残ります）。")
                .font(.caption)
            if !store.currentReview.isEmpty {
                Section("要確認") {
                    ForEach(store.currentReview) { row in
                        VStack(alignment: .leading, spacing: 4) {
                            Text(reasonText(store.reason(row.token))).font(.caption2).foregroundStyle(.yellow)
                            queueRow(row)
                            HStack(spacing: 6) {
                                if store.reason(row.token) != "conflict", let catalog = store.catalog {
                                    pill("選び直す", color: .cyan) {
                                        showingQueue = false
                                        touched = []
                                        aiToken = nil
                                        guessNote = ""
                                        notice = ""
                                        draft = Draft(repick: row, catalog: catalog)
                                    }
                                }
                                pill("削除", color: .red) { store.delete(token: row.token) }
                            }
                        }
                        .swipeActions(edge: .trailing, allowsFullSwipe: false) {
                            Button("削除", role: .destructive) { store.delete(token: row.token) }
                        }
                    }
                }
            }
            if !store.waiting.isEmpty {
                Section("同期待ち") {
                    ForEach(store.waiting) { row in
                        queueRow(row)
                            .swipeActions(edge: .trailing, allowsFullSwipe: false) {
                                Button("削除", role: .destructive) { store.delete(token: row.token) }
                            }
                    }
                }
            }
            if !store.previous.isEmpty {
                // 別の人・別の世帯の記録の可能性があるため、内容は表示せず件数とまとめて削除だけにする。
                Section("以前の記録") {
                    Text("\(store.previous.count)件（内容は非表示）").font(.caption)
                    Text("以前の世帯・ログイン時の記録です。今の連携先には登録しません。").font(.caption2)
                    Button("まとめて削除", role: .destructive) { confirmingPurge = true }
                        .confirmationDialog("以前の記録 \(store.previous.count)件を削除しますか？",
                                            isPresented: $confirmingPurge, titleVisibility: .visible) {
                            Button("削除", role: .destructive) { store.deletePrevious() }
                            Button("キャンセル", role: .cancel) {}
                        }
                }
            }
            Button("再送") { store.publish() }
        }
    }

    private func pill(_ title: String, color: Color, action: @escaping () -> Void) -> some View {
        Button(action: action) {
            Text(title).font(.caption2.bold())
                .padding(.horizontal, 8).padding(.vertical, 4)
                .background(color, in: Capsule())
                .foregroundStyle(color == .cyan ? Color.black : Color.white)
        }
        .buttonStyle(.borderless)
    }

    // AI推測は手動で選んだ項目を上書きしない。IDはWatchのマスタで再検証する。
    // lib/watchSuggestion.ts（mergeWatchSuggestion）と同じ規則。
    private func applySuggestion(_ reply: [String: Any], token: String, catalog: Catalog) {
        guard aiToken == token, var next = draft, next.token == token else { return }
        aiToken = nil
        guard reply["available"] as? Bool == true else {
            guessNote = "AIを使えません（名前の一致で推測）"
            return
        }
        // 店舗はAIでは推測しない（名前の一致だけで決める）。
        let category = (reply["categoryId"] as? String).flatMap { id in catalog.categories.first { $0.id == id } }
        guessNote = category == nil ? "AI: 当てはまる候補なし" : "AIで推測"
        let breakdown = (reply["breakdownId"] as? String).flatMap { id in catalog.breakdowns.first { $0.id == id } }
        let categoryLocked = touched.contains("category") || touched.contains("breakdown")
        if !categoryLocked, let category, category != next.category {
            next.category = category
            next.breakdown = nil
        }
        if !touched.contains("breakdown"), let breakdown, breakdown.categoryId == next.category?.id {
            next.breakdown = breakdown
        }
        draft = next
    }

    private func storeLabel(_ item: Draft) -> String {
        if let st = item.store { return "店舗: \(st.name)" }
        if let name = item.newStoreName { return "店舗: \(name)（新規）" }
        return "店舗: なし"
    }

    @ViewBuilder
    private func queueRow(_ row: Entry) -> some View {
        VStack(alignment: .leading, spacing: 2) {
            Text(row.date).font(.caption2).foregroundStyle(.secondary)
            Text(rowLabel(row)).font(.caption)
            Text("¥\(row.amount.formatted())").monospacedDigit()
        }
    }

    private func rowLabel(_ row: Entry) -> String {
        var parts = [row.category.name]
        if let bd = row.breakdown?.name, !bd.isEmpty { parts.append(bd) }
        if let st = row.store?.name, !st.isEmpty { parts.append(st) }
        if let name = row.newStoreName, !name.isEmpty { parts.append(name + "（新規）") }
        return parts.joined(separator: " · ")
    }

    private func price(_ amount: Int) -> some View {
        Text("¥\(amount.formatted(.number.locale(Locale(identifier: "ja_JP"))))")
            .font(.title3.bold()).monospacedDigit().lineLimit(1).minimumScaleFactor(0.65)
    }
}
