// ローカルUIプレビュー専用のインメモリ Mock Firestore。
// すべてのデータは架空のサンプル値であり、本番データ・個人情報は一切含まない。

const HOUSEHOLD_ID = "preview-household-1";
const HOUSEHOLD_PREFIX = `households/${HOUSEHOLD_ID}`;

function getScenario() {
  if (typeof window === "undefined") return "home";
  const params = new URLSearchParams(window.location.search);
  return params.get("scenario") ?? "home";
}

export class Timestamp {
  constructor(seconds, nanoseconds = 0) {
    this.seconds = seconds;
    this.nanoseconds = nanoseconds;
  }
  toDate() {
    return new Date(this.seconds * 1000 + Math.floor(this.nanoseconds / 1e6));
  }
  toMillis() {
    return this.seconds * 1000 + Math.floor(this.nanoseconds / 1e6);
  }
  static fromDate(date) {
    const ms = date.getTime();
    return new Timestamp(Math.floor(ms / 1000), (ms % 1000) * 1e6);
  }
  static fromMillis(ms) {
    return new Timestamp(Math.floor(ms / 1000), (ms % 1000) * 1e6);
  }
}

function pad2(n) {
  return String(n).padStart(2, "0");
}

function shiftMonth(year, month, delta) {
  const date = new Date(year, month - 1 + delta, 1);
  return { year: date.getFullYear(), month: date.getMonth() + 1 };
}

function daysInMonth(year, month) {
  return new Date(year, month, 0).getDate();
}

function ymd(year, month, day) {
  const clamped = Math.min(Math.max(1, day), daysInMonth(year, month));
  return `${year}-${pad2(month)}-${pad2(clamped)}`;
}

