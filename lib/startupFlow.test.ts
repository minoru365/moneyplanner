import assert from "node:assert/strict";
import test from "node:test";

import {
  getStartupStatusCopy,
  runHouseholdStartupFlow,
  shouldSkipFirestoreSeedFromCache,
  type StartupPhase,
} from "./startupFlow";

test("キャッシュヒット時はサーバー応答を待たずに即座に ready となり、世帯IDキャッシュへ同期する", async () => {
  const phases: StartupPhase[] = [];
  const resolved: (string | null)[] = [];
  const seeded: string[] = [];
  const initialized: string[] = [];

  let releaseServer!: (value: string | null) => void;
  const serverPromise = new Promise<string | null>((resolve) => {
    releaseServer = resolve;
  });

  const outcome = await runHouseholdStartupFlow({
    readCachedHouseholdId: async () => "household-1",
    readServerHouseholdId: () => serverPromise,
    onSeedHouseholdCache: (id) => seeded.push(id),
    onClearHouseholdCache: () => {
      throw new Error("should not clear");
    },
    ensureHouseholdInitialized: async (id) => {
      initialized.push(id);
    },
    isCurrent: () => true,
    onPhaseChange: (phase) => phases.push(phase),
    onResolved: (id) => resolved.push(id),
  });

  assert.equal(outcome.status, "ready_from_cache");
  assert.deepEqual(seeded, ["household-1"]);
  assert.deepEqual(initialized, ["household-1"]);
  assert.deepEqual(phases, ["ready"]);
  assert.deepEqual(resolved, ["household-1"]);

  // 裏のサーバー検証が同じ世帯IDで完了しても余計な再通知はしない
  releaseServer("household-1");
  await outcome.backgroundRevalidation;
  assert.deepEqual(resolved, ["household-1"]);
});

test("キャッシュヒット後の裏検証がオフライン等で失敗しても、表示を維持し未所属へ落とさない", async () => {
  const resolved: (string | null)[] = [];
  const phases: StartupPhase[] = [];
  let cleared = false;
  let backgroundError: unknown = null;

  const outcome = await runHouseholdStartupFlow({
    readCachedHouseholdId: async () => "household-1",
    readServerHouseholdId: async () => {
      throw new Error("offline");
    },
    onSeedHouseholdCache: () => {},
    onClearHouseholdCache: () => {
      cleared = true;
    },
    ensureHouseholdInitialized: async () => {},
    isCurrent: () => true,
    onPhaseChange: (phase) => phases.push(phase),
    onResolved: (id) => resolved.push(id),
    onBackgroundError: (err) => {
      backgroundError = err;
    },
  });

  assert.equal(outcome.status, "ready_from_cache");
  await outcome.backgroundRevalidation;

  assert.equal(cleared, false);
  assert.deepEqual(phases, ["ready"]);
  assert.deepEqual(resolved, ["household-1"]);
  assert.ok(backgroundError instanceof Error);
});

test("キャッシュヒット後の裏検証でサーバー確定の解除（null）が返ったら、キャッシュ破棄して未所属へ遷移する", async () => {
  const resolved: (string | null)[] = [];
  let cleared = false;

  const outcome = await runHouseholdStartupFlow({
    readCachedHouseholdId: async () => "household-1",
    readServerHouseholdId: async () => null,
    onSeedHouseholdCache: () => {},
    onClearHouseholdCache: () => {
      cleared = true;
    },
    ensureHouseholdInitialized: async () => {},
    isCurrent: () => true,
    onPhaseChange: () => {},
    onResolved: (id) => resolved.push(id),
  });

  assert.equal(outcome.status, "ready_from_cache");
  await outcome.backgroundRevalidation;

  assert.equal(cleared, true);
  assert.deepEqual(resolved, ["household-1", null]);
});

test("キャッシュヒット後の裏検証で別世帯IDが返ったら、キャッシュ更新と初期化を行って反映する", async () => {
  const resolved: (string | null)[] = [];
  const seeded: string[] = [];
  const initialized: string[] = [];

  const outcome = await runHouseholdStartupFlow({
    readCachedHouseholdId: async () => "household-old",
    readServerHouseholdId: async () => "household-new",
    onSeedHouseholdCache: (id) => seeded.push(id),
    onClearHouseholdCache: () => {},
    ensureHouseholdInitialized: async (id) => {
      initialized.push(id);
    },
    isCurrent: () => true,
    onPhaseChange: () => {},
    onResolved: (id) => resolved.push(id),
  });

  assert.equal(outcome.status, "ready_from_cache");
  await outcome.backgroundRevalidation;

  assert.deepEqual(seeded, ["household-old", "household-new"]);
  assert.deepEqual(initialized, ["household-old", "household-new"]);
  assert.deepEqual(resolved, ["household-old", "household-new"]);
});

