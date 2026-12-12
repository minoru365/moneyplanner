import Foundation

#if canImport(FoundationModels)
import FoundationModels
#endif

// iPhone側のApple Intelligence（オンデバイス）でWatchの発話を分類する。
// 発話は保存・記録しない。返すのは直近にWatchへ連携したマスタのIDだけ。
private struct PublishedCatalog: Decodable {
    struct Item: Decodable {
        let id: String
        let name: String
        let categoryId: String?
    }
    let scope: String
    let categories: [Item]
    let breakdowns: [Item]?
    let stores: [Item]?
}

private struct AliasedResult: Decodable {
    let category: String?
    let breakdown: String?
    let store: String?
}

@objc(NanboWatchAI)
public final class NanboWatchAI: NSObject {
    static let maxCategories = 40
    static let maxBreakdowns = 120
    static let maxStores = 120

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
        String(name.replacingOccurrences(of: "\n", with: " ").prefix(30))
    }

    #if canImport(FoundationModels)
    @available(iOS 26.0, *)
    private static func run(_ text: String, _ catalog: PublishedCatalog) async -> NSDictionary? {
        let categories = Array(catalog.categories.prefix(maxCategories))
        let categoryAlias = Dictionary(uniqueKeysWithValues: categories.enumerated().map { ($1.id, "c\($0 + 1)") })
        let breakdowns = Array((catalog.breakdowns ?? [])
            .filter { categoryAlias[$0.categoryId ?? ""] != nil }
            .prefix(maxBreakdowns))
        let stores = Array((catalog.stores ?? []).prefix(maxStores))

        let categoriesText = categories.enumerated()
            .map { "c\($0 + 1)=\(clip($1.name))" }.joined(separator: ", ")
        let breakdownsText = breakdowns.enumerated()
            .map { "b\($0 + 1)=\(clip($1.name))(\(categoryAlias[$1.categoryId ?? ""] ?? ""))" }
            .joined(separator: ", ")
        let storesText = stores.enumerated()
            .map { "s\($0 + 1)=\(clip($1.name))" }.joined(separator: ", ")

        let instructions = """
        あなたは日本の家計簿アプリの支出分類アシスタントです。
        発話の内容から、候補の記号の中で最も適切なカテゴリ・内訳・店舗を一つずつ選びます。
        候補にない記号は作らず、自信がない項目は null にします。
        内訳は選んだカテゴリに属するもの（括弧内のカテゴリ記号が一致するもの）だけを選びます。
        出力はJSONオブジェクト1行のみ: {"category":"c1"または null,"breakdown":"b1"または null,"store":"s1"または null}
        """
        let prompt = """
        発話: \(text)
        カテゴリ: \(categoriesText)
        内訳: \(breakdownsText.isEmpty ? "なし" : breakdownsText)
        店舗: \(storesText.isEmpty ? "なし" : storesText)
        """

        do {
            let session = LanguageModelSession(instructions: instructions)
            let response = try await session.respond(to: prompt)
            return resolve(response.content, categories: categories, breakdowns: breakdowns, stores: stores)
        } catch {
            return nil
        }
    }
    #endif

    // 記号を元のIDへ戻し、内訳とカテゴリの整合を取る。lib/watchSuggestion.ts と同じ規則。
    private static func resolve(_ raw: String, categories: [PublishedCatalog.Item],
                                breakdowns: [PublishedCatalog.Item],
                                stores: [PublishedCatalog.Item]) -> NSDictionary? {
        guard let start = raw.firstIndex(of: "{"), let end = raw.lastIndex(of: "}"), start <= end,
              let decoded = try? JSONDecoder().decode(AliasedResult.self, from: Data(raw[start...end].utf8)) else {
            return nil
        }
        func pick(_ alias: String?, _ prefix: String, _ items: [PublishedCatalog.Item]) -> PublishedCatalog.Item? {
            guard let alias, alias.hasPrefix(prefix) else { return nil }
            let digits = alias.dropFirst(prefix.count)
            guard !digits.isEmpty, digits.allSatisfy({ $0.isASCII && $0.isNumber }),
                  let n = Int(digits), n >= 1, n <= items.count else { return nil }
            return items[n - 1]
        }
        var category = pick(decoded.category, "c", categories)
        var breakdown = pick(decoded.breakdown, "b", breakdowns)
        let store = pick(decoded.store, "s", stores)
        if category == nil, let parent = breakdown?.categoryId {
            category = categories.first { $0.id == parent }
        }
        if let bd = breakdown, bd.categoryId != category?.id { breakdown = nil }
        if category == nil, let parent = store?.categoryId {
            category = categories.first { $0.id == parent }
        }
        guard category != nil || store != nil else { return nil }
        let result: NSMutableDictionary = ["available": true]
        if let category { result["categoryId"] = category.id }
        if let breakdown { result["breakdownId"] = breakdown.id }
        if let store { result["storeId"] = store.id }
        return result
    }
}