function createSeedStore() {
  const now = new Date();
  const curY = now.getFullYear();
  const curM = now.getMonth() + 1;
  const curD = now.getDate();
  const nowTs = Timestamp.fromDate(now);
  const futureExpire = Timestamp.fromMillis(now.getTime() + 7 * 86400 * 1000);

  const docs = new Map();
  const put = (path, data) => {
    docs.set(path, { ...data });
  };

  put("users/preview-user-1", {
    householdId: HOUSEHOLD_ID,
    displayName: "さくら",
    createdAt: nowTs,
  });

  put(HOUSEHOLD_PREFIX, {
    createdBy: "preview-user-1",
    inviteCode: "DEMO842916",
    createdAt: nowTs,
  });

  put("inviteCodes/DEMO842916", {
    householdId: HOUSEHOLD_ID,
    createdBy: "preview-user-1",
    createdAt: nowTs,
    expiresAt: futureExpire,
  });

  put(`${HOUSEHOLD_PREFIX}/meta/dataVersion`, {
    updatedAt: nowTs,
  });

  // 世帯メンバー（架空）
  put(`${HOUSEHOLD_PREFIX}/members/preview-user-1`, {
    displayName: "さくら",
    joinedAt: nowTs,
  });
  put(`${HOUSEHOLD_PREFIX}/members/preview-user-2`, {
    displayName: "けんた",
    joinedAt: nowTs,
  });

  // 参加リクエスト（架空）
  put(`${HOUSEHOLD_PREFIX}/joinRequests/preview-user-3`, {
    uid: "preview-user-3",
    displayName: "みお",
    inviteCode: "DEMO842916",
    status: "pending",
    requestedAt: nowTs,
  });

  // 口座
  const accounts = [
    { id: "default", name: "家計", balance: 324800, initialBalance: 250000, isDefault: true },
    { id: "acc-wallet", name: "お財布", balance: 18450, initialBalance: 20000, isDefault: false },
    { id: "acc-savings", name: "貯蓄口座", balance: 1280000, initialBalance: 1200000, isDefault: false },
  ];
  for (const a of accounts) {
    put(`${HOUSEHOLD_PREFIX}/accounts/${a.id}`, {
      name: a.name,
      balance: a.balance,
      initialBalance: a.initialBalance,
      isDefault: a.isDefault,
      createdAt: nowTs,
      updatedAt: nowTs,
    });
  }

  // カテゴリ
  const categories = [
    { id: "cat-food", name: "食費", type: "expense", color: "#C96B7B", icon: "fork.knife", isDefault: true, displayOrder: 0 },
    { id: "cat-dining", name: "外食", type: "expense", color: "#C98A4B", icon: "cup.and.saucer.fill", isDefault: false, displayOrder: 1 },
    { id: "cat-daily", name: "日用品", type: "expense", color: "#6E8FB5", icon: "basket.fill", isDefault: true, displayOrder: 2 },
    { id: "cat-utility", name: "光熱費", type: "expense", color: "#6E9E94", icon: "bolt.fill", isDefault: true, displayOrder: 3 },
    { id: "cat-housing", name: "住居費", type: "expense", color: "#9C8AC9", icon: "house.fill", isDefault: true, displayOrder: 4 },
    { id: "cat-transit", name: "交通費", type: "expense", color: "#7D8A99", icon: "tram.fill", isDefault: true, displayOrder: 5 },
    { id: "cat-hobby", name: "趣味・娯楽", type: "expense", color: "#8FAE8B", icon: "gamecontroller.fill", isDefault: true, displayOrder: 6 },
    // アイコン機能より前に作られた既存カテゴリの再現（icon フィールドなし）
    { id: "cat-medical", name: "医療費", type: "expense", color: "#B07AA1", isDefault: true, displayOrder: 7 },
    { id: "cat-salary", name: "給与所得", type: "income", color: "#54779F", icon: "yensign.circle.fill", isDefault: true, displayOrder: 0 },
    { id: "cat-side", name: "その他収入", type: "income", color: "#6E9E94", icon: "briefcase.fill", isDefault: false, displayOrder: 1 },
  ];
  const catMap = new Map(categories.map((c) => [c.id, c]));
  for (const c of categories) {
    put(`${HOUSEHOLD_PREFIX}/categories/${c.id}`, {
      name: c.name,
      type: c.type,
      color: c.color,
      icon: c.icon,
      isDefault: c.isDefault,
      displayOrder: c.displayOrder,
    });
  }

  // 内訳
  const breakdowns = [
    { id: "bd-grocery", categoryId: "cat-food", name: "食料品", displayOrder: 0 },
    { id: "bd-bento", categoryId: "cat-food", name: "お弁当・惣菜", displayOrder: 1 },
    { id: "bd-cafe", categoryId: "cat-dining", name: "カフェ", displayOrder: 0 },
    { id: "bd-lunch", categoryId: "cat-dining", name: "ランチ", displayOrder: 1 },
    { id: "bd-dinner", categoryId: "cat-dining", name: "ディナー", displayOrder: 2 },
    { id: "bd-drug", categoryId: "cat-daily", name: "ドラッグストア", displayOrder: 0 },
    { id: "bd-home", categoryId: "cat-daily", name: "生活雑貨", displayOrder: 1 },
    { id: "bd-elec", categoryId: "cat-utility", name: "電気", displayOrder: 0 },
    { id: "bd-gas", categoryId: "cat-utility", name: "ガス", displayOrder: 1 },
    { id: "bd-water", categoryId: "cat-utility", name: "水道", displayOrder: 2 },
    { id: "bd-rent", categoryId: "cat-housing", name: "家賃", displayOrder: 0 },
    { id: "bd-train", categoryId: "cat-transit", name: "電車・バス", displayOrder: 0 },
    { id: "bd-book", categoryId: "cat-hobby", name: "書籍", displayOrder: 0 },
    { id: "bd-movie", categoryId: "cat-hobby", name: "映画・配信", displayOrder: 1 },
  ];
  const bdMap = new Map(breakdowns.map((b) => [b.id, b]));
  for (const b of breakdowns) {
    put(`${HOUSEHOLD_PREFIX}/breakdowns/${b.id}`, {
      categoryId: b.categoryId,
      name: b.name,
      isDefault: true,
      displayOrder: b.displayOrder,
    });
  }

  // 予算（超過・注意・安全の3段階が当月で見える値）
  const budgets = [
    { categoryId: "cat-dining", amount: 15000 }, // 今月 17,400円 -> 超過 (116%)
    { categoryId: "cat-food", amount: 55000 },   // 今月 47,280円 -> 注意 (86%)
    { categoryId: "cat-daily", amount: 15000 },  // 今月 7,420円  -> 安全 (49%)
    { categoryId: "cat-hobby", amount: 20000 },  // 今月 8,600円  -> 安全 (43%)
  ];
  for (const bg of budgets) {
    put(`${HOUSEHOLD_PREFIX}/budgets/${bg.categoryId}`, {
      categoryId: bg.categoryId,
      amount: bg.amount,
    });
  }

  const accMap = new Map(accounts.map((a) => [a.id, a]));
  let txSeq = 1;
  const addSeedTx = ({
    date,
    amount,
    type,
    accountId = "default",
    categoryId,
    breakdownId = null,
    storeName = "",
    memo = "",
    points = 0,
  }) => {
    const id = `tx-demo-${String(txSeq++).padStart(3, "0")}`;
    const acc = accMap.get(accountId);
    const cat = catMap.get(categoryId);
    const bd = breakdownId ? bdMap.get(breakdownId) : null;
    put(`${HOUSEHOLD_PREFIX}/transactions/${id}`, {
      date,
      amount,
      ...(type === "expense" && points > 0 ? { points } : {}),
      type,
      accountId,
      accountNameSnapshot: acc?.name ?? "家計",
      categoryId,
      categoryNameSnapshot: cat?.name ?? "未分類",
      categoryColorSnapshot: cat?.color ?? "#7D8A99",
      categoryIconSnapshot: cat?.icon ?? "",
      breakdownId,
      breakdownNameSnapshot: bd?.name ?? "",
      storeId: null,
      storeNameSnapshot: storeName,
      memo,
      createdBy: "preview-user-1",
      deleted: false,
      createdAt: Timestamp.fromDate(new Date(`${date}T12:00:00`)),
      updatedAt: Timestamp.fromDate(new Date(`${date}T12:00:00`)),
    });
  };

  // 今月のリアルな取引（今日以前になるよう日付を調整）
  const d = (offsetFromToday) => {
    const day = Math.max(1, curD - offsetFromToday);
    return ymd(curY, curM, day);
  };

  const currentMonthItems = [
    { date: d(0), amount: 0, points: 500, type: "expense", accountId: "acc-wallet", categoryId: "cat-dining", breakdownId: "bd-cafe", storeName: "こもれび珈琲", memo: "全額ポイント払い" },
    { date: d(0), amount: 4680, points: 200, type: "expense", accountId: "default", categoryId: "cat-food", breakdownId: "bd-grocery", storeName: "まるやスーパー", memo: "週末のまとめ買い" },
    { date: d(0), amount: 680, type: "expense", accountId: "acc-wallet", categoryId: "cat-dining", breakdownId: "bd-cafe", storeName: "こもれび珈琲", memo: "カフェラテ" },
    { date: d(1), amount: 2480, points: 150, type: "expense", accountId: "default", categoryId: "cat-daily", breakdownId: "bd-drug", storeName: "ひまわり薬局", memo: "洗剤・歯磨き粉" },
    { date: d(2), amount: 6850, type: "expense", accountId: "default", categoryId: "cat-food", breakdownId: "bd-grocery", storeName: "みどり青果", memo: "野菜・肉・牛乳" },
    { date: d(3), amount: 5400, type: "expense", accountId: "default", categoryId: "cat-dining", breakdownId: "bd-dinner", storeName: "トラットリア花", memo: "家族でディナー" },
    { date: d(4), amount: 1980, type: "expense", accountId: "acc-wallet", categoryId: "cat-hobby", breakdownId: "bd-book", storeName: "つばめ書店", memo: "料理本" },
    { date: d(5), amount: 3200, type: "expense", accountId: "default", categoryId: "cat-transit", breakdownId: "bd-train", storeName: "交通ICチャージ", memo: "" },
    { date: d(6), amount: 8420, type: "expense", accountId: "default", categoryId: "cat-food", breakdownId: "bd-grocery", storeName: "あおばストア", memo: "お米5kg・調味料" },
    { date: d(7), amount: 2800, type: "expense", accountId: "acc-wallet", categoryId: "cat-dining", breakdownId: "bd-lunch", storeName: "あさひ食堂", memo: "二人でランチ" },
    { date: d(8), amount: 4940, type: "expense", accountId: "default", categoryId: "cat-daily", breakdownId: "bd-home", storeName: "暮らし雑貨店", memo: "収納ケース・タオル" },
    { date: d(9), amount: 9850, type: "expense", accountId: "default", categoryId: "cat-utility", breakdownId: "bd-elec", storeName: "みどり電力", memo: "電気代" },
    { date: d(10), amount: 6120, type: "expense", accountId: "default", categoryId: "cat-utility", breakdownId: "bd-gas", storeName: "みなとガス", memo: "ガス代" },
    { date: d(11), amount: 11200, type: "expense", accountId: "default", categoryId: "cat-food", breakdownId: "bd-grocery", storeName: "まるやスーパー", memo: "肉・冷凍食品ストック" },
    { date: d(12), amount: 8520, type: "expense", accountId: "default", categoryId: "cat-dining", breakdownId: "bd-dinner", storeName: "焼肉さくら", memo: "お祝い外食" },
    { date: d(13), amount: 6620, type: "expense", accountId: "default", categoryId: "cat-hobby", breakdownId: "bd-movie", storeName: "さくらシネマ", memo: "映画鑑賞・ポップコーン" },
    { date: d(14), amount: 16130, type: "expense", accountId: "default", categoryId: "cat-food", breakdownId: "bd-bento", storeName: "まるやスーパー", memo: "食材・お弁当" },
    { date: ymd(curY, curM, 1), amount: 115000, type: "expense", accountId: "default", categoryId: "cat-housing", breakdownId: "bd-rent", storeName: "", memo: "家賃引き落とし" },
    { date: ymd(curY, curM, Math.min(curD, 25)), amount: 345000, type: "income", accountId: "default", categoryId: "cat-salary", memo: "月次給与" },
    { date: ymd(curY, curM, Math.min(curD, 15)), amount: 28000, type: "income", accountId: "acc-savings", categoryId: "cat-side", memo: "フリマ売上" },
  ];
  for (const item of currentMonthItems) {
    addSeedTx(item);
  }

  // 未来日付の予定取引（1件：設定の「未来の記録を表示」トグル確認用）
  const nextMonth = shiftMonth(curY, curM, 1);
  addSeedTx({
    date: ymd(nextMonth.year, nextMonth.month, 5),
    amount: 115000,
    type: "expense",
    accountId: "default",
    categoryId: "cat-housing",
    breakdownId: "bd-rent",
    memo: "来月の家賃予定",
  });

  // 同年の過去月データ（年次集計テーブルが綺麗に埋まるように生成）
  for (let m = 1; m < curM; m += 1) {
    const vary = (m * 3700) % 18000;
    addSeedTx({
      date: ymd(curY, m, 25),
      amount: 340000 + (m === 6 || m === 12 ? 120000 : 0),
      type: "income",
      accountId: "default",
      categoryId: "cat-salary",
      memo: m === 6 ? "給与・賞与" : "月次給与",
    });
    addSeedTx({
      date: ymd(curY, m, 1),
      amount: 115000,
      type: "expense",
      accountId: "default",
      categoryId: "cat-housing",
      breakdownId: "bd-rent",
      memo: "家賃",
    });
    addSeedTx({
      date: ymd(curY, m, 12),
      amount: 46000 + vary,
      points: m % 2 === 0 ? 450 : 300,
      type: "expense",
      accountId: "default",
      categoryId: "cat-food",
      breakdownId: "bd-grocery",
      storeName: "まるやスーパー",
      memo: "食費まとめ",
    });
    addSeedTx({
      date: ymd(curY, m, 18),
      amount: 14500 + Math.floor(vary / 2),
      type: "expense",
      accountId: "default",
      categoryId: "cat-utility",
      breakdownId: "bd-elec",
      storeName: "みどり電力",
      memo: "水道光熱費",
    });
    addSeedTx({
      date: ymd(curY, m, 22),
      amount: 19000 + Math.floor(vary / 3),
      type: "expense",
      accountId: "acc-wallet",
      categoryId: "cat-dining",
      breakdownId: "bd-lunch",
      storeName: "あさひ食堂",
      memo: "外食・カフェ",
    });
  }

  return docs;
}

