import { File, Paths } from "expo-file-system";

import {
  parseHistoryDisplayPreference,
  serializeHistoryDisplayPreference,
  type HistoryDisplayPreference,
} from "@/lib/historyDisplayPreferenceFormat";

const HISTORY_DISPLAY_PREFERENCE_FILE = "history-display-preference.json";

function preferenceFile(): File {
  return new File(Paths.document, HISTORY_DISPLAY_PREFERENCE_FILE);
}

export async function loadHistoryDisplayPreference(): Promise<HistoryDisplayPreference | null> {
  try {
    const file = preferenceFile();
    if (!file.exists) return null;
    const raw = await file.text();
    return parseHistoryDisplayPreference(raw);
  } catch {
    return null;
  }
}

export async function saveHistoryDisplayPreference(
  preference: HistoryDisplayPreference,
): Promise<void> {
  try {
    await preferenceFile().write(serializeHistoryDisplayPreference(preference));
  } catch {
    // 保存失敗は致命的でないため無視（次回起動時はデフォルト）
  }
}
