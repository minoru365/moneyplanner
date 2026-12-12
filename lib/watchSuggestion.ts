// Apple Intelligence の推測をWatchの確認中下書きへ反映する規則。
// native/watch/NanboWatch.swift（merge）と NanboWatchAI.swift（resolve）の検証用ミラー。

type Item = { id: string; name: string; categoryId?: string | null };
type Catalog = { categories: readonly Item[]; breakdowns: readonly Item[]; stores: readonly Item[] };

export type WatchSuggestion = {
  available?: unknown;
  categoryId?: unknown;
  breakdownId?: unknown;
  storeId?: unknown;
};

export type WatchSuggestionDraft = {
  token: string;
  categoryId?: string;
  breakdownId?: string;
  storeId?: string;
  newStoreName?: string;
};

export type WatchTouched = ReadonlySet<"category" | "breakdown" | "store">;

/** 記号（c1/b1/s1）を元のIDへ戻す。範囲外・形式違いは無視し、内訳はカテゴリと整合させる。 */
export function resolveAliasedSuggestion(
  raw: string, categories: readonly Item[], breakdowns: readonly Item[], stores: readonly Item[],
): { categoryId?: string; breakdownId?: string; storeId?: string } | null {
  const start = raw.indexOf("{");
  const end = raw.lastIndexOf("}");
  if (start < 0 || end < start) return null;
  let parsed: Record<string, unknown>;
  try {
    parsed = JSON.parse(raw.slice(start, end + 1));
  } catch {
    return null;
  }
  const pick = (alias: unknown, prefix: string, items: readonly Item[]) => {
    if (typeof alias !== "string" || !alias.startsWith(prefix)) return undefined;
    const digits = alias.slice(prefix.length);
    if (!/^\d+$/.test(digits)) return undefined;
    const n = Number(digits);
    return n >= 1 && n <= items.length ? items[n - 1] : undefined;
  };
  let category = pick(parsed.category, "c", categories);
  let breakdown = pick(parsed.breakdown, "b", breakdowns);
  const store = pick(parsed.store, "s", stores);
  if (!category && breakdown?.categoryId) category = categories.find(c => c.id === breakdown?.categoryId);
  if (breakdown && breakdown.categoryId !== category?.id) breakdown = undefined;
  if (!category && store?.categoryId) category = categories.find(c => c.id === store.categoryId);
  if (!category && !store) return null;
  return {
    ...(category ? { categoryId: category.id } : {}),
    ...(breakdown ? { breakdownId: breakdown.id } : {}),
    ...(store ? { storeId: store.id } : {}),
  };
}

/**
 * 推測をWatchの下書きへ反映する。応答待ちの下書きと異なる・使えない応答は無視する。
 * 手動で選んだ項目は上書きしない。IDはWatchが持つマスタで再検証する。
 */
export function mergeWatchSuggestion(
  draft: WatchSuggestionDraft, pendingToken: string | undefined,
  reply: WatchSuggestion, touched: WatchTouched, catalog: Catalog,
): WatchSuggestionDraft {
  if (pendingToken !== draft.token || reply.available !== true) return draft;
  const find = (items: readonly Item[], id: unknown) =>
    typeof id === "string" ? items.find(item => item.id === id) : undefined;
  const category = find(catalog.categories, reply.categoryId);
  const breakdown = find(catalog.breakdowns, reply.breakdownId);
  const store = find(catalog.stores, reply.storeId);
  const next = { ...draft };
  // 内訳を手で選んだら、その親カテゴリも確定扱い。
  const categoryLocked = touched.has("category") || touched.has("breakdown");
  if (!categoryLocked && category && category.id !== next.categoryId) {
    next.categoryId = category.id;
    delete next.breakdownId;
  }
  if (!touched.has("breakdown") && breakdown && breakdown.categoryId === next.categoryId) {
    next.breakdownId = breakdown.id;
  }
  if (!touched.has("store") && store) {
    next.storeId = store.id;
    delete next.newStoreName;
  }
  return next;
}