const storeDocs = createSeedStore();
const listeners = new Set();
let retryingCallCount = 0;
let autoIdSeq = 1;

function cloneValue(value) {
  if (value instanceof Timestamp) {
    return new Timestamp(value.seconds, value.nanoseconds);
  }
  if (Array.isArray(value)) {
    return value.map(cloneValue);
  }
  if (value && typeof value === "object") {
    const out = {};
    for (const [k, v] of Object.entries(value)) {
      out[k] = cloneValue(v);
    }
    return out;
  }
  return value;
}

function makeDocSnap(id, data, fromCache = false) {
  const cloned = data ? cloneValue(data) : null;
  return {
    id,
    exists: () => cloned !== null,
    data: () => cloned,
    metadata: { fromCache, hasPendingWrites: false },
  };
}

function makeQuerySnap(items, fromCache = false) {
  const docs = items.map((item) => {
    const cloned = cloneValue(item.data);
    return {
      id: item.id,
      data: () => cloned,
      ref: { id: item.id, path: item.path },
    };
  });
  return {
    docs,
    size: docs.length,
    empty: docs.length === 0,
    metadata: { fromCache, hasPendingWrites: false },
  };
}

function getEffectiveDocData(docPath) {
  if (docPath === "users/preview-user-1" && getScenario() === "household") {
    return {
      householdId: null,
      displayName: "さくら",
      createdAt: Timestamp.fromDate(new Date()),
    };
  }
  const found = storeDocs.get(docPath);
  return found ? cloneValue(found) : null;
}

