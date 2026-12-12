import { normalizeStoreName } from "./storeOptions";
import { isValidTransactionAmount } from "./transactionAmountValidation";

export const WATCH_STORE_NAME_MAX = 40;
export const WATCH_REV_MAX = 1000;

// Watchへ送るマスタの上限。家庭用としては十分大きく、連携情報が転送上限に収まる大きさ。
// 超えた分は通知せずに省く（店舗は最近使った順に残す）。反映時の検証は常にFirestoreの最新を読む。
export const WATCH_CATALOG_LIMITS = { categories: 50, breakdowns: 150, stores: 100 } as const;

type MasterDoc = { id: string; data: () => Record<string, unknown> };

function nameOf(data: Record<string, unknown>): string | null {
  return typeof data.name === "string" && data.name.trim() ? data.name : null;
}

function usedAt(value: unknown): number {
  if (typeof value === "number") return value;
  const toMillis = (value as { toMillis?: () => number } | null)?.toMillis;
  return typeof toMillis === "function" ? toMillis.call(value) : 0;
}

/** 名前が空・空白のマスタは取り込まず、件数を上限で切る。 */
export function buildWatchMasters(
  categoryDocs: readonly MasterDoc[], breakdownDocs: readonly MasterDoc[], storeDocs: readonly MasterDoc[],
) {
  const categories = categoryDocs
    .flatMap(item => {
      const name = nameOf(item.data());
      return name ? [{ id: item.id, name, type: "expense" as const }] : [];
    })
    .slice(0, WATCH_CATALOG_LIMITS.categories);
  const categoryIds = new Set(categories.map(item => item.id));
  const breakdowns = breakdownDocs
    .flatMap(item => {
      const data = item.data();
      const name = nameOf(data);
      return name && typeof data.categoryId === "string" && categoryIds.has(data.categoryId)
        ? [{ id: item.id, categoryId: data.categoryId, name }] : [];
    })
    .slice(0, WATCH_CATALOG_LIMITS.breakdowns);
  const stores = storeDocs
    .flatMap(item => {
      const data = item.data();
      const name = nameOf(data);
      if (!name) return [];
      const categoryId = typeof data.categoryId === "string" && categoryIds.has(data.categoryId)
        ? data.categoryId : null;
      return [{ store: { id: item.id, name, categoryId }, at: usedAt(data.lastUsedAt) }];
    })
    .sort((a, b) => b.at - a.at)
    .slice(0, WATCH_CATALOG_LIMITS.stores)
    .map(item => item.store);
  return { categories, breakdowns, stores };
}

// conflict は同じIDの取引が既にあり内容が異なる（登録済み）。それ以外は選び直して再送できる。
export type WatchReviewReason = "conflict" | "account" | "category" | "breakdown" | "store";

export class WatchReviewError extends Error {
  constructor(readonly reason: WatchReviewReason) {
    super("Watch review: " + reason);
  }
}

type Expense = { id: string; name: string; type: "expense" };
export type WatchBreakdown = { id: string; categoryId: string; name: string };
export type WatchStore = { id: string; name: string; categoryId?: string | null };
export type WatchWrite = {
  token: string;
  account: string;
  date: string;
  amount: number;
  category: Expense;
  breakdown?: WatchBreakdown | null;
  store?: WatchStore | null;
  /** Watchで新しく入力した店舗名。store とは同時に指定しない。 */
  newStoreName?: string | null;
  /** 選び直しの版。Watchは自分の版と異なる判定（古い一覧への応答）を無視する。 */
  rev?: number | null;
};
type Catalog = {
  scope: string;
  account: string;
  categories: readonly Expense[];
  breakdowns?: readonly WatchBreakdown[];
  stores?: readonly WatchStore[];
};

function isValidId(value: unknown): value is string {
  return typeof value === "string" && !!value && !value.includes("/");
}

