import * as Crypto from "expo-crypto";
import { useEffect } from "react";
import { AppState, NativeEventEmitter, NativeModules, Platform } from "react-native";
import { watchExpenseSession } from "@/lib/firestore";

export function useWatchExpenses(uid?: string, householdId?: string | null, revoke = false) {
  useEffect(() => {
    if (Platform.OS !== "ios") return;
    const bridge = NativeModules.NanboWatchBridge;
    if (!bridge?.resumeSync) return;
    if (revoke) {
      bridge.revoke();
      return;
    }
    if (!uid || !householdId) return;

    let disposed = false;
    let epoch = 0;
    let work = Promise.resolve();
    let retry: ReturnType<typeof setTimeout> | undefined;
    let retries = 0;
    function retryLater() {
      if (!disposed && !retry && retries < 3) {
        retry = setTimeout(() => {
          retry = undefined;
          bridge.refresh();
        }, 15000 * ++retries);
      }
    }
    const events = new NativeEventEmitter(bridge);
    const messages = events.addListener("NanboRequest", (json: unknown) => {
      if (typeof json !== "string") return;
      const generation = ++epoch;
      const live = () => !disposed && generation === epoch && AppState.currentState === "active";
      work = work.then(async () => {
        if (!live()) return;
        const queue = JSON.parse(json);
        const sync = watchExpenseSession(uid, householdId, live,
          value => Crypto.digestStringAsync(Crypto.CryptoDigestAlgorithm.SHA256, value));
        const result = await sync(queue);
        if (!live()) return;
        bridge.publish(JSON.stringify(result));
        if (queue.scope === result.scope && result.acked.length + result.review.length < queue.rows?.length) retryLater();
        else retries = 0;
      }).catch(() => { if (live()) retryLater(); });
    });
    const state = AppState.addEventListener("change", next => {
      epoch++;
      if (next === "active") {
        retries = 0;
        bridge.refresh();
      }
    });
    bridge.resumeSync();
    return () => {
      disposed = true;
      if (retry) clearTimeout(retry);
      messages.remove();
      state.remove();
    };
  }, [uid, householdId, revoke]);
}
