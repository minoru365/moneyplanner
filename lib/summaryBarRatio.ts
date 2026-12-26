/**
 * 集計画面（月次・年次）の各数値セル背景バーグラフ比率（0〜100）を計算する純関数。
 */

export function computeBarPercent(value: number, max: number): number {
  const abs = Math.abs(value);
  if (!Number.isFinite(abs) || abs <= 0 || !Number.isFinite(max) || max <= 0) {
    return 0;
  }
  const ratio = Math.min(abs / max, 1);
  // 極小値でも 0 以外であればバーの存在が視認できるよう下限 4% を確保
  return Math.max(Math.round(ratio * 1000) / 10, 4);
}

export function computeSummaryCardBarPercents(
  income: number,
  expense: number,
  balance: number,
): { income: number; expense: number; balance: number } {
  const max = Math.max(income, expense, Math.abs(balance), 0);
  return {
    income: computeBarPercent(income, max),
    expense: computeBarPercent(expense, max),
    balance: computeBarPercent(balance, max),
  };
}

export function computeYearlyRowBarScales(
  rows: readonly { income: number; expense: number }[],
): { maxFlow: number; maxAbsBalance: number } {
  let maxFlow = 0;
  let maxAbsBalance = 0;
  for (const row of rows) {
    if (row.income > maxFlow) maxFlow = row.income;
    if (row.expense > maxFlow) maxFlow = row.expense;
    const absBal = Math.abs(row.income - row.expense);
    if (absBal > maxAbsBalance) maxAbsBalance = absBal;
  }
  return { maxFlow, maxAbsBalance };
}
