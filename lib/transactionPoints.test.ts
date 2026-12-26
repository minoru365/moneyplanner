import assert from "node:assert/strict";
import test from "node:test";
import { isValidTransactionAmount } from "./transactionAmountValidation";
import {
  buildBalanceAdjustmentsForCreate,
  buildBalanceAdjustmentsForUpdate,
  buildBalanceAdjustmentsForDelete,
} from "./transactionBalance";
import {
  readPoints,
  pointsForWrite,
  sumPoints,
  pointUpdate,
  createPointFields,
} from "./transactionPoints";
import { buildCsvText } from "./csvFormat";
import { buildCsvRowsFromTransactions } from "./csvExportRows";
import { parseImportCsv } from "./csvImportParse";
import { resolveImportRows } from "./csvImportResolve";

test("旧取引と不正値は読み込み時に無視し、不正な保存は拒否", () => {
  assert.equal(readPoints("expense", undefined), 0);
  assert.equal(readPoints("income", 100), 0);
  for (const invalid of [-1, 1.2, 100000000, NaN, Infinity, "200", null]) {
    assert.equal(readPoints("expense", invalid), 0);
    assert.throws(() => pointsForWrite("expense", invalid));
  }
  assert.throws(() => pointsForWrite("income", 100));
  assert.equal(pointsForWrite("expense", 99999999), 99999999);
  assert.equal(pointsForWrite("expense", 0), 0);
});

test("旧版で収入に変えた行を支出に戻しても以前のポイントが復活しない", () => {
  const old = { type: "income", points: 50 };
  assert.equal(readPoints(old.type, old.points), 0);
  const restored = { ...old, ...pointUpdate("expense", undefined, old.type) };
  assert.equal(restored.points, 0);
  assert.deepEqual(pointUpdate("expense", 25, old.type), { points: 25 });
  assert.deepEqual(pointUpdate("income", undefined, "expense"), { points: 0 });
});

test("0円はメモか使用ポイントが必要。金額エラーをポイントで回避できない", () => {
  assert.ok(isValidTransactionAmount(0, "メモ"));
  assert.ok(isValidTransactionAmount(0, "", 200));
  assert.ok(!isValidTransactionAmount(0, " ", 0));
  for (const amount of [null, -1, NaN, 100000001]) {
    assert.ok(!isValidTransactionAmount(amount, "", 100));
  }
});

test("ポイント変更は残高に影響せず、集計は対象期間の支出だけ", () => {
  const tx = {
    accountId: "a",
    amount: 1000,
    type: "expense" as const,
    points: 200,
    date: "2026-02-01",
  };
  const edited = { ...tx, points: 500 };
  assert.deepEqual(buildBalanceAdjustmentsForCreate(tx), [
    { accountId: "a", delta: -1000 },
  ]);
  assert.deepEqual(buildBalanceAdjustmentsForUpdate(tx, edited), []);
  assert.deepEqual(buildBalanceAdjustmentsForDelete(edited), [
    { accountId: "a", delta: 1000 },
  ]);
  const rows = [
    tx,
    { ...edited, date: "2026-03-01" },
    { ...tx, type: "income" as const },
    { ...tx, date: "2025-01-01" },
  ];
  assert.equal(sumPoints(rows, "2026-02"), 200);
  assert.equal(sumPoints(rows, "2026"), 700);
});

const header = "日付,種別,口座,カテゴリ,内訳,店舗,金額,メモ";
test("ポイント未指定を旧取引に追加せず、明示した解除のみ上書きする", () => {
  assert.deepEqual(createPointFields("expense", 0), {});
  assert.deepEqual(createPointFields("expense", 77), { points: 77 });
  assert.deepEqual(pointUpdate("expense", undefined), {});
  assert.deepEqual(pointUpdate("income", undefined), {});
  assert.deepEqual(pointUpdate("expense", 0), { points: 0 });
  assert.deepEqual(pointUpdate("income", 0), { points: 0 });
});
test("旧版向けは8列で0円ポイント払いも読める。元のメモは変えない", () => {
  const row = {
    date: "2026-01-01",
    type: "expense" as const,
    accountName: "家計",
    categoryName: "食費",
    breakdownName: "",
    storeName: "",
    memo: "",
    amount: 0,
    points: 500,
  };
  const text = buildCsvText([row, { ...row, memo: "=値,例" }], "legacy");
  assert.equal(text.split("\r\n")[0], "\uFEFF" + header);
  const { rows, errors } = parseImportCsv(text);
  assert.deepEqual(errors, []);
  assert.equal(rows[0].memo, "使用ポイント 500 pt");
  assert.equal(rows[1].memo, "=値,例 / 使用ポイント 500 pt");
  assert.equal(row.memo, "");
  assert.equal(row.amount, 0);
});
const prefix = "2026-01-02,支出,家計,食費,昼,";
const masters = {
  accounts: [],
  categories: [],
  breakdowns: [],
  stores: [],
  defaultAccountId: "a",
};
for (const [h, row] of [
  [header.replace("店舗,", ""), "0,旧メモ"],
  [header, "店,0,旧メモ"],
  [header + ",ポイント", "店,0,旧メモ,"],
]) {
  test("旧形式または空欄 " + h, () => {
    const result = parseImportCsv(h + "\n" + prefix + row);
    assert.deepEqual(result.errors, []);
    assert.equal(result.rows[0].points ?? 0, 0);
    assert.equal(result.rows[0].memo, "旧メモ");
  });
}
for (const [amount, memo, points] of [
  [1000, "=割引,あり\n翌日", 200],
  [0, "", 99999999],
  [0, "\u2063P100\u2063記録", 0],
] as const) {
  test("CSV再出力 " + points, () => {
    const input = buildCsvText([
      {
        date: "2026-01-02",
        type: "expense",
        accountName: "家計",
        categoryName: "食費",
        breakdownName: "昼",
        storeName: "店",
        amount,
        memo,
        points,
      },
    ]);
    assert.ok(input.startsWith("\uFEFF" + header + ",ポイント\r\n"));
    const { errors, rows } = parseImportCsv(input);
    assert.deepEqual(errors, []);
    const [r] = resolveImportRows(rows, masters);
    assert.equal(r.points ?? 0, points);
    assert.equal(r.amount, amount);
    assert.equal(r.memo, memo.replace(/\r?\n/g, " "));
    assert.equal(buildCsvText(buildCsvRowsFromTransactions([r])), input);
  });
}
test("ポイントの不正値・列ずれ・収入扱いを拒否", () => {
  const h = header + ",ポイント\n";
  for (const bad of [
    "-1",
    "1.5",
    "1e2",
    "+2",
    "100000000",
    "=1",
    "2,3",
    "1pt",
    '"1,000"',
  ]) {
    assert.equal(
      parseImportCsv(h + prefix + "店,100,,200\n" + prefix + "店,100,," + bad)
        .errors[0].line,
      3,
    );
  }
  for (const csv of [
    header + "\n" + prefix + "店,100,,2",
    h + prefix + "店,100,",
    h + prefix.replace("支出", "収入") + "店,100,,2",
  ]) {
    assert.ok(parseImportCsv(csv).errors.length);
  }
});
