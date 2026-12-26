import assert from "node:assert/strict";
import test from "node:test";

import {
  buildCategorySavePlan,
  generateClientCategoryId,
} from "./categorySavePlan";

test("generateClientCategoryId returns a 20-char Firestore-compatible alphanumeric id", () => {
  const id = generateClientCategoryId();
  assert.equal(id.length, 20);
  assert.match(id, /^[A-Za-z0-9]{20}$/);
});

test("buildCategorySavePlan uses pre-generated id for create with budget and never falls back to unknown on retry", () => {
  const pendingCreateId = "catClientId123456789";

  const firstAttempt = buildCategorySavePlan({
    editingId: null,
    pendingCreateId,
    activeType: "expense",
    trimmedBudget: "30000",
    initialBudget: "",
    parsedBudgetAmount: 30000,
  });
  assert.deepEqual(firstAttempt, {
    mode: "create",
    targetCategoryId: pendingCreateId,
    budgetAction: { kind: "set", amount: 30000 },
  });

  // 失敗後の再試行でも同じIDを冪等に再利用し、重複カテゴリを作らない
  const retryAttempt = buildCategorySavePlan({
    editingId: null,
    pendingCreateId,
    activeType: "expense",
    trimmedBudget: "35000",
    initialBudget: "",
    parsedBudgetAmount: 35000,
  });
  assert.equal(retryAttempt.targetCategoryId, firstAttempt.targetCategoryId);
  assert.deepEqual(retryAttempt.budgetAction, { kind: "set", amount: 35000 });
});

test("buildCategorySavePlan skips budget write when editing without budget change", () => {
  const plan = buildCategorySavePlan({
    editingId: "cat-food",
    activeType: "expense",
    trimmedBudget: "55000",
    initialBudget: "55000",
    parsedBudgetAmount: 55000,
  });
  assert.deepEqual(plan, {
    mode: "update",
    targetCategoryId: "cat-food",
    budgetAction: { kind: "unchanged" },
  });
});

test("buildCategorySavePlan batches budget delete when clearing an existing budget", () => {
  const plan = buildCategorySavePlan({
    editingId: "cat-food",
    activeType: "expense",
    trimmedBudget: "",
    initialBudget: "55000",
    parsedBudgetAmount: null,
  });
  assert.deepEqual(plan, {
    mode: "update",
    targetCategoryId: "cat-food",
    budgetAction: { kind: "delete" },
  });
});

test("buildCategorySavePlan never touches budgets for income categories", () => {
  const plan = buildCategorySavePlan({
    editingId: "cat-salary",
    activeType: "income",
    trimmedBudget: "10000",
    initialBudget: "",
    parsedBudgetAmount: 10000,
  });
  assert.deepEqual(plan, {
    mode: "update",
    targetCategoryId: "cat-salary",
    budgetAction: { kind: "unchanged" },
  });
});
