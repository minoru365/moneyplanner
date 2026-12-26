import { isValidPoints } from "./transactionPoints";

/** 取引金額の上限（1億円）。手入力・CSVインポートで共通。 */
export const MAX_TRANSACTION_AMOUNT = 100_000_000;

export function isValidTransactionAmount(
  amount: number | null,
  memo: string,
  points = 0,
): amount is number {
  if (
    amount === null ||
    !Number.isFinite(amount) ||
    !isValidPoints("expense", points)
  )
    return false;
  if (amount < 0) return false;
  if (amount > MAX_TRANSACTION_AMOUNT) return false;
  if (amount === 0) return memo.trim().length > 0 || points > 0;
  return true;
}
