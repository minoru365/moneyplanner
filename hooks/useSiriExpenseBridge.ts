import { useEffect, useRef } from "react";
import { AppState, NativeEventEmitter, NativeModules, Platform } from "react-native";

import {
  clearPendingSiriExpense,
  getPendingSiriExpense,
  setPendingSiriExpense,
} from "@/lib/siriPendingStore";

type SiriNativeBridge = {
  consumePendingInput?: () => Promise<string | null>;
  clearPendingInput?: () => void;
  refreshShortcuts?: () => void;
  classifyInput?: (
    text: string,
    scope: string,
    catalog: string,
  ) => Promise<Record<string, unknown>>;
};

export function getSiriNativeBridge(): SiriNativeBridge | null {
  if (Platform.OS !== "ios") return null;
  const bridge = NativeModules.NanboSiriBridge as SiriNativeBridge | undefined;
  return bridge?.consumePendingInput ? bridge : null;
}

/**
 * iPhone 側 Siri（App Intents）からの発話を受け取り、JS メモリ上の一時ストアへ渡す。
 * - 起動チェック中は待機し、コールドスタート直後の発話を消さない。
 * - 未ログイン／世帯未所属が確定（revoke）したら即破棄する。
 * - バックグラウンドへ移行したら未消費の発話を破棄する。
 */
export function useSiriExpenseBridge(
  householdId: string | null | undefined,
  activeInTabs: boolean,
  revoke: boolean,
  onReceived: () => void,
) {
  const onReceivedRef = useRef(onReceived);
  onReceivedRef.current = onReceived;

  useEffect(() => {
    const bridge = getSiriNativeBridge();
    if (!bridge) return;

    if (revoke) {
      bridge.clearPendingInput?.();
      clearPendingSiriExpense();
      return;
    }

    if (!activeInTabs || !householdId) return;

    // 世帯切替で前の世帯の未消費発話が残っていれば破棄する。
    const stale = getPendingSiriExpense();
    if (stale && stale.householdId !== householdId) {
      clearPendingSiriExpense();
    }

    let disposed = false;
    bridge.refreshShortcuts?.();

    const pull = () => {
      if (disposed || AppState.currentState === "background") return;
      void bridge
        .consumePendingInput?.()
        .then((text) => {
          if (disposed || AppState.currentState === "background") return;
          if (typeof text !== "string" || !text.trim()) return;
          setPendingSiriExpense(text, householdId);
          onReceivedRef.current();
        })
        .catch(() => {});
    };

    const events = new NativeEventEmitter(bridge as never);
    const subscription = events.addListener("NanboSiriInput", pull);
    const appState = AppState.addEventListener("change", (next) => {
      if (next === "active") {
        pull();
      } else if (next === "background") {
        // ネイティブ側は TTL で自動失効させる（復帰時に遅れて届く background イベントで新しい発話を消さないため）。
        clearPendingSiriExpense();
      }
    });

    pull();

    return () => {
      disposed = true;
      subscription.remove();
      appState.remove();
    };
  }, [activeInTabs, householdId, revoke]);
}