function compareValues(a, b) {
  const va = a instanceof Timestamp ? a.toMillis() : a;
  const vb = b instanceof Timestamp ? b.toMillis() : b;
  if (va === vb) return 0;
  if (va == null) return -1;
  if (vb == null) return 1;
  if (typeof va === "number" && typeof vb === "number") return va - vb;
  return String(va).localeCompare(String(vb));
}

function queryCollection(colPath, constraints = []) {
  const prefix = `${colPath}/`;
  let items = [];
  for (const [docPath, data] of storeDocs.entries()) {
    if (!docPath.startsWith(prefix)) continue;
    const remainder = docPath.slice(prefix.length);
    if (remainder.includes("/")) continue;
    items.push({ id: remainder, path: docPath, data });
  }

  for (const c of constraints) {
    if (c?.type === "where") {
      items = items.filter((item) => {
        const val = item.data?.[c.field];
        const cmp = compareValues(val, c.value);
        switch (c.op) {
          case "==":
            return val === c.value;
          case "!=":
            return val !== c.value;
          case ">=":
            return cmp >= 0;
          case "<=":
            return cmp <= 0;
          case ">":
            return cmp > 0;
          case "<":
            return cmp < 0;
          default:
            return true;
        }
      });
    }
  }

  const orderBys = constraints.filter((c) => c?.type === "orderBy");
  if (orderBys.length > 0) {
    items.sort((a, b) => {
      for (const ob of orderBys) {
        const cmp = compareValues(a.data?.[ob.field], b.data?.[ob.field]);
        if (cmp !== 0) return ob.dir === "desc" ? -cmp : cmp;
      }
      return b.id.localeCompare(a.id);
    });
  }

  const startAfterConstraint = constraints.find((c) => c?.type === "startAfter");
  if (startAfterConstraint?.docSnap) {
    const cursorId = startAfterConstraint.docSnap.id;
    const idx = items.findIndex((item) => item.id === cursorId);
    if (idx >= 0) {
      items = items.slice(idx + 1);
    }
  }

  const limitConstraint = constraints.find((c) => c?.type === "limit");
  if (limitConstraint && typeof limitConstraint.n === "number") {
    items = items.slice(0, limitConstraint.n);
  }

  return items;
}

