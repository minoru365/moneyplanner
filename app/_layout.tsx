import {
  DarkTheme,
  DefaultTheme,
  ThemeProvider,
} from "@react-navigation/native";
import { Stack, router, useSegments, type Href } from "expo-router";
import { StatusBar } from "expo-status-bar";
import { useEffect, useRef, useState } from "react";
import { StyleSheet, View } from "react-native";
import "react-native-reanimated";

import StartupStatusView from "@/components/StartupStatusView";
import { AppThemeProvider, useAppTheme } from "@/hooks/useAppTheme";
import { clearStoreSourceCache } from "@/hooks/useCachedStoreOptions";
import { HistoryDisplayPreferenceProvider } from "@/hooks/useHistoryDisplayPreference";
import { initAppCheck } from "@/lib/appCheck";
import { waitForAppCheckReadiness } from "@/lib/appCheckReadiness";
import { useAuth } from "@/lib/auth";
import { useSiriExpenseBridge } from "@/hooks/useSiriExpenseBridge";
import { useWatchExpenses } from "@/hooks/useWatchExpenses";
import {
  clearHouseholdCache,
  initFirestore,
  setCachedHouseholdId,
} from "@/lib/firestore";
import { getCachedHouseholdId, getHouseholdId } from "@/lib/household";
import { runHouseholdStartupFlow, type StartupPhase } from "@/lib/startupFlow";

export default function RootLayout() {
  return (
    <AppThemeProvider>
      <HistoryDisplayPreferenceProvider>
        <RootLayoutContent />
      </HistoryDisplayPreferenceProvider>
    </AppThemeProvider>
  );
}

