import { EncodingType, File, Paths } from "expo-file-system";
import * as Sharing from "expo-sharing";

import { buildCsvRowsFromTransactions } from "./csvExportRows";
import { buildCsvUtf8Base64, type CsvFormat } from "./csvFormat";
import { getAllTransactions, Transaction } from "./firestore";

export async function exportCSV(
  transactions?: Transaction[],
  format: CsvFormat = "points",
) {
  const data = transactions ?? (await getAllTransactions());
  const csvRows = buildCsvRowsFromTransactions(data);
  // UTF-16LE(buildCsvExcelBase64)はExcelがカンマ区切りを自動分割しない
  // （UTF-16はタブ区切りのみ自動分割）ため、UTF-8 BOM付きで出力する。
  const csvBase64 = buildCsvUtf8Base64(csvRows, format);
  const dateStr = new Date().toISOString().split("T")[0];
  const filename = `moneyplanner_${dateStr}${format === "legacy" ? "_legacy" : ""}.csv`;
  // 家計データ全件を含むファイルを端末に残さないよう、Paths.document ではなく
  // Paths.cache へ書き出し、共有完了（キャンセル含む）後に削除する。
  const file = new File(Paths.cache, filename);

  await file.write(csvBase64, {
    encoding: EncodingType.Base64,
  });

  try {
    if (await Sharing.isAvailableAsync()) {
      await Sharing.shareAsync(file.uri, {
        mimeType: "text/csv",
        dialogTitle: "CSVを共有",
        UTI: "public.comma-separated-values-text",
      });
    }
  } finally {
    try {
      if (file.exists) {
        file.delete();
      }
    } catch {
      // 一時ファイル削除失敗は無視
    }
  }
}
