import { getApp } from "@react-native-firebase/app";
import {
  initializeAppCheck,
  ReactNativeFirebaseAppCheckProvider,
} from "@react-native-firebase/app-check";

import { buildAppCheckProviderOptions } from "./appCheckConfig";

let appCheckInitPromise: Promise<void> | null = null;

export function initAppCheck(): Promise<void> {
  if (appCheckInitPromise) {
    return appCheckInitPromise;
  }

  // @react-native-firebase/app-check v26+ の initializeAppCheck は同期返却で、
  // オプション不正は同期例外を投げる。async IIFE で包むことで同期・非同期いずれの
  // 失敗も waitForAppCheckReadiness が捕捉できる Promise 契約を維持する。
  const promise = (async () => {
    const provider = new ReactNativeFirebaseAppCheckProvider();
    provider.configure(
      buildAppCheckProviderOptions(
        __DEV__,
        process.env.EXPO_PUBLIC_FIREBASE_APP_CHECK_DEBUG_TOKEN,
      ),
    );

    initializeAppCheck(getApp(), {
      provider,
      isTokenAutoRefreshEnabled: true,
    });
  })().catch((error) => {
    appCheckInitPromise = null;
    throw error;
  });

  appCheckInitPromise = promise;
  return promise;
}
