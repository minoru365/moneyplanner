import type { Breakdown, Category, Transaction } from "./firestore";
import { watchExpenseDraft, type WatchStoreOption } from "./watchExpenseDraft";
import { WATCH_CATALOG_LIMITS } from "./watchSession";

export type SiriLiteralField = "category" | "breakdown" | "store";

export type SiriExpenseParseResult =
  | { status: "retry" }
  | {
      status: "draft";
      amount: number;
      categoryId?: string;
      breakdownId?: string;
      storeName?: string;
      numericOnly: boolean;
      literal: Set<SiriLiteralField>;
    };

function norm(value: string): string {
  return value.normalize("NFKC").trim().toLowerCase();
}

function findLongestMatch<T extends { name: string }>(
  text: string,
  items: readonly T[],
): T[] {
  const candidates = items
    .map((item) => ({ item, key: norm(item.name) }))
    .filter((entry) => entry.key.length > 0 && text.includes(entry.key));
  if (!candidates.length) return [];
  const maxLen = Math.max(...candidates.map((c) => c.key.length));
  return candidates.filter((c) => c.key.length === maxLen).map((c) => c.item);
}

/**
 * 過去取引から iPhone Siri 推測用の店舗候補を作る。
 * 新しい Firestore 読み込みを増やさず、記録画面が既に持つキャッシュ取引を流用する。
 */
export function buildSiriStoreOptions(
  transactions: readonly Pick<
    Transaction,
    "type" | "storeName" | "categoryId" | "date" | "createdAt"
  >[],
  categories: readonly Pick<Category, "id" | "type">[],
): WatchStoreOption[] {
  const expenseCategoryIds = new Set(
    categories.filter((c) => c.type === "expense").map((c) => c.id),
  );
  const byKey = new Map<string, WatchStoreOption>();
  const sorted = [...transactions].sort((a, b) => {
    const byDate = b.date.localeCompare(a.date);
    return byDate !== 0 ? byDate : b.createdAt.localeCompare(a.createdAt);
  });

  for (const tx of sorted) {
    if (tx.type !== "expense") continue;
    const trimmed = tx.storeName?.trim() ?? "";
    if (!trimmed) continue;
    const key = norm(trimmed);
    if (!key || byKey.has(key)) continue;
    byKey.set(key, {
      id: key,
      name: trimmed,
      categoryId:
        tx.categoryId && expenseCategoryIds.has(tx.categoryId)
          ? tx.categoryId
          : null,
    });
    if (byKey.size >= WATCH_CATALOG_LIMITS.stores) break;
  }

  return [...byKey.values()];
}

/**
 * Siri から受け取った発話文字列を記録フォームの初期値候補に変換する。
 * 原文は保持しない。発話に名前がそのまま含まれていた項目は literal として返し、
 * AI 推測で上書きされないように保護する。
 */
export function parseSiriExpenseInput(
  raw: string,
  categories: readonly Pick<Category, "id" | "name" | "type">[],
  breakdowns: readonly Pick<Breakdown, "id" | "categoryId" | "name">[],
  stores: readonly WatchStoreOption[] = [],
): SiriExpenseParseResult {
  const trimmed = raw.trim();
  if (!trimmed || trimmed.length > 160) return { status: "retry" };

  const numericOnly = /^[0-9０-９,，]+$/.test(trimmed);
  const normalizedInput = numericOnly ? `${trimmed}円` : trimmed;
  const draft = watchExpenseDraft(normalizedInput, categories, breakdowns, stores);
  if (draft.status === "retry") return { status: "retry" };

  const literal = new Set<SiriLiteralField>();
  const expenses = categories.filter((c) => c.type === "expense");
  const normalized = norm(
    normalizedInput
      .normalize("NFKC")
      .replace(/。$/, "")
      .replace(/[\d,]+\s*円/g, "")
      .replace(/で\s*$/, ""),
  );

  if (normalized) {
    if (findLongestMatch(normalized, stores).length === 1) {
      literal.add("store");
    }
    const exactCats = expenses.filter((c) => norm(c.name) === normalized);
    const matchedCats =
      exactCats.length === 1 ? exactCats : findLongestMatch(normalized, expenses);
    if (matchedCats.length === 1) {
      literal.add("category");
    }
    if (draft.status === "confirm" && draft.breakdownId) {
      const catBreakdowns = breakdowns.filter(
        (b) => b.categoryId === draft.categoryId,
      );
      const directBreakdowns = findLongestMatch(normalized, catBreakdowns);
      if (
        directBreakdowns.length === 1 &&
        directBreakdowns[0].id === draft.breakdownId
      ) {
        literal.add("breakdown");
      }
    }
  }

  const matchedStore = draft.storeId
    ? stores.find((s) => s.id === draft.storeId)
    : undefined;

  return {
    status: "draft",
    amount: draft.amount,
    ...(draft.status === "confirm" ? { categoryId: draft.categoryId } : {}),
    ...(draft.status === "confirm" && draft.breakdownId
      ? { breakdownId: draft.breakdownId }
      : {}),
    ...(matchedStore ? { storeName: matchedStore.name } : {}),
    numericOnly,
    literal,
  };
}

/** iPhone 上の Apple Intelligence（NanboWatchAI）へ渡すカタログ JSON を組み立てる。 */
export function buildSiriAiCatalog(
  scope: string,
  categories: readonly Pick<Category, "id" | "name" | "type">[],
  breakdowns: readonly Pick<Breakdown, "id" | "categoryId" | "name">[],
): string {
  const validCategories = categories
    .filter((c) => c.type === "expense" && c.name.trim().length > 0)
    .slice(0, WATCH_CATALOG_LIMITS.categories)
    .map((c) => ({ id: c.id, name: c.name.trim() }));
  const categoryIds = new Set(validCategories.map((c) => c.id));
  const validBreakdowns = breakdowns
    .filter((b) => categoryIds.has(b.categoryId) && b.name.trim().length > 0)
    .slice(0, WATCH_CATALOG_LIMITS.breakdowns)
    .map((b) => ({ id: b.id, categoryId: b.categoryId, name: b.name.trim() }));

  return JSON.stringify({
    scope,
    categories: validCategories,
    breakdowns: validBreakdowns,
  });
}
