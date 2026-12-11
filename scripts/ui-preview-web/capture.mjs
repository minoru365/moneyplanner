import { execFile, execFileSync } from "node:child_process";
import fs from "node:fs";
import http from "node:http";
import os from "node:os";
import path from "node:path";
import { promisify } from "node:util";

const execFileAsync = promisify(execFile);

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
  for (let i = 0; i < argv.length; i += 1) {
    if (argv[i] === "--out" && argv[i + 1]) {
      outDir = path.resolve(argv[i + 1]);
      i += 1;
    } else if (argv[i] === "--no-build") {
      skipBuild = true;
    }
  }
  return { outDir, skipBuild };
}

async function main() {
  const { outDir, skipBuild } = parseArgs(process.argv.slice(2));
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

  const captures = [
    {
      name: "startup-loading-light.png",
      query: "?scenario=loading_server&theme=peony-light",
      budgetMs: 2500,
    },
    {
      name: "startup-loading-dark.png",
      query: "?scenario=loading_server&theme=peony-dark",
      budgetMs: 2500,
    },
    {
      name: "startup-retrying-light.png",
      query: "?scenario=retrying&theme=peony-light",
      budgetMs: 2500,
    },
    {
      name: "startup-error-light.png",
      query: "?scenario=error&theme=peony-light",
      budgetMs: 12000,
    },
    {
      name: "startup-error-dark.png",
      query: "?scenario=error&theme=peony-dark",
      budgetMs: 12000,
    },
    {
      name: "home-light.png",
      query: "?scenario=home&theme=peony-light",
      budgetMs: 2500,
    },
  ];

  const tempProfileDir = fs.mkdtempSync(
    path.join(os.tmpdir(), "mp-ui-preview-"),
  );

  try {
    for (const item of captures) {
      const targetUrl = `http://127.0.0.1:${port}/${item.query}`;
      const shotPath = path.join(outDir, item.name);
      await execFileAsync(
        browser,
        [
          "--headless=new",
          "--disable-gpu",
          "--disable-extensions",
          "--no-first-run",
          "--no-default-browser-check",
          `--user-data-dir=${tempProfileDir}`,
          "--hide-scrollbars",
          "--window-size=500,844",
          "--force-device-scale-factor=1",
          `--virtual-time-budget=${item.budgetMs}`,
          `--screenshot=${shotPath}`,
          targetUrl,
        ],
        { timeout: 25000 },
      );
      console.log(`Captured: ${shotPath}`);
    }
  } finally {
    server.close();
    fs.rmSync(tempProfileDir, { recursive: true, force: true });
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
