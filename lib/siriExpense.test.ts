import assert from "node:assert/strict";
import test from "node:test";

import {
  buildSiriAiCatalog,
  buildSiriStoreOptions,
  parseSiriExpenseInput,
} from "./siriExpense";
import {
  clearPendingSiriExpense,
  consumePendingSiriExpense,
  getPendingSiriExpense,
  setPendingSiriExpense,
  SIRI_PENDING_TTL_MS,
} from "./siriPendingStore";

const categories = [
  { id: "food", name: "食費", type: "expense" as const },
  { id: "daily", name: "日用品", type: "expense" as const },
  { id: "salary", name: "給与", type: "income" as const },
];

const breakdowns = [
  { id: "bd-out", categoryId: "food", name: "外食" },
  { id: "bd-conv", categoryId: "food", name: "コンビニ" },
  { id: "bd-daily", categoryId: "daily", name: "洗剤" },
];

test("parseSiriExpenseInput parses store, category, breakdown and tracks literal matches", () => {
  const stores = buildSiriStoreOptions(
    [
      {
        type: "expense",
        storeName: "ローソン",
        categoryId: "food",
        date: "2026-12-10",
        createdAt: "2026-12-10T12:00:00.000Z",
      },
      {
        type: "expense",
        storeName: "   ",
        categoryId: "food",
        date: "2026-12-11",
        createdAt: "2026-12-11T12:00:00.000Z",
      },
    ],
    categories,
  );
  assert.equal(stores.length, 1);

  const parsed = parseSiriExpenseInput("ローソンで800円", categories, breakdowns, stores);
  assert.equal(parsed.status, "draft");
  assert.equal(parsed.amount, 800);
  assert.equal(parsed.categoryId, "food");
  assert.equal(parsed.breakdownId, "bd-conv");
  assert.equal(parsed.storeName, "ローソン");
  assert.equal(parsed.numericOnly, false);
  // 店舗名は発話にそのまま含まれるが、カテゴリ・内訳は辞書／店舗からの推測なのでAI上書き可。
  assert.equal(parsed.literal.has("store"), true);
  assert.equal(parsed.literal.has("category"), false);
  assert.equal(parsed.literal.has("breakdown"), false);
});

test("parseSiriExpenseInput accepts numeric-only input and marks literal category/breakdown", () => {
  const numeric = parseSiriExpenseInput("1,200", categories, breakdowns, []);
  assert.equal(numeric.status, "draft");
  assert.equal(numeric.amount, 1200);
  assert.equal(numeric.categoryId, undefined);
  assert.equal(numeric.numericOnly, true);

  const literal = parseSiriExpenseInput("食費の外食 950円", categories, breakdowns, []);
  assert.equal(literal.status, "draft");
  assert.equal(literal.categoryId, "food");
  assert.equal(literal.breakdownId, "bd-out");
  assert.equal(literal.literal.has("category"), true);
  assert.equal(literal.literal.has("breakdown"), true);
});

test("parseSiriExpenseInput rejects invalid or overlong inputs", () => {
  assert.deepEqual(parseSiriExpenseInput("", categories, breakdowns, []), { status: "retry" });
  assert.deepEqual(parseSiriExpenseInput("ローソンでお茶", categories, breakdowns, []), {
    status: "retry",
  });
  assert.deepEqual(parseSiriExpenseInput(`${"あ".repeat(161)}800円`, categories, breakdowns, []), {
    status: "retry",
  });
});

test("buildSiriAiCatalog filters blank and income items and respects caps", () => {
  const manyCats = Array.from({ length: 60 }, (_, i) => ({
    id: `c${i}`,
    name: i === 0 ? "   " : `カテゴリ${i}`,
    type: "expense" as const,
  }));
  const parsed = JSON.parse(
    buildSiriAiCatalog("siri:h1", [...manyCats, ...categories], breakdowns),
  );
  assert.equal(parsed.scope, "siri:h1");
  assert.equal(parsed.categories.length, 50);
  assert.ok(parsed.categories.every((c: { id: string; name: string }) => c.id !== "salary" && c.name.trim().length > 0));
});

test("siriPendingStore consumes only for matching household, expires after TTL, and clears cleanly", () => {
  clearPendingSiriExpense();
  setPendingSiriExpense("ローソンで800円", "house-1", 1000);
  assert.equal(getPendingSiriExpense("house-2", 1000), null);
  assert.equal(consumePendingSiriExpense("house-2", 1000), null);
  assert.ok(getPendingSiriExpense("house-1", 1000) !== null);

  const consumed = consumePendingSiriExpense("house-1", 1000);
  assert.equal(consumed?.text, "ローソンで800円");
  assert.equal(getPendingSiriExpense("house-1", 1000), null);

  setPendingSiriExpense("カフェで500円", "house-1", 2000);
  assert.equal(
    consumePendingSiriExpense("house-1", 2000 + SIRI_PENDING_TTL_MS + 1),
    null,
  );
  assert.equal(getPendingSiriExpense("house-1", 2000 + SIRI_PENDING_TTL_MS + 1), null);

  setPendingSiriExpense("カフェで500円", "house-1", 3000);
  clearPendingSiriExpense();
  assert.equal(getPendingSiriExpense("house-1", 3000), null);
});
