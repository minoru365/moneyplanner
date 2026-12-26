import { File, Paths } from "expo-file-system";

import { type ThemeId } from "@/constants/Themes";
import {
  parseThemePreference,
  serializeThemePreference,
} from "@/lib/themePreferenceFormat";

const THEME_PREFERENCE_FILE = "theme-preference.json";

function preferenceFile(): File {
  return new File(Paths.document, THEME_PREFERENCE_FILE);
}

export async function loadThemePreference(): Promise<ThemeId | null> {
  try {
    const file = preferenceFile();
    if (!file.exists) return null;
    const raw = await file.text();
    return parseThemePreference(raw);
  } catch {
    return null;
  }
}

export async function saveThemePreference(themeId: ThemeId): Promise<void> {
  try {
    await preferenceFile().write(serializeThemePreference(themeId));
  } catch {
    // 保存失敗は致命的でないため無視（次回起動時はデフォルト）
  }
}
