import assert from "node:assert/strict";
import test from "node:test";

import {
  ALL_CATEGORY_ICON_OPTIONS,
  CATEGORY_ICON_GROUPS,
  findCategoryIconGroupId,
  isCategoryIconName,
  resolveCategoryIcon,
} from "../constants/CategoryIcons";

test("category icon catalog has unique names across all groups", () => {
  assert.ok(CATEGORY_ICON_GROUPS.length >= 6);
  assert.ok(ALL_CATEGORY_ICON_OPTIONS.length >= 30);
  const names = ALL_CATEGORY_ICON_OPTIONS.map((item) => item.name);
  assert.equal(new Set(names).size, names.length);
  for (const name of names) {
    assert.equal(isCategoryIconName(name), true);
  }
  assert.equal(isCategoryIconName("not.a.real.icon"), false);
  assert.equal(isCategoryIconName(""), false);
});

test("resolveCategoryIcon respects explicit icon, explicit dot-only, and legacy name fallback", () => {
  assert.equal(resolveCategoryIcon("airplane", "食費"), "airplane");
  assert.equal(resolveCategoryIcon("", "食費"), null);
  assert.equal(resolveCategoryIcon(null, "食費"), "fork.knife");
  assert.equal(resolveCategoryIcon(undefined, "給与所得"), "yensign.circle.fill");
  assert.equal(resolveCategoryIcon(undefined, "未知のカスタムカテゴリ"), null);
  assert.equal(resolveCategoryIcon("invalid.name", "食費"), "fork.knife");
});

test("findCategoryIconGroupId locates the owning group or falls back to first", () => {
  assert.equal(findCategoryIconGroupId("car.fill"), "transport");
  assert.equal(findCategoryIconGroupId("yensign.circle.fill"), "money");
  assert.equal(findCategoryIconGroupId(null), CATEGORY_ICON_GROUPS[0].id);
});