// 実機の Firestore SDK と同じく、merge なしの新規書き込みに deleteField() が
// 混ざっていたら拒否する（iOS ではネイティブ例外でアプリごと落ちるため）。
function assertNoDeleteFieldWithoutMerge(data, options) {
  if (options?.merge || options?.mergeFields) return;
  for (const [key, val] of Object.entries(data ?? {})) {
    if (val && typeof val === "object" && val.__deleteField) {
      throw new Error(
        `preview: deleteField() は update か merge 付き set でのみ使えます (${key})`,
      );
    }
  }
}

function applyFieldTransform(existing, incoming) {
  const next = { ...(existing ?? {}) };
  for (const [key, val] of Object.entries(incoming ?? {})) {
    if (val && typeof val === "object" && val.__deleteField) {
      delete next[key];
    } else if (val && typeof val === "object" && typeof val.__increment === "number") {
      next[key] = (typeof next[key] === "number" ? next[key] : 0) + val.__increment;
    } else {
      next[key] = cloneValue(val);
    }
  }
  return next;
}

const pendingNotifyPaths = new Set();
let notifyScheduled = false;

function pathMatchesListener(listenerPath, changedPath) {
  if (!listenerPath || !changedPath) return true;
  return (
    listenerPath === changedPath ||
    changedPath.startsWith(`${listenerPath}/`) ||
    listenerPath.startsWith(`${changedPath}/`)
  );
}

