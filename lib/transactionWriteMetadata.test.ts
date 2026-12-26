import assert from "node:assert/strict";
import test from "node:test";

import {
  buildCategoryIconSnapshotForCreate,
  buildTransactionWriteMetadata,
} from "./transactionWriteMetadata";

test("buildTransactionWriteMetadata uses selected master names for offline-safe writes", () => {
  assert.deepEqual(
    buildTransactionWriteMetadata({
      accountName: "共有財布",
      categoryName: "食費",
      categoryColor: "#C62828",
      breakdownName: "外食",
      storeName: "定食屋",
    }),
    {
      accountName: "共有財布",
      categoryName: "食費",
      categoryColor: "#C62828",
      breakdownName: "外食",
      storeName: "定食屋",
    },
  );
});

test("buildTransactionWriteMetadata fills safe fallbacks", () => {
  assert.deepEqual(buildTransactionWriteMetadata({}), {
    accountName: "家計",
    categoryName: "未分類",
    categoryColor: "#666666",
    breakdownName: "",
    storeName: "",
  });
});

test("buildCategoryIconSnapshotForCreate omits the key when the category has no icon", () => {
  const metadata = buildTransactionWriteMetadata({ categoryName: "食費" });
  assert.deepEqual(buildCategoryIconSnapshotForCreate(metadata), {});
});

test("buildCategoryIconSnapshotForCreate keeps the icon, including an explicit empty one", () => {
  assert.deepEqual(
    buildCategoryIconSnapshotForCreate({ categoryIcon: "cart.fill" }),
    { categoryIconSnapshot: "cart.fill" },
  );
  assert.deepEqual(buildCategoryIconSnapshotForCreate({ categoryIcon: null }), {
    categoryIconSnapshot: "",
  });
});