function RootLayoutContent() {
  const { colors } = useAppTheme();
  const { user, loading: authLoading } = useAuth();
  const userId = user?.uid;
  const [appCheckReady, setAppCheckReady] = useState(false);
  const [resolvedUserId, setResolvedUserId] = useState<string | null>(null);
  const [resolvedHouseholdId, setResolvedHouseholdId] = useState<
    string | null | undefined
  >(undefined);
  const [startupRetryEpoch, setStartupRetryEpoch] = useState(0);
  const [startupPhase, setStartupPhase] = useState<StartupPhase>("booting");
  const segments = useSegments();
  const tabsReady =
    appCheckReady &&
    !authLoading &&
    resolvedUserId === userId &&
    segments[0] === "(tabs)";
  const watchOrSiriRevoked =
    !authLoading &&
    (!userId || (resolvedUserId === userId && resolvedHouseholdId === null));
  useWatchExpenses(
    tabsReady ? userId : undefined,
    resolvedHouseholdId,
    watchOrSiriRevoked,
  );
  useSiriExpenseBridge(
    resolvedHouseholdId,
    tabsReady,
    watchOrSiriRevoked,
    () => {
      if (segments[0] === "(tabs)" && segments[1] !== undefined) {
        router.navigate("/(tabs)");
      }
    },
  );
  const initializedHouseholdRef = useRef<{
    userId: string;
    householdId: string;
  } | null>(null);
  const startupGenerationRef = useRef(0);
  const deferredRetryCountRef = useRef(0);
  const deferredRetryUserIdRef = useRef<string | null>(null);

  useEffect(() => {
    let active = true;
    waitForAppCheckReadiness(initAppCheck).then(({ error }) => {
      if (error) {
        console.warn("Firebase App Check initialization failed");
      }
      if (active) setAppCheckReady(true);
    });

    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    const generation = startupGenerationRef.current + 1;
    startupGenerationRef.current = generation;
    let cancelled = false;
    let deferredRetryTimer: ReturnType<typeof setTimeout> | undefined;
    const shortRetryTimers = new Map<
      ReturnType<typeof setTimeout>,
      () => void
    >();
    const isCurrent = () =>
      !cancelled && startupGenerationRef.current === generation;

    const clearTimers = () => {
      if (deferredRetryTimer) clearTimeout(deferredRetryTimer);
      for (const [timer, resolve] of shortRetryTimers) {
        clearTimeout(timer);
        resolve();
      }
      shortRetryTimers.clear();
    };

    if (authLoading || !appCheckReady) {
      return () => {
        cancelled = true;
        clearTimers();
      };
    }

    if (!userId) {
      setResolvedUserId(null);
      setResolvedHouseholdId(undefined);
      setStartupPhase("booting");
      clearHouseholdCache();
      clearStoreSourceCache();
      initializedHouseholdRef.current = null;
      deferredRetryCountRef.current = 0;
      deferredRetryUserIdRef.current = null;
      // 未ログイン → 認証画面へ
      return () => {
        cancelled = true;
        clearTimers();
      };
    }

    setResolvedUserId(null);
    setResolvedHouseholdId(undefined);
    const currentUserId = userId;
    if (deferredRetryUserIdRef.current !== currentUserId) {
      deferredRetryCountRef.current = 0;
      deferredRetryUserIdRef.current = currentUserId;
    }
    setStartupPhase(
      deferredRetryCountRef.current > 0 ? "retrying" : "booting",
    );

    const waitBrieflyBeforeRetry = () =>
      new Promise<void>((resolve) => {
        const timer = setTimeout(() => {
          shortRetryTimers.delete(timer);
          resolve();
        }, 250);
        shortRetryTimers.set(timer, resolve);
      });

    const resolveStartup = async () => {
      const outcome = await runHouseholdStartupFlow({
        readCachedHouseholdId: getCachedHouseholdId,
        readServerHouseholdId: getHouseholdId,
        onSeedHouseholdCache: setCachedHouseholdId,
        onClearHouseholdCache: () => {
          clearHouseholdCache();
          clearStoreSourceCache();
          initializedHouseholdRef.current = null;
        },
        ensureHouseholdInitialized: async (householdId) => {
          const initialized = initializedHouseholdRef.current;
          if (
            initialized?.userId !== currentUserId ||
            initialized.householdId !== householdId
          ) {
            await initFirestore(householdId);
            if (!isCurrent()) return;
            initializedHouseholdRef.current = {
              userId: currentUserId,
              householdId,
            };
          }
        },
        isCurrent,
        onPhaseChange: (phase) => {
          if (isCurrent()) setStartupPhase(phase);
        },
        onResolved: (householdId) => {
          if (!isCurrent()) return;
          deferredRetryCountRef.current = 0;
          setResolvedHouseholdId(householdId);
          setResolvedUserId(currentUserId);
        },
        waitBrieflyBeforeRetry,
        maxShortAttempts: 3,
        isDeferredRetry: deferredRetryCountRef.current > 0,
        onBackgroundError: () => {
          if (__DEV__) {
            console.warn(
              "Background household revalidation failed; keeping cached state",
            );
          }
        },
      });

      if (!isCurrent() || outcome.status !== "failed") return;

      console.warn("Household startup resolution failed; retrying safely");
      // 失敗を /household に変換しない。有限回の遅延再試行中も Root を保留する。
      if (deferredRetryCountRef.current < 3) {
        deferredRetryCountRef.current += 1;
        setStartupPhase("retrying");
        deferredRetryTimer = setTimeout(() => {
          if (isCurrent()) setStartupRetryEpoch((value) => value + 1);
        }, 2000);
      } else {
        setStartupPhase("error");
      }
    };

    void resolveStartup();

    return () => {
      cancelled = true;
      clearTimers();
    };
  }, [userId, authLoading, appCheckReady, startupRetryEpoch]);

  useEffect(() => {
    if (authLoading || !appCheckReady) return;

    const firstSegment = segments[0] as string | undefined;
    if (!user) {
      if (firstSegment !== "auth") router.replace("/auth" as Href);
      return;
    }

    if (resolvedUserId !== user.uid || resolvedHouseholdId === undefined)
      return;
    if (resolvedHouseholdId === null) {
      if (firstSegment !== "household") router.replace("/household" as Href);
    } else if (firstSegment === "auth" || firstSegment === "household") {
      router.replace("/(tabs)");
    }
  }, [
    appCheckReady,
    authLoading,
    resolvedHouseholdId,
    resolvedUserId,
    segments,
    user,
  ]);

  const retryStartupResolution = () => {
    deferredRetryCountRef.current = 0;
    setStartupPhase("loading_server");
    setStartupRetryEpoch((value) => value + 1);
  };

  if (authLoading || !appCheckReady) {
    return (
      <View
        style={[styles.bootContainer, { backgroundColor: colors.background }]}
      />
    );
  }

  if (
    user &&
    (startupPhase === "loading_server" ||
      startupPhase === "retrying" ||
      startupPhase === "error")
  ) {
    return (
      <StartupStatusView
        phase={startupPhase}
        onRetry={retryStartupResolution}
      />
    );
  }

  if (!!user && resolvedUserId !== user.uid) {
    return (
      <View
        style={[styles.bootContainer, { backgroundColor: colors.background }]}
      />
    );
  }

  return (
    <ThemeProvider value={colors.mode === "dark" ? DarkTheme : DefaultTheme}>
      <Stack>
        <Stack.Screen name="auth" options={{ headerShown: false }} />
        <Stack.Screen name="household" options={{ headerShown: false }} />
        <Stack.Screen name="dev-ui-preview" options={{ headerShown: false }} />
        <Stack.Screen name="(tabs)" options={{ headerShown: false }} />
        <Stack.Screen name="+not-found" />
      </Stack>
      <StatusBar style={colors.mode === "dark" ? "light" : "dark"} />
    </ThemeProvider>
  );
}

const styles = StyleSheet.create({
  bootContainer: {
    flex: 1,
  },
});
