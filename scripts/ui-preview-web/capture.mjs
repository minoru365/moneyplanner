import { execFileSync, spawn } from "node:child_process";
import fs from "node:fs";
import http from "node:http";
import os from "node:os";
import path from "node:path";

const REPO_ROOT = process.cwd();
const EXPORT_DIR = path.join(REPO_ROOT, ".expo", "ui-preview-web-dist");
const DEFAULT_OUT_DIR = path.join(REPO_ROOT, ".expo", "ui-preview-web-shots");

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

function findBrowserExecutable() {
  const candidates = [
    "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe",
    "C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe",
    "C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe",
  ];
  for (const candidate of candidates) {
    if (fs.existsSync(candidate)) return candidate;
  }
  throw new Error("Chrome or Edge executable was not found");
}

function startStaticServer(rootDir) {
  return new Promise((resolve, reject) => {
    const server = http.createServer((req, res) => {
      const urlPath = (req.url ?? "/").split("?")[0];
      const safeRelPath = path
        .normalize(decodeURIComponent(urlPath))
        .replace(/^(\.\.(\/|\\|$))+/, "");
      let filePath = path.join(rootDir, safeRelPath);

      if (!fs.existsSync(filePath) || fs.statSync(filePath).isDirectory()) {
        const htmlCandidate = `${filePath}.html`;
        if (fs.existsSync(htmlCandidate)) {
          filePath = htmlCandidate;
        } else {
          filePath = path.join(rootDir, "index.html");
        }
      }

      const ext = path.extname(filePath).toLowerCase();
      res.writeHead(200, {
        "Content-Type": MIME_TYPES[ext] ?? "application/octet-stream",
      });
      fs.createReadStream(filePath).pipe(res);
    });

    server.on("error", reject);
    server.listen(0, "127.0.0.1", () => {
      const address = server.address();
      resolve({ server, port: address.port });
    });
  });
}

function parseArgs(argv) {
  let outDir = DEFAULT_OUT_DIR;
  let skipBuild = false;
  let preset = "all";
  for (let i = 0; i < argv.length; i += 1) {
    if (argv[i] === "--out" && argv[i + 1]) {
      outDir = path.resolve(argv[i + 1]);
      i += 1;
    } else if (argv[i] === "--no-build") {
      skipBuild = true;
    } else if (argv[i] === "--set" && argv[i + 1]) {
      preset = argv[i + 1];
      i += 1;
    }
  }
  return { outDir, skipBuild, preset };
}

