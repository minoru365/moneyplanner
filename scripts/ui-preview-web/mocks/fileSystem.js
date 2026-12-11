export const documentDirectory = "mock://documents/";
export const cacheDirectory = "mock://cache/";

const memoryFiles = new Map();

function getQueryTheme() {
  if (typeof window === "undefined") return null;
  const params = new URLSearchParams(window.location.search);
  return params.get("theme");
}

export async function getInfoAsync(uri) {
  if (uri.endsWith("theme-preference.json") && getQueryTheme()) {
    return { exists: true, isDirectory: false, uri };
  }
  return { exists: memoryFiles.has(uri), isDirectory: false, uri };
}

export async function readAsStringAsync(uri) {
  if (uri.endsWith("theme-preference.json")) {
    const theme = getQueryTheme();
    if (theme) return JSON.stringify({ themeId: theme });
  }
  return memoryFiles.get(uri) ?? "";
}

export async function writeAsStringAsync(uri, content) {
  memoryFiles.set(uri, content);
}

export async function deleteAsync(uri) {
  memoryFiles.delete(uri);
}

export default {
  documentDirectory,
  cacheDirectory,
  getInfoAsync,
  readAsStringAsync,
  writeAsStringAsync,
  deleteAsync,
};