function flushListeners() {
  notifyScheduled = false;
  const changed = Array.from(pendingNotifyPaths);
  pendingNotifyPaths.clear();
  for (const sub of listeners) {
    if (changed.some((p) => pathMatchesListener(sub.path, p))) {
      sub.emit();
    }
  }
}

function notifyListenersForPaths(paths) {
  for (const p of paths) {
    pendingNotifyPaths.add(p || "");
  }
  if (!notifyScheduled) {
    notifyScheduled = true;
    queueMicrotask(flushListeners);
  }
}

export function getFirestore() {
  return { __mock: true };
}

export function doc(parent, ...segments) {
  const basePath = parent && parent.path ? parent.path : "";
  const fullPath = [basePath, ...segments].filter(Boolean).join("/");
  if (parent?.type === "collection" && segments.length === 0) {
    const id = `mock-doc-${autoIdSeq++}`;
    return { type: "doc", path: `${basePath}/${id}`, id };
  }
  const parts = fullPath.split("/");
  return { type: "doc", path: fullPath, id: parts[parts.length - 1] ?? "" };
}

export function collection(parent, ...segments) {
  const basePath = parent && parent.path ? parent.path : "";
  const fullPath = [basePath, ...segments].filter(Boolean).join("/");
  return { type: "collection", path: fullPath, constraints: [] };
}

export function query(ref, ...constraints) {
  return {
    type: "query",
    path: ref?.path ?? "",
    constraints: [...(ref?.constraints ?? []), ...constraints],
  };
}

export function where(field, op, value) {
  return { type: "where", field, op, value };
}

export function orderBy(field, dir = "asc") {
  return { type: "orderBy", field, dir };
}

export function limit(n) {
  return { type: "limit", n };
}

export function startAfter(docSnap) {
  return { type: "startAfter", docSnap };
}

export function serverTimestamp() {
  return Timestamp.fromDate(new Date());
}

export function deleteField() {
  return { __deleteField: true };
}

export function increment(n) {
  return { __increment: n };
}

export async function getDocFromCache(ref) {
  const scenario = getScenario();
  if (
    scenario === "loading_server" ||
    scenario === "retrying" ||
    scenario === "error"
  ) {
    throw new Error("preview: cache miss");
  }
  const data = getEffectiveDocData(ref.path);
  return makeDocSnap(ref.id, data, true);
}

export async function getDoc(ref) {
  const scenario = getScenario();
  if (scenario === "loading_server") {
    return new Promise(() => {});
  }
  if (scenario === "retrying") {
    retryingCallCount += 1;
    if (retryingCallCount === 1) {
      throw new Error("preview: temporary network error");
    }
    return new Promise(() => {});
  }
  if (scenario === "error") {
    throw new Error("preview: offline");
  }
  return makeDocSnap(ref.id, getEffectiveDocData(ref.path), false);
}

export async function getDocFromServer(ref) {
  return getDoc(ref);
}

export async function getDocsFromCache(q) {
  const items = queryCollection(q.path ?? "", q.constraints ?? []);
  return makeQuerySnap(items, true);
}

