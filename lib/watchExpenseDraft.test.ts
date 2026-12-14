import { strict as assert } from "node:assert";
import { test } from "node:test";

import { watchExpenseDraft } from "./watchExpenseDraft";

const food = { id: "food", name: "食費", type: "expense" } as const;
const categories = [food, { id: "bus", name: "交通費", type: "expense" }] as const;

test("Watch dictation yields only a confirmation draft, including on retry", () => {
  for (const input of ["スーパーで3,280円", "スーパーで ３，２８０ 円。", "食費 3280円", "3,280円 食費"]) {
    assert.deepEqual(watchExpenseDraft(input, categories), {
      status: "confirm", amount: 3280, categoryId: "food",
    });
  }
});

test("uses the supplied expense categories and respects the inclusive limit", () => {
  assert.deepEqual(watchExpenseDraft("交通費で100,000,000円", categories), {
    status: "confirm", amount: 100_000_000, categoryId: "bus",
  });
});

test("does not guess missing, duplicate or income-only categories", () => {
  for (const list of [[], [food, { ...food, id: "second" }], [{ ...food, type: "income" as const }]]) {
    assert.deepEqual(watchExpenseDraft("スーパーで1円", list), { status: "chooseCategory", amount: 1 });
  }
  for (const input of ["1円", "雑貨で1円"]) {
    assert.deepEqual(watchExpenseDraft(input, categories), { status: "chooseCategory", amount: 1 });
  }
});

test("rejects ambiguous, malformed and out-of-range amounts without retaining speech", () => {
  for (const input of [
    "", "食費", "食費0円", "100000001円", "食費123", "食費-100円", "食費−100円",
    "食費1.5円", "食費1,00円", "食費1万2000円", "100円と200円", "100円 200",
    "昨日2個で300円", "食費1 000円", "食費マイナス100円", "食費100円引き",
    "約100円", "100円オフ", "100円OFF", "およそ100円", "100円くらい",
    "食費で約100円", "100円値引き", "100円割引", "100円前後",
  ]) {
    assert.deepEqual(watchExpenseDraft(input, categories), { status: "retry" }, input);
  }
});

test("guesses category, breakdown and store from household masters and Japanese dictionary", () => {
  const breakdowns = [
    { id: "bd-out", categoryId: "food", name: "外食" },
    { id: "bd-lunch", categoryId: "food", name: "昼食" },
    { id: "bd-conv", categoryId: "food", name: "コンビニ" },
  ] as const;
  const stores = [
    { id: "st-lawson", name: "ローソン", categoryId: "food" },
    { id: "st-yakiniku", name: "牛角", categoryId: null },
  ] as const;

  assert.deepEqual(watchExpenseDraft("焼肉5000円", categories, breakdowns, stores), {
    status: "confirm", amount: 5000, categoryId: "food", breakdownId: "bd-out",
  });
  assert.deepEqual(watchExpenseDraft("ローソンで昼飯800円", categories, breakdowns, stores), {
    status: "confirm", amount: 800, categoryId: "food", breakdownId: "bd-conv", storeId: "st-lawson",
  });
  assert.deepEqual(watchExpenseDraft("牛角で5000円", categories, breakdowns, stores), {
    status: "chooseCategory", amount: 5000, storeId: "st-yakiniku",
  });
  assert.deepEqual(watchExpenseDraft("電車で1,200円", categories, breakdowns, stores), {
    status: "confirm", amount: 1200, categoryId: "bus",
  });

  // 昼飯などの食事系は、外食系の内訳が無くてもカフェに誤爆しない。
  const cafeOnlyBreakdowns = [
    { id: "bd-groceries", categoryId: "food", name: "食料品" },
    { id: "bd-cafe", categoryId: "food", name: "カフェ" },
  ] as const;
  assert.deepEqual(watchExpenseDraft("昼飯で5000円", categories, cafeOnlyBreakdowns, []), {
    status: "confirm", amount: 5000, categoryId: "food",
  });
  assert.deepEqual(watchExpenseDraft("スタバで600円", categories, cafeOnlyBreakdowns, []), {
    status: "confirm", amount: 600, categoryId: "food", breakdownId: "bd-cafe",
  });
});
