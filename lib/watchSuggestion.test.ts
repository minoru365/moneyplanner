import { strict as assert } from "node:assert";
import { test } from "node:test";

import { mergeWatchSuggestion, resolveAliasedSuggestion } from "./watchSuggestion";

const categories = [
  { id: "food", name: "食費" },
  { id: "fun", name: "交際費" },
];
const breakdowns = [
  { id: "lunch", name: "昼ご飯", categoryId: "food" },
  { id: "drink", name: "飲み会", categoryId: "fun" },
];
const stores = [
  { id: "lawson", name: "ローソン", categoryId: "food" },
  { id: "bar", name: "鳥貴族", categoryId: null },
];
const catalog = { categories, breakdowns, stores };

test("aliases map back to real IDs and breakdowns follow their category", () => {
  assert.deepEqual(resolveAliasedSuggestion('{"category":"c1","breakdown":"b1","store":"s1"}', categories, breakdowns, stores),
    { categoryId: "food", breakdownId: "lunch", storeId: "lawson" });
  // 内訳だけでも親カテゴリを補う
  assert.deepEqual(resolveAliasedSuggestion('答え: {"category":null,"breakdown":"b2","store":null}', categories, breakdowns, stores),
    { categoryId: "fun", breakdownId: "drink" });
  // カテゴリと食い違う内訳は捨てる
  assert.deepEqual(resolveAliasedSuggestion('{"category":"c1","breakdown":"b2","store":null}', categories, breakdowns, stores),
    { categoryId: "food" });
  // 店舗のカテゴリで補う
  assert.deepEqual(resolveAliasedSuggestion('{"category":null,"breakdown":null,"store":"s1"}', categories, breakdowns, stores),
    { categoryId: "food", storeId: "lawson" });
});

test("unknown, out-of-range, malformed or raw-ID answers are ignored", () => {
  for (const raw of [
    "", "null", "{broken", '{"category":"c9","breakdown":"b0","store":"s3"}',
    '{"category":"food","breakdown":"lunch","store":"lawson"}', '{"category":"c+1"}', '{"category":"c1.0"}',
  ]) {
    assert.equal(resolveAliasedSuggestion(raw, categories, breakdowns, stores), null, raw);
  }
  assert.equal(resolveAliasedSuggestion('{"category":"c1"}', [], [], []), null);
});

test("suggestions replace local guesses but never manual picks", () => {
  const draft = { token: "t1", categoryId: "food", breakdownId: "lunch" };
  const reply = { available: true, categoryId: "fun", breakdownId: "drink", storeId: "bar" };
  assert.deepEqual(mergeWatchSuggestion(draft, "t1", reply, new Set(), catalog),
    { token: "t1", categoryId: "fun", breakdownId: "drink", storeId: "bar" });
  assert.deepEqual(mergeWatchSuggestion(draft, "t1", reply, new Set(["category"]), catalog),
    { token: "t1", categoryId: "food", breakdownId: "lunch", storeId: "bar" });
  // 内訳を手で選んだら親カテゴリも固定
  assert.deepEqual(mergeWatchSuggestion(draft, "t1", reply, new Set(["breakdown"]), catalog),
    { token: "t1", categoryId: "food", breakdownId: "lunch", storeId: "bar" });
  assert.deepEqual(mergeWatchSuggestion({ token: "t1", storeId: "lawson" }, "t1", reply, new Set(["store"]), catalog),
    { token: "t1", storeId: "lawson", categoryId: "fun", breakdownId: "drink" });
});

test("an AI store suggestion replaces an unconfirmed new store name", () => {
  const draft = { token: "t1", categoryId: "food", newStoreName: "はなまる" };
  assert.deepEqual(mergeWatchSuggestion(draft, "t1", { available: true, storeId: "bar" }, new Set(), catalog),
    { token: "t1", categoryId: "food", storeId: "bar" });
  assert.deepEqual(mergeWatchSuggestion(draft, "t1", { available: true, storeId: "bar" }, new Set(["store"]), catalog), draft);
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
    { available: true, categoryId: "other-household", breakdownId: "drink", storeId: 7 }, new Set(), catalog), draft);
});