function isEntry(value: unknown): value is WatchWrite {
  if (!value || typeof value !== "object") return false;
  const { token, amount, date, account, category, breakdown, store, newStoreName, rev } = value as WatchWrite;
  if (rev != null && (!Number.isSafeInteger(rev) || rev < 0 || rev > WATCH_REV_MAX)) return false;
  if (typeof token !== "string" || !/^watch-[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(token) ||
      !Number.isSafeInteger(amount) || !isValidTransactionAmount(amount, "") ||
      typeof date !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(date)) return false;
  const day = new Date(date);
  if (!Number.isFinite(day.getTime()) || day.toISOString().slice(0, 10) !== date ||
      typeof account !== "string" || !account.trim() ||
      category?.type !== "expense" || !isValidId(category.id) ||
      typeof category.name !== "string" || !category.name.trim()) return false;
  if (breakdown != null) {
    if (typeof breakdown !== "object" || !isValidId(breakdown.id) ||
        breakdown.categoryId !== category.id ||
        typeof breakdown.name !== "string" || !breakdown.name.trim()) return false;
  }
  if (store != null) {
    if (typeof store !== "object" || !isValidId(store.id) ||
        typeof store.name !== "string" || !store.name.trim()) return false;
  }
  if (newStoreName != null) {
    if (typeof newStoreName !== "string" || store != null) return false;
    // Watch側はUnicodeスカラー数で40以下に制限する。JSのコードポイント数と一致する。
    if (!newStoreName || newStoreName.trim() !== newStoreName ||
        [...newStoreName].length > WATCH_STORE_NAME_MAX ||
        /[\u0000-\u001f\u007f]/.test(newStoreName)) return false;
  }
  return true;
}

// Each context is a full snapshot. Acknowledgements only cover committed IDs.
export async function syncWatchQueue(
  catalog: Catalog, message: { scope?: unknown; rows?: unknown }, active: () => boolean,
  commit: (write: WatchWrite) => Promise<void>,
) {
  if (!catalog.scope || message.scope !== catalog.scope || !Array.isArray(message.rows) ||
      message.rows.length > 20) return [];
  const acked = new Set<string>();
  for (const row of message.rows) {
    if (!active()) return [];
    if (!isEntry(row) || acked.has(row.token)) continue;
    try {
      await commit(row);
      acked.add(row.token);
    } catch {
      // Preserve this entry for the next sync, without blocking the rest.
    }
  }
  return active() ? [...acked] : [];
}

export function validateWatchWrite(
  write: WatchWrite, uid: string, accountId: string,
  prior: object | undefined,
  accountName: unknown, category: { name?: unknown; type?: unknown } | undefined,
  breakdown?: { name?: unknown; categoryId?: unknown },
  store?: { name?: unknown },
) {
  const expectedBreakdownId = write.breakdown?.id ?? null;
  const expectedStoreId = write.store?.id ?? null;
  const newStoreKey = write.newStoreName ? normalizeStoreName(write.newStoreName) : null;
  if (prior) {
    const expected = {
      createdBy: uid, accountId, amount: write.amount, categoryId: write.category.id,
      date: write.date, type: "expense",
    };
    const data = prior as Record<string, unknown>;
    // 新しい店舗は再送時に解決先IDが変わりうるため、店舗名スナップショットで照合する。
    const storeMatches = newStoreKey != null
      ? typeof data.storeNameSnapshot === "string" && normalizeStoreName(data.storeNameSnapshot) === newStoreKey
      : (data.storeId ?? null) === expectedStoreId;
    if (data.deleted || Object.entries(expected).some(([key, value]) => data[key] !== value) ||
        (data.breakdownId ?? null) !== expectedBreakdownId || !storeMatches) {
      throw new WatchReviewError("conflict");
    }
    return "existing";
  }
  if (accountName !== write.account) throw new WatchReviewError("account");
  if (category?.type !== "expense" || category.name !== write.category.name) {
    throw new WatchReviewError("category");
  }
  if (write.breakdown && (breakdown?.name !== write.breakdown.name || breakdown?.categoryId !== write.category.id)) {
    throw new WatchReviewError("breakdown");
  }
  if (write.store && store?.name !== write.store.name) {
    throw new WatchReviewError("store");
  }
  // 新しい店舗: 未作成（store なし）か、同名の店舗なら可。別名の店舗が居座っていたら登録しない。
  if (newStoreKey != null && store &&
      (typeof store.name !== "string" || normalizeStoreName(store.name) !== newStoreKey)) {
    throw new WatchReviewError("store");
  }
  return "create";
}