test("世代が切り替わった後に届いた裏検証の解除結果は破棄される", async () => {
  let current = true;
  const resolved: (string | null)[] = [];
  let cleared = false;
  let releaseServer!: (value: string | null) => void;

  const outcome = await runHouseholdStartupFlow({
    readCachedHouseholdId: async () => "household-1",
    readServerHouseholdId: () =>
      new Promise<string | null>((resolve) => {
        releaseServer = resolve;
      }),
    onSeedHouseholdCache: () => {},
    onClearHouseholdCache: () => {
      cleared = true;
    },
    ensureHouseholdInitialized: async () => {},
    isCurrent: () => current,
    onPhaseChange: () => {},
    onResolved: (id) => resolved.push(id),
  });

  assert.equal(outcome.status, "ready_from_cache");
  current = false;
  releaseServer(null);
  await outcome.backgroundRevalidation;

  assert.equal(cleared, false);
  assert.deepEqual(resolved, ["household-1"]);
});

test("キャッシュ無し時は loading_server を表示し、一時失敗で retrying に切り替わって成功する", async () => {
  const phases: StartupPhase[] = [];
  const resolved: (string | null)[] = [];
  let attempts = 0;

  const outcome = await runHouseholdStartupFlow({
    readCachedHouseholdId: async () => null,
    readServerHouseholdId: async () => {
      attempts += 1;
      if (attempts === 1) throw new Error("temporary");
      return "household-2";
    },
    onSeedHouseholdCache: () => {},
    onClearHouseholdCache: () => {},
    ensureHouseholdInitialized: async () => {},
    isCurrent: () => true,
    onPhaseChange: (phase) => phases.push(phase),
    onResolved: (id) => resolved.push(id),
  });

  assert.equal(outcome.status, "ready_from_server");
  assert.deepEqual(phases, ["loading_server", "retrying", "ready"]);
  assert.deepEqual(resolved, ["household-2"]);
});

test("キャッシュ無し時にサーバー確定の未所属なら unaffiliated となりキャッシュを破棄する", async () => {
  const phases: StartupPhase[] = [];
  const resolved: (string | null)[] = [];
  let cleared = false;

  const outcome = await runHouseholdStartupFlow({
    readCachedHouseholdId: async () => null,
    readServerHouseholdId: async () => null,
    onSeedHouseholdCache: () => {
      throw new Error("should not seed");
    },
    onClearHouseholdCache: () => {
      cleared = true;
    },
    ensureHouseholdInitialized: async () => {
      throw new Error("should not init");
    },
    isCurrent: () => true,
    onPhaseChange: (phase) => phases.push(phase),
    onResolved: (id) => resolved.push(id),
  });

  assert.equal(outcome.status, "unaffiliated");
  assert.equal(cleared, true);
  assert.deepEqual(phases, ["loading_server", "ready"]);
  assert.deepEqual(resolved, [null]);
});

test("キャッシュ無し時に通信失敗し続ける場合は未所属にせず failed を返す", async () => {
  const resolved: (string | null)[] = [];
  const phases: StartupPhase[] = [];

  const outcome = await runHouseholdStartupFlow({
    readCachedHouseholdId: async () => {
      throw new Error("cache miss");
    },
    readServerHouseholdId: async () => {
      throw new Error("offline");
    },
    onSeedHouseholdCache: () => {},
    onClearHouseholdCache: () => {},
    ensureHouseholdInitialized: async () => {},
    isCurrent: () => true,
    onPhaseChange: (phase) => phases.push(phase),
    onResolved: (id) => resolved.push(id),
    isDeferredRetry: true,
  });

  assert.equal(outcome.status, "failed");
  assert.deepEqual(resolved, []);
  assert.equal(phases[0], "retrying");
});

test("initFirestore のキャッシュ先見判定は1件以上あればサーバー読みを省略する", () => {
  assert.equal(shouldSkipFirestoreSeedFromCache(0), false);
  assert.equal(shouldSkipFirestoreSeedFromCache(1), true);
  assert.equal(shouldSkipFirestoreSeedFromCache(12), true);
});

test("起動ステータス文言はキャッシュ無し・再試行・エラーそれぞれに電波/通信の案内を含む", () => {
  const loading = getStartupStatusCopy("loading_server");
  const retrying = getStartupStatusCopy("retrying");
  const error = getStartupStatusCopy("error");

  assert.match(loading.hint, /電波/);
  assert.match(retrying.hint, /電波/);
  assert.match(error.hint, /電波/);
});
