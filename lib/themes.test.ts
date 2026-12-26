import assert from "node:assert/strict";
import test from "node:test";

import {
  defaultThemeId,
  isThemeId,
  THEME_IDS,
  THEMES,
} from "../constants/Themes";
import {
  parseThemePreference,
  serializeThemePreference,
} from "./themePreferenceFormat";

function luminance(hex: string): number {
  const c = hex.replace("#", "");
  const channel = (i: number) => {
    const v = parseInt(c.substring(i, i + 2), 16) / 255;
    return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4);
  };
  return 0.2126 * channel(0) + 0.7152 * channel(2) + 0.0722 * channel(4);
}

function contrastRatio(a: string, b: string): number {
  const l1 = luminance(a);
  const l2 = luminance(b);
  const [hi, lo] = l1 > l2 ? [l1, l2] : [l2, l1];
  return (hi + 0.05) / (lo + 0.05);
}

test("all themes meet contrast requirements across light and dark modes", () => {
  for (const theme of Object.values(THEMES)) {
    for (const surface of [theme.background, theme.card]) {
      assert.ok(
        contrastRatio(theme.text, surface) >= 7,
        `${theme.id}: text on ${surface} (${contrastRatio(theme.text, surface).toFixed(2)})`,
      );
      assert.ok(
        contrastRatio(theme.subText, surface) >= 4.5,
        `${theme.id}: subText on ${surface} (${contrastRatio(theme.subText, surface).toFixed(2)})`,
      );
      for (const accent of [
        theme.tint,
        theme.income,
        theme.expense,
        theme.warning,
        theme.exceeded,
        theme.safe,
        theme.danger,
      ]) {
        assert.ok(
          contrastRatio(accent, surface) >= 3.5,
          `${theme.id}: accent ${accent} on ${surface} (${contrastRatio(accent, surface).toFixed(2)})`,
        );
      }
    }

    // セカンダリ面上の本文・補助文
    assert.ok(
      contrastRatio(theme.text, theme.surfaceSecondary) >= 6,
      `${theme.id}: text on surfaceSecondary`,
    );
    assert.ok(
      contrastRatio(theme.subText, theme.surfaceSecondary) >= 4.5,
      `${theme.id}: subText on surfaceSecondary (${contrastRatio(theme.subText, theme.surfaceSecondary).toFixed(2)})`,
    );

    // ボタン・アクティブ要素上の文字（ライト/ダーク双方で 4.5:1 以上を保証）
    const buttonPairs: [string, string, string][] = [
      ["onTint/tint", theme.onTint, theme.tint],
      ["onIncome/income", theme.onIncome, theme.income],
      ["onExpense/expense", theme.onExpense, theme.expense],
      ["onDanger/danger", theme.onDanger, theme.danger],
    ];
    for (const [label, fg, bg] of buttonPairs) {
      const ratio = contrastRatio(fg, bg);
      assert.ok(
        ratio >= 4.5,
        `${theme.id}: ${label} contrast ${ratio.toFixed(2)} < 4.5`,
      );
    }

    // ソフト背景上のアクセント文字（バッジ・警告表示など）
    const softPairs: [string, string, string][] = [
      ["tint/tintSoft", theme.tint, theme.tintSoft],
      ["income/incomeSoft", theme.income, theme.incomeSoft],
      ["expense/expenseSoft", theme.expense, theme.expenseSoft],
      ["warning/warningSoft", theme.warning, theme.warningSoft],
      ["exceeded/exceededSoft", theme.exceeded, theme.exceededSoft],
      ["safe/safeSoft", theme.safe, theme.safeSoft],
      ["danger/dangerSoft", theme.danger, theme.dangerSoft],
    ];
    for (const [label, fg, bg] of softPairs) {
      const ratio = contrastRatio(fg, bg);
      assert.ok(
        ratio >= 3.8,
        `${theme.id}: ${label} contrast ${ratio.toFixed(2)} < 3.8`,
      );
    }
  }
});

test("theme ids are valid and default follows system scheme", () => {
  assert.equal(THEME_IDS.length, 4);
  for (const id of THEME_IDS) {
    assert.equal(isThemeId(id), true);
    assert.equal(THEMES[id].id, id);
  }
  assert.equal(isThemeId("sepia"), false);
  assert.equal(defaultThemeId("dark"), "peony-dark");
  assert.equal(defaultThemeId("light"), "peony-light");
  assert.equal(defaultThemeId(null), "peony-light");
});

test("theme preference serialization round-trips and rejects invalid input", () => {
  assert.equal(
    parseThemePreference(serializeThemePreference("lavender-dark")),
    "lavender-dark",
  );
  assert.equal(parseThemePreference(null), null);
  assert.equal(parseThemePreference("not json"), null);
  assert.equal(parseThemePreference('{"themeId":"sepia"}'), null);
});
