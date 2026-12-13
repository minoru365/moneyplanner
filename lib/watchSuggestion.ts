// Apple Intelligence の推測をWatchの確認中下書きへ反映する規則。
// native/watch/NanboWatch.swift（applySuggestion）と NanboWatchAI.swift（resolve）の検証用ミラー。

type Item = { id: string; name: string; categoryId?: string | null };
type Catalog = { categories: readonly Item[]; breakdowns: readonly Item[] };

export type WatchSuggestion = {
  available?: unknown;
  categoryId?: unknown;
  breakdownId?: unknown;
};

export type WatchSuggestionDraft = {
  token: string;
  categoryId?: string;
  breakdownId?: string;
  storeId?: string;
  newStoreName?: string;
};

export type WatchTouched = ReadonlySet<"category" | "breakdown" | "store">;

const clip = (name: string) => name.replace(/\n/g, " ").replace(/\|/g, " ").slice(0, 20);

const normalize = (value: string) =>
  value.normalize("NFKC").replace(/[「」"'『』。*]/g, "").trim().toLowerCase();

/** 「カテゴリ名|内訳名」の応答を元のIDへ戻す。候補外・形式違いは無視し、内訳は選んだカテゴリの中だけで探す。 */
export function resolveNamedSuggestion(
  raw: string, categories: readonly Item[], breakdowns: readonly Item[],
): { categoryId: string; breakdownId?: string } | null {
  const line = raw.split(/\r?\n/).map(s => s.trim()).find(s => s.includes("|") || s.includes("｜"));
  if (!line) return null;
  const sep = line.replace(/｜/g, "|").indexOf("|");
  const parts = [line.slice(0, sep), line.slice(sep + 1)].map(normalize);
  const pick = (answer: string, items: readonly Item[]) => {
    if (!answer || answer === "なし") return undefined;
    const exact = items.find(item => normalize(clip(item.name)) === answer);
    if (exact) return exact;
    const partial = items.filter(item => {
      const name = normalize(clip(item.name));
      return name !== "" && (answer.includes(name) || name.includes(answer));
    });
    return partial.length === 1 ? partial[0] : undefined;
  };
  const category = pick(parts[0], categories);
  if (!category) return null;
  const breakdown = pick(parts[1], breakdowns.filter(b => b.categoryId === category.id));
  return { categoryId: category.id, ...(breakdown ? { breakdownId: breakdown.id } : {}) };
}

/**
 * 推測をWatchの下書きへ反映する。応答待ちの下書きと異なる・使えない応答は無視する。
 * 手動で選んだ項目と、発話に名前がそのまま含まれていた項目（touched）は上書きしない。
 * 店舗はAIでは推測しない。IDはWatchが持つマスタで再検証する。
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
  const next = { ...draft };
  // 内訳を確定したら、その親カテゴリも確定扱い。
  const categoryLocked = touched.has("category") || touched.has("breakdown");
  if (!categoryLocked && category && category.id !== next.categoryId) {
    next.categoryId = category.id;
    delete next.breakdownId;
  }
  if (!touched.has("breakdown") && breakdown && breakdown.categoryId === next.categoryId) {
    next.breakdownId = breakdown.id;
  }
  return next;
}
