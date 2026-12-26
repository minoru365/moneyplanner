export type TransactionWriteMetadataInput = {
  accountName?: string | null;
  categoryName?: string | null;
  categoryColor?: string | null;
  categoryIcon?: string | null;
  breakdownName?: string | null;
  storeName?: string | null;
};

export type TransactionWriteMetadata = {
  accountName: string;
  categoryName: string;
  categoryColor: string;
  categoryIcon?: string | null;
  breakdownName: string;
  storeName: string;
};

function nonEmptyOr(
  value: string | null | undefined,
  fallback: string,
): string {
  const trimmed = value?.trim() ?? "";
  return trimmed || fallback;
}

export function buildTransactionWriteMetadata(
  input: TransactionWriteMetadataInput,
): TransactionWriteMetadata {
  return {
    accountName: nonEmptyOr(input.accountName, "家計"),
    categoryName: nonEmptyOr(input.categoryName, "未分類"),
    categoryColor: nonEmptyOr(input.categoryColor, "#666666"),
    ...(input.categoryIcon !== undefined
      ? { categoryIcon: input.categoryIcon }
      : {}),
    breakdownName: input.breakdownName?.trim() ?? "",
    storeName: input.storeName?.trim() ?? "",
  };
}

/**
 * 取引の新規作成（merge なしの set）用のアイコンスナップショット。
 * アイコン未設定ならキーごと省く。merge なしの set に deleteField() を渡すと、
 * iOS の Firestore SDK がネイティブ例外を投げてアプリごと落ちるため使わない。
 */
export function buildCategoryIconSnapshotForCreate(
  metadata: Pick<TransactionWriteMetadata, "categoryIcon">,
): { categoryIconSnapshot?: string } {
  return metadata.categoryIcon !== undefined
    ? { categoryIconSnapshot: metadata.categoryIcon ?? "" }
    : {};
}
