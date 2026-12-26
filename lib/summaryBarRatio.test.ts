import assert from "node:assert/strict";
import test from "node:test";

import {
  computeBarPercent,
  computeSummaryCardBarPercents,
  computeYearlyRowBarScales,
} from "./summaryBarRatio";

test("computeBarPercent clamps to 0..100 with visible floor for positive values", () => {
  assert.equal(computeBarPercent(0, 1000), 0);
  assert.equal(computeBarPercent(500, 0), 0);
  assert.equal(computeBarPercent(500, 1000), 50);
  assert.equal(computeBarPercent(1500, 1000), 100);
  assert.equal(computeBarPercent(-250, 1000), 25);
  assert.equal(computeBarPercent(1, 10000), 4);
});

test("computeSummaryCardBarPercents scales income, expense, and balance together", () => {
  assert.deepEqual(computeSummaryCardBarPercents(0, 0, 0), {
    income: 0,
    expense: 0,
    balance: 0,
  });
  assert.deepEqual(computeSummaryCardBarPercents(400000, 200000, 200000), {
    income: 100,
    expense: 50,
    balance: 50,
  });
  assert.deepEqual(computeSummaryCardBarPercents(100000, 250000, -150000), {
    income: 40,
    expense: 100,
    balance: 60,
  });
});

test("computeYearlyRowBarScales computes unified flow scale and absolute balance scale", () => {
  assert.deepEqual(computeYearlyRowBarScales([]), {
    maxFlow: 0,
    maxAbsBalance: 0,
  });
  assert.deepEqual(
    computeYearlyRowBarScales([
      { income: 300000, expense: 200000 },
      { income: 450000, expense: 210000 },
      { income: 100000, expense: 360000 },
    ]),
    {
      maxFlow: 450000,
      maxAbsBalance: 260000,
    },
  );
});
