import { execFileSync } from "node:child_process";
import fs from "node:fs";
import http from "node:http";
import path from "node:path";

const REPO_ROOT = process.cwd();
const EXPORT_DIR = path.join(REPO_ROOT, ".expo", "ui-preview-web-dist");

const MIME_TYPES = {
  ".html": "text/html; charset=utf-8",
  ".js": "application/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".svg": "image/svg+xml",
  ".ico": "image/x-icon",
  ".ttf": "font/ttf",
  ".woff": "font/woff",
  ".woff2": "font/woff2",
};

function parseArgs(argv) {
  let port = 4173;
  let skipBuild = false;
  for (let i = 0; i < argv.length; i += 1) {
    if (argv[i] === "--port" && argv[i + 1]) {
      port = Number(argv[i + 1]) || 4173;
      i += 1;
    } else if (argv[i] === "--no-build") {
      skipBuild = true;
    }
  }
  return { port, skipBuild };
}

function buildWorkbenchHtml() {
  return `<!doctype html>
<html lang="ja">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width, initial-scale=1" />
<title>NANBO ローカル実機再現プレビュー</title>
<style>
  * { box-sizing: border-box; }
  body {
    margin: 0;
    min-height: 100vh;
    font-family: -apple-system, BlinkMacSystemFont, "Hiragino Sans", "Segoe UI", sans-serif;
    background: #0F1419;
    color: #F3F4F6;
    display: flex;
    align-items: center;
    justify-content: center;
    gap: 28px;
    padding: 20px;
  }
  .controls {
    width: 280px;
    background: #1B222C;
    border: 1px solid #2D3748;
    border-radius: 16px;
    padding: 18px;
    display: flex;
    flex-direction: column;
    gap: 16px;
  }
  .controls h1 { font-size: 16px; margin: 0; }
  .controls .sub { font-size: 12px; color: #9CA3AF; margin: 4px 0 0; }
  .group-label {
    font-size: 11px;
    font-weight: 700;
    color: #9CA3AF;
    text-transform: uppercase;
    letter-spacing: 0.04em;
    margin-bottom: 6px;
  }
  .btn-grid {
    display: grid;
    grid-template-columns: 1fr 1fr;
    gap: 6px;
  }
  .btn-col {
    display: flex;
    flex-direction: column;
    gap: 6px;
  }
  button {
    appearance: none;
    border: 1px solid #374151;
    background: #111827;
    color: #E5E7EB;
    border-radius: 10px;
    padding: 8px 10px;
    font-size: 13px;
    font-weight: 600;
    cursor: pointer;
    text-align: left;
  }
  button:hover { background: #1F2937; }
  button.active {
    background: #AE4E63;
    border-color: #E095A3;
    color: #FFFFFF;
  }
  .device-shell {
    position: relative;
    background: #111;
    border-radius: 52px;
    padding: 12px;
    box-shadow: 0 28px 80px rgba(0, 0, 0, 0.55), inset 0 0 0 2px #333;
  }
  .device-shell.se-shell {
    border-radius: 36px;
    padding: 14px 12px;
  }
  .screen-wrap {
    overflow: hidden;
    border-radius: 42px;
    display: flex;
    flex-direction: column;
    position: relative;
  }
  .se-shell .screen-wrap {
    border-radius: 22px;
  }
  /* 実機の SafeArea 上部（ノッチ／Dynamic Island）をアプリ領域と分離して再現 */
  .status-bar {
    flex: 0 0 auto;
    display: flex;
    align-items: center;
    justify-content: space-between;
    padding: 0 24px;
    font-size: 13px;
    font-weight: 700;
    user-select: none;
    position: relative;
  }
  .status-bar.has-island {
    height: 52px;
    padding-top: 6px;
  }
  .status-bar.compact {
    height: 24px;
    padding: 0 14px;
    font-size: 12px;
  }
  .island {
    position: absolute;
    top: 11px;
    left: 50%;
    transform: translateX(-50%);
    width: 112px;
    height: 30px;
    background: #000;
    border-radius: 999px;
    pointer-events: none;
  }
  .status-icons {
    display: flex;
    align-items: center;
    gap: 5px;
    font-size: 11px;
    letter-spacing: 0.02em;
  }
  iframe {
    display: block;
    border: 0;
    flex: 1 1 auto;
    width: 100%;
  }
  .home-indicator-area {
    flex: 0 0 auto;
    height: 18px;
    display: flex;
    align-items: center;
    justify-content: center;
  }
  .home-indicator {
    width: 130px;
    height: 5px;
    border-radius: 999px;
  }
</style>
</head>
<body>
  <aside class="controls">
    <div>
      <h1>NANBO デモプレビュー</h1>
      <p class="sub">架空デモデータ・CRUD動作・Firebase非接続</p>
    </div>

    <div>
      <div class="group-label">配色テーマ</div>
      <div class="btn-grid" id="theme-btns"></div>
    </div>

    <div>
      <div class="group-label">画面ショートカット</div>
      <div class="btn-grid" id="route-btns"></div>
    </div>

    <div>
      <div class="group-label">起動・エラー状態</div>
      <div class="btn-col" id="scenario-btns"></div>
    </div>

    <div>
      <div class="group-label">iPhone サイズ</div>
      <div class="btn-col" id="size-btns"></div>
    </div>

    <button id="reload-btn" style="text-align:center;">画面をリセット / 再読込</button>
  </aside>

  <main class="device-shell" id="device-shell">
    <div class="screen-wrap" id="screen-wrap">
      <div class="status-bar has-island" id="status-bar">
        <span>9:41</span>
        <div class="island" id="island"></div>
        <div class="status-icons">
          <span>5G</span>
          <span>100%</span>
        </div>
      </div>
      <iframe id="app-frame" title="NANBO App Preview"></iframe>
      <div class="home-indicator-area" id="home-area">
        <div class="home-indicator" id="home-indicator"></div>
      </div>
    </div>
  </main>

<script>
  const THEME_BG = {
    "peony-light": { bg: "#F7F2EE", fg: "#3E3534", pill: "rgba(62,53,52,0.28)" },
    "peony-dark": { bg: "#161312", fg: "#F0EBE8", pill: "rgba(240,235,232,0.32)" },
    "lavender-light": { bg: "#F5F2FA", fg: "#3B3645", pill: "rgba(59,54,69,0.28)" },
    "lavender-dark": { bg: "#14121D", fg: "#ECE9F4", pill: "rgba(236,233,244,0.32)" },
  };
  const THEMES = [
    { id: "peony-light", label: "ピオニー 明" },
    { id: "peony-dark", label: "ピオニー 暗" },
    { id: "lavender-light", label: "ラベンダー 明" },
    { id: "lavender-dark", label: "ラベンダー 暗" },
  ];
  const ROUTES = [
    { route: "/", scenario: "home", label: "記録" },
    { route: "/history", scenario: "home", label: "履歴" },
    { route: "/summary", scenario: "home", label: "集計" },
    { route: "/settings", scenario: "home", label: "設定" },
    { route: "/help", scenario: "home", label: "ヘルプ" },
    { route: "/auth", scenario: "auth", label: "ログイン" },
    { route: "/household", scenario: "household", label: "世帯作成" },
  ];
  const SCENARIOS = [
    { route: "/", scenario: "loading_server", label: "起動中（サーバー確認）" },
    { route: "/", scenario: "retrying", label: "起動再試行中" },
    { route: "/", scenario: "error", label: "オフライン起動エラー" },
  ];
  const SIZES = [
    { id: "se", label: "iPhone SE (375 × 667)", w: 375, h: 667, island: false, homeBar: false },
    { id: "16", label: "iPhone 16 (390 × 844)", w: 390, h: 844, island: true, homeBar: true },
    { id: "max", label: "iPhone Pro Max (430 × 932)", w: 430, h: 932, island: true, homeBar: true },
  ];

  let state = { theme: "peony-light", route: "/", scenario: "home", size: "16" };
  const shell = document.getElementById("device-shell");
  const frame = document.getElementById("app-frame");
  const screenWrap = document.getElementById("screen-wrap");
  const statusBar = document.getElementById("status-bar");
  const island = document.getElementById("island");
  const homeArea = document.getElementById("home-area");
  const homeIndicator = document.getElementById("home-indicator");

  function render() {
    const size = SIZES.find((s) => s.id === state.size) || SIZES[1];
    const palette = THEME_BG[state.theme] || THEME_BG["peony-light"];
    const statusH = size.island ? 52 : 24;
    const homeH = size.homeBar ? 18 : 0;

    shell.classList.toggle("se-shell", !size.island);
    statusBar.className = "status-bar " + (size.island ? "has-island" : "compact");
    statusBar.style.background = palette.bg;
    statusBar.style.color = palette.fg;
    island.style.display = size.island ? "block" : "none";

    homeArea.style.display = size.homeBar ? "flex" : "none";
    homeArea.style.background = palette.bg;
    homeIndicator.style.background = palette.pill;

    screenWrap.style.width = size.w + "px";
    screenWrap.style.height = size.h + "px";
    screenWrap.style.background = palette.bg;
    frame.style.height = (size.h - statusH - homeH) + "px";

    frame.src = state.route + "?scenario=" + encodeURIComponent(state.scenario) + "&theme=" + encodeURIComponent(state.theme) + "&_=" + Date.now();

    document.querySelectorAll("[data-theme]").forEach((el) => {
      el.classList.toggle("active", el.dataset.theme === state.theme);
    });
    document.querySelectorAll("[data-nav]").forEach((el) => {
      el.classList.toggle("active", el.dataset.nav === state.route + "|" + state.scenario);
    });
    document.querySelectorAll("[data-size]").forEach((el) => {
      el.classList.toggle("active", el.dataset.size === state.size);
    });
  }

  function makeBtn(label, onClick, attrs) {
    const b = document.createElement("button");
    b.textContent = label;
    Object.entries(attrs).forEach(([k, v]) => { b.dataset[k] = v; });
    b.addEventListener("click", onClick);
    return b;
  }

  const themeBox = document.getElementById("theme-btns");
  THEMES.forEach((t) => {
    themeBox.appendChild(makeBtn(t.label, () => { state.theme = t.id; render(); }, { theme: t.id }));
  });

  const routeBox = document.getElementById("route-btns");
  ROUTES.forEach((r) => {
    routeBox.appendChild(makeBtn(r.label, () => { state.route = r.route; state.scenario = r.scenario; render(); }, { nav: r.route + "|" + r.scenario }));
  });

  const scenarioBox = document.getElementById("scenario-btns");
  SCENARIOS.forEach((s) => {
    scenarioBox.appendChild(makeBtn(s.label, () => { state.route = s.route; state.scenario = s.scenario; render(); }, { nav: s.route + "|" + s.scenario }));
  });

  const sizeBox = document.getElementById("size-btns");
  SIZES.forEach((sz) => {
    sizeBox.appendChild(makeBtn(sz.label, () => { state.size = sz.id; render(); }, { size: sz.id }));
  });

  document.getElementById("reload-btn").addEventListener("click", render);
  render();
</script>
</body>
</html>`;
}

