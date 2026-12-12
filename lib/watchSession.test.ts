import { strict as assert } from "node:assert";
import { test } from "node:test";
import {
  buildWatchMasters, syncWatchQueue, validateWatchWrite, WATCH_CATALOG_LIMITS, WatchReviewError, type WatchWrite,
} from "./watchSession";

const category = { id: "food", name: "食費", type: "expense" as const };
const row = { token: "watch-47AB0011-55AA-4333-A111-EEEEEEEEEEEE", date: "2026-12-12",
  amount: 3280, account: "現金", category };
const context = { scope: "current", account: "現金", categories: [category] };

test("wrong binding, invalid amounts, IDs and dates do not write", async () => {
  const writes: WatchWrite[] = [];
  const sync = (rows: unknown[], scope = "current") =>
    syncWatchQueue(context, { scope, rows }, () => true, async w => { writes.push(w); });
  await sync([row], "previous");
  for (const patch of [{ token: "../foo" }, { date: "2026-02-30" }, { amount: 0 },
    { amount: 3.5 }, { amount: 100000001 }, { amount: "123" }, { category: { ...category, id: "x/y" } },
    { category: { ...category, type: "income" } }, { account: "" }]) {
    await sync([{ ...row, ...patch }]);
  }
  assert.equal(writes.length, 0);
  assert.deepEqual(await sync([row, row]), [row.token]);
  assert.equal(writes.length, 1);
});

test("partial failures stay pending and scope loss suppresses acknowledgements", async () => {
  const next = { ...row, token: row.token.replace("47AB", "57AB") };
  const message = { scope: "current", rows: [row, next] };
  assert.deepEqual(await syncWatchQueue(context, message, () => true, async w => {
    if (w.token === row.token) throw new Error("offline");
  }), [next.token]);
  let live = true;
  assert.deepEqual(await syncWatchQueue(context, message, () => live, async () => { live = false; }), []);
});

test("no replay after deletion, ownership conflict or master change", () => {
  const w = row;
  const prior = { createdBy: "u", date: w.date, amount: w.amount, type: "expense",
    accountId: "default", categoryId: "food" };
  const check = (existing?: object, account = "現金", name = "食費") =>
    validateWatchWrite(w, "u", "default", existing, account, { name, type: "expense" });
  assert.equal(check(), "create");
  assert.equal(check(prior), "existing");
  assert.throws(() => check({ ...prior, deleted: true }));
  assert.throws(() => check({ ...prior, createdBy: "other" }));
  assert.throws(() => check(undefined, "変更済"));
  assert.throws(() => check(undefined, "現金", "変更済"));

  const withMeta: WatchWrite = {
    ...row,
    breakdown: { id: "bd1", categoryId: "food", name: "外食" },
    store: { id: "st1", name: "ローソン" },
  };
  assert.equal(
    validateWatchWrite(
      withMeta, "u", "default", undefined, "現金", { name: "食費", type: "expense" },
      { name: "外食", categoryId: "food" }, { name: "ローソン" },
    ),
    "create",
  );
  assert.equal(
    validateWatchWrite(
      withMeta, "u", "default", { ...prior, breakdownId: "bd1", storeId: "st1" },
      "現金", { name: "食費", type: "expense" },
    ),
    "existing",
  );
  assert.throws(() => validateWatchWrite(
    withMeta, "u", "default", { ...prior, breakdownId: "other", storeId: "st1" },
    "現金", { name: "食費", type: "expense" },
  ));
  assert.throws(() => validateWatchWrite(
    withMeta, "u", "default", undefined, "現金", { name: "食費", type: "expense" },
    { name: "変更済", categoryId: "food" }, { name: "ローソン" },
  ));
  assert.throws(() => validateWatchWrite(
    withMeta, "u", "default", undefined, "現金", { name: "食費", type: "expense" },
    { name: "外食", categoryId: "food" }, { name: "変更済" },
  ));
});

test("new store names are validated and cannot be combined with an existing store", async () => {
  const writes: WatchWrite[] = [];
  const sync = (rows: unknown[]) =>
    syncWatchQueue(context, { scope: "current", rows }, () => true, async w => { writes.push(w); });
  for (const newStoreName of ["", " はなまる亭", "はなまる亭 ", "a".repeat(41), "改\n行", 12]) {
    await sync([{ ...row, newStoreName }]);
  }
  await sync([{ ...row, newStoreName: "はなまる亭", store: { id: "st1", name: "ローソン" } }]);
  assert.equal(writes.length, 0);
  assert.deepEqual(await sync([{ ...row, newStoreName: "a".repeat(40) }]), [row.token]);
  assert.deepEqual(await sync([{ ...row, newStoreName: "はなまる亭" }]), [row.token]);
  assert.equal(writes.at(-1)?.newStoreName, "はなまる亭");
});

test("revision numbers must be small non-negative integers", async () => {
  const writes: WatchWrite[] = [];
  const sync = (rows: unknown[]) =>
    syncWatchQueue(context, { scope: "current", rows }, () => true, async w => { writes.push(w); });
  for (const rev of [-1, 1.5, "2", 1001]) await sync([{ ...row, rev }]);
  assert.equal(writes.length, 0);
  assert.deepEqual(await sync([{ ...row, rev: 3 }]), [row.token]);
  assert.deepEqual(await sync([row]), [row.token]);
});

