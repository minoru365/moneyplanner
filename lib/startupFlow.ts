import { retryHouseholdResolution } from "./householdStartupResolution";

export type StartupPhase =
  | "booting"
  | "loading_server"
  | "retrying"
  | "ready"
  | "error";

export type StartupStatusCopy = {
  title: string;
  message: string;
  hint: string;
};

export function getStartupStatusCopy(
  phase: "loading_server" | "retrying" | "error",
): StartupStatusCopy {
  switch (phase) {
    case "loading_server":
      return {
        title: "世帯情報を確認しています…",
        message: "初回やキャッシュがない場合は通信が必要です。",
        hint: "電波の届く場所でそのままお待ちください。",
      };
    case "retrying":
      return {
        title: "通信を再試行しています…",
        message: "世帯情報の確認に時間がかかっています。",
        hint: "電波を受信できる場所へ移動するか、機内モードがオフか確認してお待ちください。",
      };
    case "error":
      return {
        title: "世帯情報を確認できません",
        message: "通信状況を確認して、もう一度お試しください。",
        hint: "電波の届く場所へ移動するか、機内モードをオフにして「再試行」を押してください。",
      };
  }
}

export function shouldSkipFirestoreSeedFromCache(
  cachedCategoryCount: number,
): boolean {
  return cachedCategoryCount > 0;
}

export type HouseholdStartupDeps = {
  readCachedHouseholdId: () => Promise<string | null>;
  readServerHouseholdId: () => Promise<string | null>;
  onSeedHouseholdCache: (householdId: string) => void;
  onClearHouseholdCache: () => void;
  ensureHouseholdInitialized: (householdId: string) => Promise<void>;
  isCurrent: () => boolean;
  onPhaseChange: (phase: StartupPhase) => void;
  onResolved: (householdId: string | null) => void;
  waitBrieflyBeforeRetry?: () => Promise<void>;
  maxShortAttempts?: number;
  isDeferredRetry?: boolean;
  onBackgroundError?: (error: unknown) => void;
};

export type HouseholdStartupOutcome =
  | { status: "cancelled" }
  | {
      status: "ready_from_cache";
      householdId: string;
      backgroundRevalidation: Promise<void>;
    }
  | { status: "ready_from_server"; householdId: string }
  | { status: "unaffiliated" }
  | { status: "failed"; error: unknown };

/**
 * 起動時の世帯解決フロー（キャッシュ先出し＋バックグラウンドサーバー再検証）。
 *
 * - ローカルキャッシュに active member が揃っていれば即座に画面表示へ進み、
 *   裏でサーバー確認を行う。裏確認の通信エラーでは既存表示を壊さない。
 * - 裏確認で「サーバー確定の未所属/解除済み（null）」が返った場合のみ、
 *   キャッシュを破棄して未所属状態へ遷移させる。
 * - キャッシュが無い場合は loading_server / retrying を表示しつつサーバー確認を行い、
 *   失敗時は null（未所属）へ変換せず failed を返す。
 */
export async function runHouseholdStartupFlow(
  deps: HouseholdStartupDeps,
): Promise<HouseholdStartupOutcome> {
  const {
    readCachedHouseholdId,
    readServerHouseholdId,
    onSeedHouseholdCache,
    onClearHouseholdCache,
    ensureHouseholdInitialized,
    isCurrent,
    onPhaseChange,
    onResolved,
    waitBrieflyBeforeRetry = async () => {},
    maxShortAttempts = 3,
    isDeferredRetry = false,
    onBackgroundError,
  } = deps;

  let cachedHouseholdId: string | null = null;
  try {
    cachedHouseholdId = await readCachedHouseholdId();
  } catch {
    cachedHouseholdId = null;
  }
  if (!isCurrent()) return { status: "cancelled" };

  if (typeof cachedHouseholdId === "string" && cachedHouseholdId.length > 0) {
    onSeedHouseholdCache(cachedHouseholdId);
    try {
      await ensureHouseholdInitialized(cachedHouseholdId);
    } catch (error) {
      if (!isCurrent()) return { status: "cancelled" };
      return { status: "failed", error };
    }
    if (!isCurrent()) return { status: "cancelled" };

    onPhaseChange("ready");
    onResolved(cachedHouseholdId);

    const backgroundRevalidation = (async () => {
      try {
        const serverHouseholdId = await readServerHouseholdId();
        if (!isCurrent()) return;

        if (!serverHouseholdId) {
          onClearHouseholdCache();
          onResolved(null);
          return;
        }

        if (serverHouseholdId !== cachedHouseholdId) {
          onSeedHouseholdCache(serverHouseholdId);
          await ensureHouseholdInitialized(serverHouseholdId);
          if (!isCurrent()) return;
          onResolved(serverHouseholdId);
        }
      } catch (error) {
        if (!isCurrent()) return;
        onBackgroundError?.(error);
      }
    })();

    return {
      status: "ready_from_cache",
      householdId: cachedHouseholdId,
      backgroundRevalidation,
    };
  }

  onPhaseChange(isDeferredRetry ? "retrying" : "loading_server");

  try {
    const serverHouseholdId = await retryHouseholdResolution(
      readServerHouseholdId,
      maxShortAttempts,
      async () => {
        if (isCurrent()) {
          onPhaseChange("retrying");
        }
        await waitBrieflyBeforeRetry();
      },
    );
    if (!isCurrent()) return { status: "cancelled" };

    if (!serverHouseholdId) {
      onClearHouseholdCache();
      onPhaseChange("ready");
      onResolved(null);
      return { status: "unaffiliated" };
    }

    onSeedHouseholdCache(serverHouseholdId);
    await ensureHouseholdInitialized(serverHouseholdId);
    if (!isCurrent()) return { status: "cancelled" };

    onPhaseChange("ready");
    onResolved(serverHouseholdId);
    return { status: "ready_from_server", householdId: serverHouseholdId };
  } catch (error) {
    if (!isCurrent()) return { status: "cancelled" };
    return { status: "failed", error };
  }
}
