import { File, Paths } from "expo-file-system";

import {
  parseCsvImportEntitlement,
  serializeCsvImportEntitlement,
} from "@/lib/csvImportPurchaseGate";

const ENTITLEMENT_FILE = "csv-import-entitlement.json";

function entitlementFile(): File {
  return new File(Paths.document, ENTITLEMENT_FILE);
}

/** 端末に保存済みのCSVインポート購入状態を読む。未保存・読込失敗は未購入扱い。
 *  本来の正はStoreKitのエンタイトルメントで、これは起動直後・オフライン時の
 *  表示用キャッシュ。復元導線（getAvailablePurchases）でいつでも再取得できる。 */
export async function loadCsvImportEntitlement(): Promise<boolean> {
  try {
    const file = entitlementFile();
    if (!file.exists) return false;
    const raw = await file.text();
    return parseCsvImportEntitlement(raw);
  } catch {
    return false;
  }
}

export async function saveCsvImportEntitlement(
  purchased: boolean,
): Promise<void> {
  try {
    await entitlementFile().write(serializeCsvImportEntitlement(purchased));
  } catch {
    // 保存失敗は致命的でない。次回は復元導線でStoreKitから再取得できる
  }
}