test("Watch masters skip blank names and are capped, keeping recently used stores", () => {
  const doc = (id: string, data: Record<string, unknown>) => ({ id, data: () => data });
  const masters = buildWatchMasters(
    [doc("food", { name: "食費" }), doc("blank", { name: "  " }), doc("num", { name: 3 })],
    [doc("b1", { name: "外食", categoryId: "food" }), doc("b2", { name: " ", categoryId: "food" }),
      doc("b3", { name: "孤児", categoryId: "blank" })],
    [doc("s1", { name: "古い店", lastUsedAt: { toMillis: () => 1 } }), doc("s2", { name: "", lastUsedAt: 9 }),
      doc("s3", { name: "新しい店", categoryId: "blank", lastUsedAt: { toMillis: () => 5 } })],
  );
  assert.deepEqual(masters.categories, [{ id: "food", name: "食費", type: "expense" }]);
  assert.deepEqual(masters.breakdowns, [{ id: "b1", categoryId: "food", name: "外食" }]);
  assert.deepEqual(masters.stores, [
    { id: "s3", name: "新しい店", categoryId: null }, { id: "s1", name: "古い店", categoryId: null },
  ]);

  const many = (n: number, make: (i: number) => ReturnType<typeof doc>) => Array.from({ length: n }, (_, i) => make(i));
  // Firestoreの自動ID（20文字）と、12文字程度の日本語名で見積もる
  const id = (p: string, i: number) => (p + i).padEnd(20, "x");
  const name = (p: string, i: number) => (p + i).padEnd(12, "名");
  const big = buildWatchMasters(
    many(WATCH_CATALOG_LIMITS.categories + 5, i => doc(id("c", i), { name: name("カテゴリ", i) })),
    many(WATCH_CATALOG_LIMITS.breakdowns + 5, i => doc(id("b", i), { name: name("内訳", i), categoryId: id("c", 0) })),
    many(WATCH_CATALOG_LIMITS.stores + 5, i => doc(id("s", i), { name: name("店", i), categoryId: id("c", 0), lastUsedAt: i })),
  );
  assert.equal(big.categories.length, WATCH_CATALOG_LIMITS.categories);
  assert.equal(big.breakdowns.length, WATCH_CATALOG_LIMITS.breakdowns);
  assert.equal(big.stores.length, WATCH_CATALOG_LIMITS.stores);
  assert.equal(big.stores[0].id, id("s", WATCH_CATALOG_LIMITS.stores + 4));
  // 上限いっぱいでも連携情報はWatchへ送れる大きさに収まる
  assert.ok(new TextEncoder().encode(JSON.stringify(big)).length < 48 * 1024);
});

test("review reasons tell the Watch whether re-picking is safe", () => {
  const prior = { createdBy: "u", date: row.date, amount: row.amount, type: "expense",
    accountId: "default", categoryId: "food" };
  const reason = (fn: () => unknown) => {
    try {
      fn();
    } catch (error) {
      return error instanceof WatchReviewError ? error.reason : "other";
    }
    return "none";
  };
  const food = { name: "食費", type: "expense" };
  assert.equal(reason(() => validateWatchWrite(row, "u", "default", { ...prior, deleted: true }, "現金", food)), "conflict");
  assert.equal(reason(() => validateWatchWrite(row, "u", "default", undefined, "変更済", food)), "account");
  assert.equal(reason(() => validateWatchWrite(row, "u", "default", undefined, "現金", undefined)), "category");
  const withBreakdown = { ...row, breakdown: { id: "bd1", categoryId: "food", name: "外食" } };
  assert.equal(reason(() => validateWatchWrite(withBreakdown, "u", "default", undefined, "現金", food)), "breakdown");
  const withStore = { ...row, store: { id: "st1", name: "ローソン" } };
  assert.equal(reason(() => validateWatchWrite(withStore, "u", "default", undefined, "現金", food)), "store");
});

test("a new store reuses a same-name store and retries match by name, not by ID", () => {
  const w = { ...row, newStoreName: "Hanamaru" };
  const food = { name: "食費", type: "expense" };
  const prior = { createdBy: "u", date: row.date, amount: row.amount, type: "expense",
    accountId: "default", categoryId: "food", storeId: "random-id", storeNameSnapshot: "hanamaru" };
  // 作成予定（未作成）でも、同名の既存店舗でも反映できる
  assert.equal(validateWatchWrite(w, "u", "default", undefined, "現金", food, undefined, undefined), "create");
  assert.equal(validateWatchWrite(w, "u", "default", undefined, "現金", food, undefined, { name: "hanamaru" }), "create");
  // 同じIDに別名の店舗がある（衝突）なら登録しない
  assert.throws(() => validateWatchWrite(w, "u", "default", undefined, "現金", food, undefined, { name: "別の店" }));
  // 応答喪失後の再送は店舗名スナップショットで判定
  assert.equal(validateWatchWrite(w, "u", "default", prior, "現金", food), "existing");
  assert.throws(() => validateWatchWrite(w, "u", "default", { ...prior, storeNameSnapshot: "別の店" }, "現金", food));
});
