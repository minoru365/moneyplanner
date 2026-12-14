import Foundation

#if canImport(FoundationModels)
import FoundationModels
#endif

// iPhone側のApple Intelligence（オンデバイス）でWatchの発話を分類する。
// 発話は保存・記録しない。返すのは直近にWatchへ連携したマスタのIDだけ。
// 小さなモデルでも迷わないよう、記号ではなく名前で選ばせ、店舗は推測しない
// （固有名詞の推測は誤りやすいため、店舗はWatchの名前一致だけで決める）。
private struct PublishedCatalog: Decodable {
    struct Item: Decodable {
        let id: String
        let name: String
        let categoryId: String?
    }
    let scope: String
    let categories: [Item]
    let breakdowns: [Item]?
}

@objc(NanboWatchAI)
public final class NanboWatchAI: NSObject {
    // lib/watchSession.ts の WATCH_CATALOG_LIMITS と揃える。
    static let maxCategories = 50
    static let maxBreakdowns = 150

    @objc(classifyText:scope:catalog:reply:)
    public static func classify(text: String, scope: String, catalog: String,
                                reply: @escaping (NSDictionary) -> Void) {
        let unavailable: NSDictionary = ["available": false]
        let trimmed = text.trimmingCharacters(in: .whitespacesAndNewlines)
        guard !trimmed.isEmpty, trimmed.count <= 160, !scope.isEmpty,
              let decoded = try? JSONDecoder().decode(PublishedCatalog.self, from: Data(catalog.utf8)),
              decoded.scope == scope, !decoded.categories.isEmpty else {
            reply(unavailable)
            return
        }

        #if canImport(FoundationModels)
        if #available(iOS 26.0, *) {
            guard case .available = SystemLanguageModel.default.availability else {
                reply(unavailable)
                return
            }
            Task {
                let result = await run(trimmed, decoded)
                reply(result ?? unavailable)
            }
            return
        }
        #endif

        reply(unavailable)
    }

    private static func clip(_ name: String) -> String {
        String(name.replacingOccurrences(of: "\n", with: " ")
            .replacingOccurrences(of: "|", with: " ").prefix(20))
    }

    private static func normalize(_ value: String) -> String {
        var text = value.precomposedStringWithCompatibilityMapping
        for mark in ["「", "」", "\"", "'", "『", "』", "。", "*"] {
            text = text.replacingOccurrences(of: mark, with: "")
        }
        return text.trimmingCharacters(in: .whitespacesAndNewlines).lowercased()
    }

    #if canImport(FoundationModels)
    @available(iOS 26.0, *)
    private static func run(_ text: String, _ catalog: PublishedCatalog) async -> NSDictionary? {
        let categories = Array(catalog.categories.prefix(maxCategories))
        let ids = Set(categories.map(\.id))
        let breakdowns = Array((catalog.breakdowns ?? [])
            .filter { ids.contains($0.categoryId ?? "") }
            .prefix(maxBreakdowns))

        // 金額は分類の手がかりにならず、モデルを迷わせるので外す。
        let utterance = text.replacingOccurrences(of: #"[0-9０-９,，]+\s*円?"#, with: " ",
                                                  options: .regularExpression)
            .trimmingCharacters(in: .whitespacesAndNewlines)
        guard !utterance.isEmpty else { return nil }

        let lines = categories.map { cat -> String in
            let names = breakdowns.filter { $0.categoryId == cat.id }.map { clip($0.name) }
            return names.isEmpty ? "- \(clip(cat.name))" : "- \(clip(cat.name))（\(names.joined(separator: "、"))）"
        }.joined(separator: "\n")

        let instructions = """
        あなたは日本の家計簿アプリで、支出を分類する係です。
        発話（何にお金を使ったか）を読み、候補の中から最も合うカテゴリを1つ選び、
        そのカテゴリの括弧内にある内訳から最も合うものを1つ選びます。
        名前は候補の表記どおりに書き写します。
        括弧内に直接当てはまる内訳が無いときは、近いものを無理に選ばず必ず「なし」と書きます。
        どのカテゴリにも当てはまらないときは「なし|なし」と書きます。
        出力は「カテゴリ名|内訳名」の1行だけで、説明は書きません。
        例: 候補「- 食費（食料品、外食、カフェ）」「- 日用品」、発話「焼肉」→ 食費|外食
        例: 候補「- 食費（食料品、カフェ）」「- 日用品」、発話「昼飯」→ 食費|なし
        例: 候補「- 食費（食料品、外食、カフェ）」、発話「スーパーで野菜」→ 食費|食料品
        例: 候補「- 食費（食料品、外食、カフェ）」「- 日用品」、発話「洗剤」→ 日用品|なし
        """
        let prompt = """
        候補:
        \(lines)

        発話: \(utterance)
        """

        do {
            let session = LanguageModelSession(instructions: instructions)
            let response = try await session.respond(to: prompt, options: GenerationOptions(sampling: .greedy))
            return resolve(response.content, categories: categories, breakdowns: breakdowns)
        } catch {
            return nil
        }
    }
    #endif

    // 名前を元のIDへ戻し、内訳とカテゴリの整合を取る。lib/watchSuggestion.ts と同じ規則。
    private static func resolve(_ raw: String, categories: [PublishedCatalog.Item],
                                breakdowns: [PublishedCatalog.Item]) -> NSDictionary? {
        guard let line = raw.split(whereSeparator: \.isNewline)
            .map({ $0.trimmingCharacters(in: .whitespaces) })
            .first(where: { $0.contains("|") || $0.contains("｜") }) else { return nil }
        let parts = line.replacingOccurrences(of: "｜", with: "|")
            .split(separator: "|", maxSplits: 1, omittingEmptySubsequences: false)
            .map { normalize(String($0)) }
        guard parts.count == 2 else { return nil }

        func pick(_ answer: String, _ items: [PublishedCatalog.Item]) -> PublishedCatalog.Item? {
            guard !answer.isEmpty, answer != "なし" else { return nil }
            let exact = items.filter { normalize(clip($0.name)) == answer }
            if let first = exact.first { return first }
            let partial = items.filter {
                let name = normalize(clip($0.name))
                return !name.isEmpty && (answer.contains(name) || name.contains(answer))
            }
            return partial.count == 1 ? partial.first : nil
        }
        // モデルは動いたが当てはまる候補が無かった。Watchには「該当なし」と伝える。
        guard let category = pick(parts[0], categories) else {
            return NSDictionary(dictionary: ["available": true])
        }
        let breakdown = pick(parts[1], breakdowns.filter { $0.categoryId == category.id })
        let result: NSMutableDictionary = ["available": true, "categoryId": category.id]
        if let breakdown { result["breakdownId"] = breakdown.id }
        return result
    }
}