function buildCaptureList(preset) {
  const startup = [
    {
      name: "startup-loading-light.png",
      route: "/",
      query: "?scenario=loading_server&theme=peony-light",
      waitMs: 1200,
    },
    {
      name: "startup-loading-dark.png",
      route: "/",
      query: "?scenario=loading_server&theme=peony-dark",
      waitMs: 1200,
    },
    {
      name: "startup-retrying-light.png",
      route: "/",
      query: "?scenario=retrying&theme=peony-light",
      waitMs: 1200,
    },
    {
      name: "startup-error-light.png",
      route: "/",
      query: "?scenario=error&theme=peony-light",
      waitMs: 10500,
    },
    {
      name: "startup-error-dark.png",
      route: "/",
      query: "?scenario=error&theme=peony-dark",
      waitMs: 10500,
    },
  ];

  const tabs = [
    {
      name: "tab-record-se-light.png",
      route: "/",
      query: "?scenario=home&theme=peony-light",
      waitMs: 1200,
      width: 375,
      height: 643,
    },
    {
      name: "tab-record-se-dark.png",
      route: "/",
      query: "?scenario=home&theme=peony-dark",
      waitMs: 1200,
      width: 375,
      height: 643,
    },
    {
      name: "tab-record-light.png",
      route: "/",
      query: "?scenario=home&theme=peony-light",
      waitMs: 1200,
    },
    {
      name: "tab-record-dark.png",
      route: "/",
      query: "?scenario=home&theme=peony-dark",
      waitMs: 1200,
    },
    {
      name: "tab-history-light.png",
      route: "/history",
      query: "?scenario=home&theme=peony-light",
      waitMs: 1400,
    },
    {
      name: "tab-history-dark.png",
      route: "/history",
      query: "?scenario=home&theme=peony-dark",
      waitMs: 1400,
    },
    {
      name: "tab-summary-light.png",
      route: "/summary",
      query: "?scenario=home&theme=peony-light",
      waitMs: 1400,
    },
    {
      name: "tab-summary-dark.png",
      route: "/summary",
      query: "?scenario=home&theme=peony-dark",
      waitMs: 1400,
    },
    {
      name: "tab-summary-categories-light.png",
      route: "/summary",
      query: "?scenario=home&theme=peony-light",
      waitMs: 1400,
      afterScript: `(() => {
        const scrollers = Array.from(document.querySelectorAll('*')).filter(el => el.scrollHeight > el.clientHeight + 120);
        if (scrollers[0]) scrollers[0].scrollTop = 360;
      })()`,
      afterWaitMs: 300,
    },
    {
      name: "tab-summary-categories-dark.png",
      route: "/summary",
      query: "?scenario=home&theme=peony-dark",
      waitMs: 1400,
      afterScript: `(() => {
        const scrollers = Array.from(document.querySelectorAll('*')).filter(el => el.scrollHeight > el.clientHeight + 120);
        if (scrollers[0]) scrollers[0].scrollTop = 360;
      })()`,
      afterWaitMs: 300,
    },
    {
      name: "tab-summary-yearly-light.png",
      route: "/summary",
      query: "?scenario=home&theme=peony-light",
      waitMs: 1400,
      afterScript: `(() => {
        const el = Array.from(document.querySelectorAll('[role="tab"], [role="button"], div, span')).find(n => (n.textContent || '').trim() === '年次');
        if (el) el.click();
      })()`,
      afterWaitMs: 700,
    },
    {
      name: "tab-summary-yearly-dark.png",
      route: "/summary",
      query: "?scenario=home&theme=peony-dark",
      waitMs: 1400,
      afterScript: `(() => {
        const el = Array.from(document.querySelectorAll('[role="tab"], [role="button"], div, span')).find(n => (n.textContent || '').trim() === '年次');
        if (el) el.click();
      })()`,
      afterWaitMs: 700,
    },
    {
      name: "tab-settings-light.png",
      route: "/settings",
      query: "?scenario=home&theme=peony-light",
      waitMs: 1400,
    },
    {
      name: "tab-settings-dark.png",
      route: "/settings",
      query: "?scenario=home&theme=peony-dark",
      waitMs: 1400,
    },
    {
      name: "tab-settings-icon-picker-light.png",
      route: "/settings",
      query: "?scenario=home&theme=peony-light",
      waitMs: 1400,
      afterScript: `(() => {
        const clickExact = (label) => {
          const matches = Array.from(document.querySelectorAll('[role="button"], div, span')).filter(n => (n.textContent || '').trim() === label);
          const target = matches[matches.length - 1];
          if (target) target.click();
          return Boolean(target);
        };
        clickExact('カテゴリ・内訳');
        setTimeout(() => {
          const edits = Array.from(document.querySelectorAll('[role="button"], div, span')).filter(n => (n.textContent || '').trim() === '編集');
          if (edits[0]) edits[0].click();
        }, 500);
      })()`,
      afterWaitMs: 1200,
    },
    {
      name: "tab-settings-icon-picker-dark.png",
      route: "/settings",
      query: "?scenario=home&theme=peony-dark",
      waitMs: 1400,
      afterScript: `(() => {
        const clickExact = (label) => {
          const matches = Array.from(document.querySelectorAll('[role="button"], div, span')).filter(n => (n.textContent || '').trim() === label);
          const target = matches[matches.length - 1];
          if (target) target.click();
          return Boolean(target);
        };
        clickExact('カテゴリ・内訳');
        setTimeout(() => {
          const edits = Array.from(document.querySelectorAll('[role="button"], div, span')).filter(n => (n.textContent || '').trim() === '編集');
          if (edits[0]) edits[0].click();
        }, 500);
      })()`,
      afterWaitMs: 1200,
    },
    {
      name: "tab-help-light.png",
      route: "/help",
      query: "?scenario=home&theme=peony-light",
      waitMs: 1200,
    },
    {
      name: "tab-help-dark.png",
      route: "/help",
      query: "?scenario=home&theme=lavender-dark",
      waitMs: 1200,
    },
    {
      name: "screen-auth-light.png",
      route: "/auth",
      query: "?scenario=auth&theme=peony-light",
      waitMs: 1200,
    },
    {
      name: "screen-household-light.png",
      route: "/household",
      query: "?scenario=household&theme=lavender-light",
      waitMs: 1200,
    },
  ];

  if (preset === "startup") return startup;
  if (preset === "tabs") return tabs;
  return [...tabs, ...startup];
}

async function waitForDevToolsEndpoint(child, timeoutMs = 15000) {
  return new Promise((resolve, reject) => {
    let stderrBuf = "";
    const timer = setTimeout(() => {
      reject(new Error(`Timed out waiting for DevTools endpoint.\n${stderrBuf}`));
    }, timeoutMs);

    const onData = (chunk) => {
      stderrBuf += chunk.toString("utf8");
      const match = stderrBuf.match(/DevTools listening on (ws:\/\/[^\s]+)/);
      if (match) {
        clearTimeout(timer);
        child.stderr.off("data", onData);
        resolve(match[1]);
      }
    };

    child.stderr.on("data", onData);
    child.once("exit", (code) => {
      clearTimeout(timer);
      reject(new Error(`Browser exited early (${code}).\n${stderrBuf}`));
    });
  });
}

