const memoryFiles = new Map();

function getQueryTheme() {
  if (typeof window === "undefined") return null;
  const params = new URLSearchParams(window.location.search);
  return params.get("theme");
}

function resolveUri(parts) {
  return parts
    .map((part) => (typeof part === "string" ? part : (part?.uri ?? "")))
    .reduce((acc, part) => {
      if (!acc) return part;
      const trimmedAcc = acc.endsWith("/") ? acc.slice(0, -1) : acc;
      const trimmedPart = part.startsWith("/") ? part.slice(1) : part;
      return `${trimmedAcc}/${trimmedPart}`;
    }, "");
}

export const EncodingType = {
  UTF8: "utf8",
  Base64: "base64",
};

export const Paths = {
  document: { uri: "mock://documents/" },
  cache: { uri: "mock://cache/" },
};

export class File {
  constructor(...uris) {
    this.uri = resolveUri(uris);
  }

  get exists() {
    if (this.uri.endsWith("theme-preference.json") && getQueryTheme()) {
      return true;
    }
    return memoryFiles.has(this.uri);
  }

  async text() {
    if (this.uri.endsWith("theme-preference.json")) {
      const theme = getQueryTheme();
      if (theme) return JSON.stringify({ themeId: theme });
    }
    return memoryFiles.get(this.uri) ?? "";
  }

  async base64() {
    return memoryFiles.get(this.uri) ?? "";
  }

  async write(content) {
    memoryFiles.set(this.uri, typeof content === "string" ? content : "");
  }

  delete() {
    memoryFiles.delete(this.uri);
  }
}

export default {
  EncodingType,
  Paths,
  File,
};