export async function getDocs(q) {
  const items = queryCollection(q.path ?? "", q.constraints ?? []);
  return makeQuerySnap(items, false);
}

export async function getDocsFromServer(q) {
  return getDocs(q);
}

export function onSnapshot(refOrQuery, optionsOrNext, maybeNext) {
  const onNext =
    typeof optionsOrNext === "function" ? optionsOrNext : maybeNext;
  const sub = {
    active: true,
    path: refOrQuery?.path ?? "",
    emit() {
      if (!sub.active || !onNext) return;
      if (refOrQuery?.type === "doc") {
        onNext(
          makeDocSnap(
            refOrQuery.id,
            getEffectiveDocData(refOrQuery.path),
            false,
          ),
        );
      } else {
        const items = queryCollection(
          refOrQuery?.path ?? "",
          refOrQuery?.constraints ?? [],
        );
        onNext(makeQuerySnap(items, false));
      }
    },
  };
  listeners.add(sub);
  queueMicrotask(() => sub.emit());
  return () => {
    sub.active = false;
    listeners.delete(sub);
  };
}

export async function addDoc(colRef, data) {
  assertNoDeleteFieldWithoutMerge(data);
  const id = `mock-doc-${autoIdSeq++}`;
  const path = `${colRef.path}/${id}`;
  storeDocs.set(path, applyFieldTransform(null, data));
  notifyListenersForPaths([path]);
  return { id, path };
}

export async function setDoc(docRef, data, options) {
  assertNoDeleteFieldWithoutMerge(data, options);
  const existing = options?.merge ? storeDocs.get(docRef.path) : null;
  storeDocs.set(docRef.path, applyFieldTransform(existing, data));
  notifyListenersForPaths([docRef.path]);
}

export async function updateDoc(docRef, data) {
  const existing = storeDocs.get(docRef.path) ?? {};
  storeDocs.set(docRef.path, applyFieldTransform(existing, data));
  notifyListenersForPaths([docRef.path]);
}

export async function deleteDoc(docRef) {
  storeDocs.delete(docRef.path);
  notifyListenersForPaths([docRef.path]);
}

export function writeBatch() {
  const ops = [];
  const touchedPaths = [];
  return {
    set(docRef, data, options) {
      assertNoDeleteFieldWithoutMerge(data, options);
      touchedPaths.push(docRef.path);
      ops.push(() => {
        const existing = options?.merge ? storeDocs.get(docRef.path) : null;
        storeDocs.set(docRef.path, applyFieldTransform(existing, data));
      });
    },
    update(docRef, data) {
      touchedPaths.push(docRef.path);
      ops.push(() => {
        const existing = storeDocs.get(docRef.path) ?? {};
        storeDocs.set(docRef.path, applyFieldTransform(existing, data));
      });
    },
    delete(docRef) {
      touchedPaths.push(docRef.path);
      ops.push(() => {
        storeDocs.delete(docRef.path);
      });
    },
    async commit() {
      for (const op of ops) op();
      notifyListenersForPaths(touchedPaths);
    },
  };
}

export async function runTransaction(_db, updateFn) {
  const ops = [];
  const touchedPaths = [];
  const result = await updateFn({
    get: async (ref) => makeDocSnap(ref.id, getEffectiveDocData(ref.path), false),
    set(docRef, data, options) {
      assertNoDeleteFieldWithoutMerge(data, options);
      touchedPaths.push(docRef.path);
      ops.push(() => {
        const existing = options?.merge ? storeDocs.get(docRef.path) : null;
        storeDocs.set(docRef.path, applyFieldTransform(existing, data));
      });
    },
    update(docRef, data) {
      touchedPaths.push(docRef.path);
      ops.push(() => {
        const existing = storeDocs.get(docRef.path) ?? {};
        storeDocs.set(docRef.path, applyFieldTransform(existing, data));
      });
    },
    delete(docRef) {
      touchedPaths.push(docRef.path);
      ops.push(() => {
        storeDocs.delete(docRef.path);
      });
    },
  });
  for (const op of ops) op();
  notifyListenersForPaths(touchedPaths);
  return result;
}
