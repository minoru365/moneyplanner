import assert from "node:assert/strict";
import test from "node:test";

import { getHelpSections, SUPPORT_URL } from "./helpContent";

test("getHelpSections hides Watch/Siri section when Watch/Siri is not bundled", () => {
  const standard = getHelpSections({ includeWatchAndSiri: false });
  assert.ok(standard.length >= 4);
  assert.equal(
    standard.some((s) => s.id === "siri-watch"),
    false,
  );
  assert.ok(standard.some((s) => s.id === "basics"));
});

test("getHelpSections includes Watch/Siri guide when enabled", () => {
  const withWatch = getHelpSections({ includeWatchAndSiri: true });
  const siriSection = withWatch.find((s) => s.id === "siri-watch");
  assert.ok(siriSection);
  assert.ok(
    siriSection.items.some((item) =>
      item.body.some((line) => line.includes("なんぼで家計簿")),
    ),
  );
  assert.ok(siriSection.items.some((item) => item.id === "watch-shortcut-face"));
  assert.match(SUPPORT_URL, /^https:\/\/github\.com\/minoru365\/moneyplanner\/issues$/);
});
