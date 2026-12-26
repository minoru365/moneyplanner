// 配色テーマ定義（ライト2＋ダーク2）
// 視認性基準:
// - text >= 7:1, subText >= 4.5:1, アクセント >= 3.5:1（背景/カード両方）
// - ボタン・選択サム上の文字（onTint/onIncome/onExpense/onDanger）>= 4.5:1（ライト/ダーク両方）
// 検証は lib/themes.test.ts で自動チェックしている

export type ThemeId =
  | "peony-light"
  | "lavender-light"
  | "peony-dark"
  | "lavender-dark";

export type AppTheme = {
  id: ThemeId;
  label: string;
  mode: "light" | "dark";
  text: string;
  subText: string;
  background: string;
  card: string;
  surfaceSecondary: string;
  border: string;
  separator: string;
  tint: string;
  onTint: string;
  tintSoft: string;
  icon: string;
  tabIconDefault: string;
  tabIconSelected: string;
  tabBarBackground: string;
  tabBarBorder: string;
  income: string;
  onIncome: string;
  incomeSoft: string;
  expense: string;
  onExpense: string;
  expenseSoft: string;
  warning: string;
  warningSoft: string;
  exceeded: string;
  exceededSoft: string;
  safe: string;
  safeSoft: string;
  danger: string;
  onDanger: string;
  dangerSoft: string;
  track: string;
};

export const THEMES: Record<ThemeId, AppTheme> = {
  "peony-light": {
    id: "peony-light",
    label: "ピオニー",
    mode: "light",
    text: "#3E3534",
    subText: "#6F635E",
    background: "#F7F2EE",
    card: "#FFFFFF",
    surfaceSecondary: "#EFE8E3",
    border: "#E8DCD6",
    separator: "#EFE5E0",
    tint: "#AE4E63",
    onTint: "#FFFFFF",
    tintSoft: "#F7EAED",
    icon: "#6F635E",
    tabIconDefault: "#756863",
    tabIconSelected: "#AE4E63",
    tabBarBackground: "rgba(255, 252, 250, 0.88)",
    tabBarBorder: "rgba(220, 204, 196, 0.72)",
    income: "#496E96",
    onIncome: "#FFFFFF",
    incomeSoft: "#EBF1F8",
    expense: "#AE4E63",
    onExpense: "#FFFFFF",
    expenseSoft: "#F7EAED",
    warning: "#9D6328",
    warningSoft: "#F8EFE3",
    exceeded: "#9C3F54",
    exceededSoft: "#F8E8EC",
    safe: "#4F7D4C",
    safeSoft: "#ECF4EB",
    danger: "#BA3548",
    onDanger: "#FFFFFF",
    dangerSoft: "#FBE9EC",
    track: "#EDE5DF",
  },
  "lavender-light": {
    id: "lavender-light",
    label: "ラベンダー",
    mode: "light",
    text: "#3B3645",
    subText: "#665F72",
    background: "#F5F2FA",
    card: "#FFFFFF",
    surfaceSecondary: "#EAE4F4",
    border: "#E3DCF0",
    separator: "#ECE6F5",
    tint: "#6F5BA3",
    onTint: "#FFFFFF",
    tintSoft: "#EFEBF8",
    icon: "#665F72",
    tabIconDefault: "#6C6578",
    tabIconSelected: "#6F5BA3",
    tabBarBackground: "rgba(252, 250, 255, 0.88)",
    tabBarBorder: "rgba(212, 202, 232, 0.72)",
    income: "#4C67A6",
    onIncome: "#FFFFFF",
    incomeSoft: "#ECEFF9",
    expense: "#A44E70",
    onExpense: "#FFFFFF",
    expenseSoft: "#F7EAEF",
    warning: "#9D6328",
    warningSoft: "#F8EFE3",
    exceeded: "#934266",
    exceededSoft: "#F7E9EF",
    safe: "#4F7D4C",
    safeSoft: "#ECF4EB",
    danger: "#B93750",
    onDanger: "#FFFFFF",
    dangerSoft: "#FAE9ED",
    track: "#E8E3F2",
  },
  "peony-dark": {
    id: "peony-dark",
    label: "ピオニー ダーク",
    mode: "dark",
    text: "#F0EBE8",
    subText: "#AEA49F",
    background: "#161312",
    card: "#221E1D",
    surfaceSecondary: "#2D2726",
    border: "#38302E",
    separator: "#312A28",
    tint: "#E095A3",
    onTint: "#231215",
    tintSoft: "#362427",
    icon: "#AEA49F",
    tabIconDefault: "#9E948F",
    tabIconSelected: "#E095A3",
    tabBarBackground: "rgba(34, 30, 29, 0.86)",
    tabBarBorder: "rgba(74, 64, 61, 0.65)",
    income: "#9BB8D8",
    onIncome: "#101B28",
    incomeSoft: "#202A36",
    expense: "#E8A1AD",
    onExpense: "#251216",
    expenseSoft: "#382428",
    warning: "#E8B36B",
    warningSoft: "#362B1D",
    exceeded: "#EC94A2",
    exceededSoft: "#3A2328",
    safe: "#A3C4A0",
    safeSoft: "#223022",
    danger: "#F08C9A",
    onDanger: "#281115",
    dangerSoft: "#3B2125",
    track: "#302A28",
  },
  "lavender-dark": {
    id: "lavender-dark",
    label: "ラベンダー ダーク",
    mode: "dark",
    text: "#ECE9F4",
    subText: "#A8A2B5",
    background: "#14121D",
    card: "#201D2B",
    surfaceSecondary: "#2B273A",
    border: "#363147",
    separator: "#2F2A3E",
    tint: "#B9A8E2",
    onTint: "#1B152B",
    tintSoft: "#2E2842",
    icon: "#A8A2B5",
    tabIconDefault: "#9791A6",
    tabIconSelected: "#B9A8E2",
    tabBarBackground: "rgba(32, 29, 43, 0.86)",
    tabBarBorder: "rgba(74, 67, 96, 0.65)",
    income: "#A0B0DF",
    onIncome: "#12182B",
    incomeSoft: "#21273A",
    expense: "#DFA5BE",
    onExpense: "#26131D",
    expenseSoft: "#382430",
    warning: "#E8B36B",
    warningSoft: "#362B1D",
    exceeded: "#E095AF",
    exceededSoft: "#3A232D",
    safe: "#A3C4A0",
    safeSoft: "#223022",
    danger: "#F08C9E",
    onDanger: "#281118",
    dangerSoft: "#3B2128",
    track: "#2E293D",
  },
};

export const THEME_IDS = Object.keys(THEMES) as ThemeId[];

export function isThemeId(value: unknown): value is ThemeId {
  return typeof value === "string" && value in THEMES;
}

export function defaultThemeId(
  systemScheme: "light" | "dark" | null | undefined,
): ThemeId {
  return systemScheme === "dark" ? "peony-dark" : "peony-light";
}
