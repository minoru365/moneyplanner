import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from "react";

import {
  loadHistoryDisplayPreference,
  saveHistoryDisplayPreference,
} from "@/lib/historyDisplayPreference";
import {
  DEFAULT_HISTORY_DISPLAY_PREFERENCE,
  type HistoryDisplayPreference,
  type AccountDisplay,
} from "@/lib/historyDisplayPreferenceFormat";

type HistoryDisplayPreferenceContextValue = {
  accountDisplay: AccountDisplay;
  setAccountDisplay: (value: AccountDisplay) => void;
  showFutureTransactions: boolean;
  setShowFutureTransactions: (showFutureTransactions: boolean) => void;
};

const HistoryDisplayPreferenceContext =
  createContext<HistoryDisplayPreferenceContextValue | null>(null);

/**
 * 履歴タブの表示設定を端末ローカルに持つ。世帯で共有すると同居人の見え方まで
 * 変わってしまうため、テーマ設定と同じく端末ごとの設定として扱う。
 */
export function HistoryDisplayPreferenceProvider({
  children,
}: {
  children: ReactNode;
}) {
  const [saved, setSaved] = useState<HistoryDisplayPreference | null>(null);
  const [changes, setChanges] =
    useState<Partial<HistoryDisplayPreference> | null>(null);
  const preference = useMemo(
    () => ({
      ...(saved ?? DEFAULT_HISTORY_DISPLAY_PREFERENCE),
      ...changes,
    }),
    [saved, changes],
  );

  useEffect(() => {
    let mounted = true;
    loadHistoryDisplayPreference().then((initial) => {
      if (mounted) setSaved(initial ?? DEFAULT_HISTORY_DISPLAY_PREFERENCE);
    });
    return () => {
      mounted = false;
    };
  }, []);

  useEffect(() => {
    // 読み込んだだけでは旧設定を書き換えない。読込中の操作は該当キーだけ重ねる。
    if (saved && changes) {
      void saveHistoryDisplayPreference(preference);
    }
  }, [saved, changes, preference]);

  const setShowFutureTransactions = useCallback(
    (showFutureTransactions: boolean) => {
      setChanges((prev) => ({ ...prev, showFutureTransactions }));
    },
    [],
  );
  const setAccountDisplay = useCallback((accountDisplay: AccountDisplay) => {
    setChanges((prev) => ({ ...prev, accountDisplay }));
  }, []);

  const value = useMemo(
    () => ({
      showFutureTransactions: preference.showFutureTransactions,
      accountDisplay: preference.accountDisplay ?? ("dot" as const),
      setAccountDisplay,
      setShowFutureTransactions,
    }),
    [preference, setAccountDisplay, setShowFutureTransactions],
  );

  return (
    <HistoryDisplayPreferenceContext.Provider value={value}>
      {children}
    </HistoryDisplayPreferenceContext.Provider>
  );
}

export function useHistoryDisplayPreference(): HistoryDisplayPreferenceContextValue {
  const context = useContext(HistoryDisplayPreferenceContext);
  if (context) return context;
  // Provider外（テスト等）では既定値を返す
  return {
    accountDisplay: "dot",
    setAccountDisplay: () => {},
    showFutureTransactions:
      DEFAULT_HISTORY_DISPLAY_PREFERENCE.showFutureTransactions,
    setShowFutureTransactions: () => {},
  };
}