function main() {
  const { port, skipBuild } = parseArgs(process.argv.slice(2));

  if (!skipBuild || !fs.existsSync(path.join(EXPORT_DIR, "index.html"))) {
    console.log("Exporting Web UI preview bundle...");
    const expoCli = path.join(REPO_ROOT, "node_modules", "expo", "bin", "cli");
    execFileSync(
      process.execPath,
      [
        expoCli,
        "export",
        "--platform",
        "web",
        "--output-dir",
        EXPORT_DIR,
        "--clear",
      ],
      {
        cwd: REPO_ROOT,
        stdio: "inherit",
        env: { ...process.env, EXPO_NO_TELEMETRY: "1" },
      },
    );
  }

  const workbenchHtml = buildWorkbenchHtml();
  const server = http.createServer((req, res) => {
    const urlPath = (req.url ?? "/").split("?")[0];
    if (urlPath === "/__preview") {
      res.writeHead(200, { "Content-Type": "text/html; charset=utf-8" });
      res.end(workbenchHtml);
      return;
    }

    const safeRelPath = path
      .normalize(decodeURIComponent(urlPath))
      .replace(/^(\.\.(\/|\\|$))+/, "");
    let filePath = path.join(EXPORT_DIR, safeRelPath);

    if (!fs.existsSync(filePath) || fs.statSync(filePath).isDirectory()) {
      const htmlCandidate = `${filePath}.html`;
      if (fs.existsSync(htmlCandidate)) {
        filePath = htmlCandidate;
      } else {
        filePath = path.join(EXPORT_DIR, "index.html");
      }
    }

const PREVIEW_SCROLLBAR_STYLE = `<style data-preview-ios-scrollbar>
  @supports not selector(::-webkit-scrollbar) {
    * {
      scrollbar-width: thin;
      scrollbar-color: rgba(142, 142, 152, 0.36) transparent;
    }
  }
  *::-webkit-scrollbar {
    width: 5px;
    height: 5px;
  }
  *::-webkit-scrollbar-track,
  *::-webkit-scrollbar-corner {
    background: transparent;
  }
  *::-webkit-scrollbar-thumb {
    background: rgba(142, 142, 152, 0.36);
    border-radius: 999px;
  }
  *::-webkit-scrollbar-thumb:hover {
    background: rgba(142, 142, 152, 0.62);
  }
  *::-webkit-scrollbar-button {
    display: none;
    width: 0;
    height: 0;
  }
</style>`;

    const ext = path.extname(filePath).toLowerCase();
    res.writeHead(200, {
      "Content-Type": MIME_TYPES[ext] ?? "application/octet-stream",
    });
    if (ext === ".html") {
      const html = fs.readFileSync(filePath, "utf8");
      const injected = html.includes("</head>")
        ? html.replace("</head>", `${PREVIEW_SCROLLBAR_STYLE}</head>`)
        : `${PREVIEW_SCROLLBAR_STYLE}${html}`;
      res.end(injected);
      return;
    }
    fs.createReadStream(filePath).pipe(res);
  });

  server.listen(port, "127.0.0.1", () => {
    console.log(`NANBO デモプレビュー起動: http://127.0.0.1:${port}/__preview`);
    console.log("終了するには Ctrl+C を押してください。");
  });
}

main();