function createCdpClient(wsUrl) {
  return new Promise((resolve, reject) => {
    const ws = new WebSocket(wsUrl);
    let nextId = 1;
    const pending = new Map();

    ws.addEventListener("open", () => {
      resolve({
        send(method, params = {}, sessionId) {
          const id = nextId++;
          const payload = { id, method, params };
          if (sessionId) payload.sessionId = sessionId;
          return new Promise((res, rej) => {
            pending.set(id, { res, rej });
            ws.send(JSON.stringify(payload));
          });
        },
        close() {
          ws.close();
        },
      });
    });

    ws.addEventListener("message", (event) => {
      const msg = JSON.parse(String(event.data));
      if (msg.id && pending.has(msg.id)) {
        const { res, rej } = pending.get(msg.id);
        pending.delete(msg.id);
        if (msg.error) {
          rej(new Error(`${msg.error.code}: ${msg.error.message}`));
        } else {
          res(msg.result);
        }
      }
    });

    ws.addEventListener("error", (err) => {
      reject(err);
    });
  });
}

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function main() {
  const { outDir, skipBuild, preset } = parseArgs(process.argv.slice(2));
  const browser = findBrowserExecutable();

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

  fs.mkdirSync(outDir, { recursive: true });
  const { server, port } = await startStaticServer(EXPORT_DIR);
  const captures = buildCaptureList(preset);

  const tempProfileDir = fs.mkdtempSync(
    path.join(os.tmpdir(), "mp-ui-preview-"),
  );

  const chrome = spawn(
    browser,
    [
      "--headless=new",
      "--disable-gpu",
      "--disable-extensions",
      "--no-first-run",
      "--no-default-browser-check",
      "--hide-scrollbars",
      "--remote-debugging-port=0",
      `--user-data-dir=${tempProfileDir}`,
      "about:blank",
    ],
    { stdio: ["ignore", "pipe", "pipe"] },
  );

  let cdp = null;
  try {
    const browserWsUrl = await waitForDevToolsEndpoint(chrome);
    cdp = await createCdpClient(browserWsUrl);

    const { targetId } = await cdp.send("Target.createTarget", {
      url: "about:blank",
    });
    const { sessionId } = await cdp.send("Target.attachToTarget", {
      targetId,
      flatten: true,
    });

    await cdp.send("Page.enable", {}, sessionId);
    await cdp.send("Runtime.enable", {}, sessionId);
    await cdp.send(
      "Emulation.setDeviceMetricsOverride",
      {
        width: 390,
        height: 844,
        deviceScaleFactor: 2,
        mobile: true,
      },
      sessionId,
    );

    const layoutReport = [];
    for (const item of captures) {
      await cdp.send(
        "Emulation.setDeviceMetricsOverride",
        {
          width: item.width ?? 390,
          height: item.height ?? 844,
          deviceScaleFactor: 2,
          mobile: true,
        },
        sessionId,
      );
      const targetUrl = `http://127.0.0.1:${port}${item.route}${item.query}`;
      await cdp.send("Page.navigate", { url: targetUrl }, sessionId);
      await sleep(item.waitMs);
      if (item.afterScript) {
        await cdp.send(
          "Runtime.evaluate",
          { expression: item.afterScript, returnByValue: true },
          sessionId,
        );
        await sleep(item.afterWaitMs ?? 500);
      }

      const metrics = await cdp.send(
        "Runtime.evaluate",
        {
          expression: `JSON.stringify({
            innerWidth: window.innerWidth,
            scrollWidth: document.documentElement.scrollWidth,
            overflowX: document.documentElement.scrollWidth > window.innerWidth + 1,
            textLen: (document.body.innerText || "").trim().length
          })`,
          returnByValue: true,
        },
        sessionId,
      );
      const parsed = JSON.parse(metrics.result?.value ?? "{}");
      layoutReport.push({ name: item.name, ...parsed });

      const { data } = await cdp.send(
        "Page.captureScreenshot",
        { format: "png" },
        sessionId,
      );
      const shotPath = path.join(outDir, item.name);
      fs.writeFileSync(shotPath, Buffer.from(data, "base64"));
      console.log(
        `Captured: ${item.name} (width=${parsed.innerWidth}, overflowX=${parsed.overflowX}, textLen=${parsed.textLen})`,
      );
    }

    const overflowItems = layoutReport.filter((r) => r.overflowX);
    if (overflowItems.length > 0) {
      console.warn(
        `WARNING: horizontal overflow detected in: ${overflowItems.map((i) => i.name).join(", ")}`,
      );
    }
  } finally {
    if (cdp) {
      try {
        await cdp.send("Browser.close");
      } catch {
        // ignore
      }
      cdp.close();
    }
    chrome.kill();
    await new Promise((resolve) => {
      if (chrome.exitCode !== null || chrome.killed) {
        setTimeout(resolve, 250);
        return;
      }
      chrome.once("exit", () => setTimeout(resolve, 150));
      setTimeout(resolve, 1500);
    });
    server.close();
    try {
      fs.rmSync(tempProfileDir, {
        recursive: true,
        force: true,
        maxRetries: 5,
        retryDelay: 200,
      });
    } catch {
      // Windows で一時プロファイルのロック解除が遅れた場合はスキップ
    }
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
