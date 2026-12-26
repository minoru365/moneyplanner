import type { CsvTransaction } from "./csvFormat";
import type { TransactionType } from "./firestore";

type CsvExportTransaction = {
  date: string;
  type: TransactionType;
  accountName?: string | null;
  categoryName?: string | null;
  breakdownName?: string | null;
  storeName?: string | null;
  amount: number;
  points?: number;
  memo?: string | null;
};

export function buildCsvRowsFromTransactions(
  transactions: CsvExportTransaction[],
): CsvTransaction[] {
  return transactions.map((transaction) => ({
    date: transaction.date,
    type: transaction.type,
    accountName: transaction.accountName ?? "",
    categoryName: transaction.categoryName ?? "",
    breakdownName: transaction.breakdownName ?? "",
    storeName: transaction.storeName ?? "",
    amount: transaction.amount,
    ...(transaction.points ? { points: transaction.points } : {}),
    memo: transaction.memo ?? "",
  }));
}
