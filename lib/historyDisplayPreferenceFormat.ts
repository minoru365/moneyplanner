export type AccountDisplay = "dot" | "name" | "hidden";

export function accountDotColor(index: number) {
  const colors = [
    "#038577",
    "#c76812",
    "#6654bd",
    "#bf4567",
    "#2571bd",
    "#7b7820",
  ];
  return colors[index % colors.length] ?? "#858585";
}

export type HistoryDisplayPreference = {
  accountDisplay?: AccountDisplay;
  /** 当日より後の日付の記録を履歴一覧に出すか。既定は出さない（Issue #13）。 */
  showFutureTransactions: boolean;
};

export const DEFAULT_HISTORY_DISPLAY_PREFERENCE: HistoryDisplayPreference = {
  showFutureTransactions: false,
};

export function parseHistoryDisplayPreference(
  raw: string | null,
): HistoryDisplayPreference | null {
  if (!raw) return null;
  try {
    const parsed: unknown = JSON.parse(raw);
    if (
      typeof parsed === "object" &&
      parsed !== null &&
      "showFutureTransactions" in parsed &&
      typeof (parsed as { showFutureTransactions: unknown })
        .showFutureTransactions === "boolean"
    ) {
      return {
        ...("accountDisplay" in parsed &&
        (parsed.accountDisplay === "dot" ||
          parsed.accountDisplay === "hidden" ||
          parsed.accountDisplay === "name")
          ? { accountDisplay: parsed.accountDisplay }
          : {}),
        showFutureTransactions: (parsed as { showFutureTransactions: boolean })
          .showFutureTransactions,
      };
    }
  } catch {
    // 壊れたファイルはデフォルト扱い
  }
  return null;
}

export function serializeHistoryDisplayPreference(
  preference: HistoryDisplayPreference,
): string {
  return JSON.stringify({
    accountDisplay: preference.accountDisplay,
    showFutureTransactions: preference.showFutureTransactions,
  });
}
