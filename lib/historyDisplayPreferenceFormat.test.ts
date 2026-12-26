import assert from "node:assert/strict";
import test from "node:test";

import {
  DEFAULT_HISTORY_DISPLAY_PREFERENCE,
  parseHistoryDisplayPreference,
  serializeHistoryDisplayPreference,
} from "./historyDisplayPreferenceFormat";

test("future transactions are hidden until the user opts in", () => {
  assert.equal(DEFAULT_HISTORY_DISPLAY_PREFERENCE.showFutureTransactions, false);
});

test("口座表示と未来の記録の設定を一緒に保持し、不明な値は無視する", () => {
  for (const accountDisplay of ["dot", "name", "hidden"] as const) {
    const saved = { showFutureTransactions: true, accountDisplay };
    assert.deepEqual(
      parseHistoryDisplayPreference(serializeHistoryDisplayPreference(saved)),
      saved,
    );
  }
  assert.deepEqual(
    parseHistoryDisplayPreference(
      '{"accountDisplay":"?","showFutureTransactions":true}',
    ),
    { showFutureTransactions: true },
  );
});

test("parseHistoryDisplayPreference round-trips a saved preference", () => {
  const raw = serializeHistoryDisplayPreference({
    showFutureTransactions: true,
  });
  assert.deepEqual(parseHistoryDisplayPreference(raw), {
    showFutureTransactions: true,
  });
});

test("parseHistoryDisplayPreference treats unusable files as unset", () => {
  assert.equal(parseHistoryDisplayPreference(null), null);
  assert.equal(parseHistoryDisplayPreference(""), null);
  assert.equal(parseHistoryDisplayPreference("{"), null);
  assert.equal(parseHistoryDisplayPreference("{}"), null);
  assert.equal(
    parseHistoryDisplayPreference('{"showFutureTransactions":"yes"}'),
    null,
  );
});
