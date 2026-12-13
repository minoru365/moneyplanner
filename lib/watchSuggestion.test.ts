import { strict as assert } from "node:assert";
import { test } from "node:test";

import { mergeWatchSuggestion, resolveNamedSuggestion } from "./watchSuggestion";

const categories = [
  { id: "food", name: "食費" },
  { id: "fun", name: "交際費" },
  { id: "daily", name: "日用品" },
];
const breakdowns = [
  { id: "lunch", name: "外食", categoryId: "food" },
  { id: "grocery", name: "食料品", categoryId: "food" },
  { id: "drink", name: "飲み会", categoryId: "fun" },
  { id: "fun-out", name: "外食", categoryId: "fun" },
];
const catalog = { categories, breakdowns };

test("names map back to real IDs and breakdowns are searched only in the chosen category", () => {
  assert.deepEqual(resolveNamedSuggestion("食費|外食", categories, breakdowns),
    { categoryId: "food", breakdownId: "lunch" });
  // 同名の内訳が別カテゴリにあっても、選んだカテゴリ側を使う
  assert.deepEqual(resolveNamedSuggestion("交際費|外食", categories, breakdowns),
    { categoryId: "fun", breakdownId: "fun-out" });
  // 全角区切り・括弧・前置きの行・余計な空白を許す
  assert.deepEqual(resolveNamedSuggestion("答えます\n「食費」｜ 食料品 。", categories, breakdowns),
    { categoryId: "food", breakdownId: "grocery" });
  // 内訳なし
  assert.deepEqual(resolveNamedSuggestion("日用品|なし", categories, breakdowns), { categoryId: "daily" });
  // 別カテゴリの内訳名は捨てる
  assert.deepEqual(resolveNamedSuggestion("日用品|飲み会", categories, breakdowns), { categoryId: "daily" });
  // 一意な部分一致は許す
  assert.deepEqual(resolveNamedSuggestion("食費カテゴリ|食料", categories, breakdowns),
    { categoryId: "food", breakdownId: "grocery" });
});

test("unknown, empty, ambiguous or malformed answers are ignored", () => {
  for (const raw of ["", "食費", "なし|なし", "|外食", "交通費|電車", "food|lunch", "費|外食"]) {
    assert.equal(resolveNamedSuggestion(raw, categories, breakdowns), null, raw);
  }
  assert.equal(resolveNamedSuggestion("食費|外食", [], []), null);
});

test("suggestions replace dictionary guesses but never manual or literal picks", () => {
  const draft = { token: "t1", categoryId: "food", breakdownId: "lunch", storeId: "lawson" };
  const reply = { available: true, categoryId: "fun", breakdownId: "drink" };
  assert.deepEqual(mergeWatchSuggestion(draft, "t1", reply, new Set(), catalog),
    { token: "t1", categoryId: "fun", breakdownId: "drink", storeId: "lawson" });
  assert.deepEqual(mergeWatchSuggestion(draft, "t1", reply, new Set(["category"]), catalog), draft);
  // 内訳を確定したら親カテゴリも固定
  assert.deepEqual(mergeWatchSuggestion(draft, "t1", reply, new Set(["breakdown"]), catalog), draft);
});

test("AI replies never touch the store or a new store name", () => {
  const draft = { token: "t1", categoryId: "food", newStoreName: "はなまる" };
  const reply = { available: true, categoryId: "food", storeId: "bar" } as Record<string, unknown>;
  assert.deepEqual(mergeWatchSuggestion(draft, "t1", reply, new Set(), catalog), draft);
});

test("category change without a matching breakdown clears the old breakdown", () => {
  const draft = { token: "t1", categoryId: "food", breakdownId: "lunch" };
  assert.deepEqual(mergeWatchSuggestion(draft, "t1", { available: true, categoryId: "fun" }, new Set(), catalog),
    { token: "t1", categoryId: "fun" });
  // 同じカテゴリならローカルの内訳を残す
  assert.deepEqual(mergeWatchSuggestion(draft, "t1", { available: true, categoryId: "food" }, new Set(), catalog), draft);
});

test("stale, timed-out, unavailable or foreign replies leave the draft unchanged", () => {
  const draft = { token: "t2", categoryId: "food" };
  const reply = { available: true, categoryId: "fun" };
  assert.deepEqual(mergeWatchSuggestion(draft, "t1", reply, new Set(), catalog), draft);
  assert.deepEqual(mergeWatchSuggestion(draft, undefined, reply, new Set(), catalog), draft);
  assert.deepEqual(mergeWatchSuggestion(draft, "t2", { available: false, categoryId: "fun" }, new Set(), catalog), draft);
  assert.deepEqual(mergeWatchSuggestion(draft, "t2", {}, new Set(), catalog), draft);
  assert.deepEqual(mergeWatchSuggestion(draft, "t2",
    { available: true, categoryId: "other-household", breakdownId: "drink" }, new Set(), catalog), draft);
});
