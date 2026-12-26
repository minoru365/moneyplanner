// Web UI プレビュー専用の iOS 風 Alert.alert 実装（iOS 実機ではネイティブ UIAlertController を使用）。
// すべてのテキストは textContent で設定し、DOM へ安全に描画する。

function isDarkPreviewTheme() {
  if (typeof window === "undefined") return false;
  try {
    const params = new URLSearchParams(window.location.search);
    const theme = params.get("theme") || "";
    if (theme.endsWith("-dark")) return true;
    if (theme.endsWith("-light")) return false;
  } catch {
    // ignore
  }
  return Boolean(
    window.matchMedia &&
      window.matchMedia("(prefers-color-scheme: dark)").matches,
  );
}

class PreviewAlert {
  static alert(title, message, buttons) {
    if (typeof document === "undefined") return;

    const existing = document.getElementById("mp-preview-alert-overlay");
    if (existing) existing.remove();

    const dark = isDarkPreviewTheme();
    const resolvedButtons =
      Array.isArray(buttons) && buttons.length > 0
        ? buttons
        : [{ text: "OK", style: "default" }];

    const overlay = document.createElement("div");
    overlay.id = "mp-preview-alert-overlay";
    Object.assign(overlay.style, {
      position: "fixed",
      inset: "0",
      zIndex: "99999",
      display: "flex",
      alignItems: "center",
      justifyContent: "center",
      padding: "24px",
      backgroundColor: "rgba(0, 0, 0, 0.42)",
      backdropFilter: "blur(2px)",
      WebkitBackdropFilter: "blur(2px)",
      fontFamily:
        '-apple-system, BlinkMacSystemFont, "Hiragino Sans", "Segoe UI", sans-serif',
    });

    const card = document.createElement("div");
    card.setAttribute("role", "alertdialog");
    card.setAttribute("aria-modal", "true");
    Object.assign(card.style, {
      width: "100%",
      maxWidth: "280px",
      borderRadius: "14px",
      overflow: "hidden",
      backgroundColor: dark
        ? "rgba(42, 34, 37, 0.96)"
        : "rgba(255, 255, 255, 0.96)",
      color: dark ? "#F7EFF1" : "#24191D",
      boxShadow: dark
        ? "0 20px 50px rgba(0, 0, 0, 0.65)"
        : "0 18px 44px rgba(0, 0, 0, 0.22)",
      border: dark
        ? "1px solid rgba(255, 255, 255, 0.1)"
        : "1px solid rgba(0, 0, 0, 0.06)",
    });

    const body = document.createElement("div");
    Object.assign(body.style, {
      padding: "18px 16px 16px",
      textAlign: "center",
    });

    if (title) {
      const titleEl = document.createElement("div");
      titleEl.textContent = String(title);
      Object.assign(titleEl.style, {
        fontSize: "16px",
        fontWeight: "700",
        lineHeight: "1.35",
        marginBottom: message ? "6px" : "0",
      });
      body.appendChild(titleEl);
    }

    if (message) {
      const msgEl = document.createElement("div");
      msgEl.textContent = String(message);
      Object.assign(msgEl.style, {
        fontSize: "13px",
        lineHeight: "1.45",
        whiteSpace: "pre-wrap",
        color: dark ? "#D5C6CA" : "#5D4B51",
        maxHeight: "340px",
        overflowY: "auto",
      });
      body.appendChild(msgEl);
    }

    card.appendChild(body);

    const dividerColor = dark
      ? "rgba(255, 255, 255, 0.12)"
      : "rgba(0, 0, 0, 0.12)";
    const isRow = resolvedButtons.length === 2;
    const actions = document.createElement("div");
    Object.assign(actions.style, {
      display: "flex",
      flexDirection: isRow ? "row" : "column",
      borderTop: `1px solid ${dividerColor}`,
    });

    const close = () => {
      overlay.remove();
    };

    resolvedButtons.forEach((btn, index) => {
      const buttonEl = document.createElement("button");
      buttonEl.type = "button";
      buttonEl.textContent = btn?.text ? String(btn.text) : "OK";
      const isDestructive = btn?.style === "destructive";
      const isCancel = btn?.style === "cancel";
      Object.assign(buttonEl.style, {
        flex: isRow ? "1" : "0 0 auto",
        width: isRow ? "50%" : "100%",
        minHeight: "44px",
        padding: "10px 12px",
        border: "none",
        borderLeft: isRow && index > 0 ? `1px solid ${dividerColor}` : "none",
        borderTop: !isRow && index > 0 ? `1px solid ${dividerColor}` : "none",
        background: "transparent",
        cursor: "pointer",
        fontSize: "16px",
        fontWeight: isCancel ? "600" : isDestructive ? "600" : "500",
        color: isDestructive
          ? dark
            ? "#FF6B7A"
            : "#D32F2F"
          : isCancel
            ? dark
              ? "#E8DCE0"
              : "#4A3C41"
            : dark
              ? "#7AB8FF"
              : "#007AFF",
      });
      buttonEl.addEventListener("click", () => {
        close();
        if (typeof btn?.onPress === "function") {
          btn.onPress();
        }
      });
      actions.appendChild(buttonEl);
    });

    card.appendChild(actions);
    overlay.appendChild(card);
    document.body.appendChild(overlay);
  }
}

export default PreviewAlert;
