/**
 * @author Trương Công Quảng Đại
 * @file src/scripts/serve-web.js
 * @description May chu HTTP tinh noi bo phuc vu giao dien web src/web/, bundle ethers.js cuc bo
 *              (chay 100% offline khong can CDN) va danh sach vi demo cong khai. Chan path traversal.
 */

const fs = require("fs");
const path = require("path");
const http = require("http");

const MIME_TYPES = {
  ".html": "text/html; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".js": "application/javascript; charset=utf-8",
  ".mjs": "application/javascript; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".ico": "image/x-icon",
  ".txt": "text/plain; charset=utf-8",
};

function sendText(res, statusCode, message) {
  res.writeHead(statusCode, {
    "Content-Type": "text/plain; charset=utf-8",
    "X-Content-Type-Options": "nosniff",
  });
  res.end(message);
}

function serveFile(res, filePath) {
  fs.stat(filePath, (err, stats) => {
    if (err || !stats.isFile()) {
      sendText(res, 404, "Not Found");
      return;
    }

    const ext = path.extname(filePath).toLowerCase();
    const contentType = MIME_TYPES[ext] || "application/octet-stream";

    res.writeHead(200, {
      "Content-Type": contentType,
      "X-Content-Type-Options": "nosniff",
      "Cache-Control": "no-store",
    });

    const stream = fs.createReadStream(filePath);
    stream.on("error", () => {
      if (!res.headersSent) {
        sendText(res, 500, "Internal Server Error");
      } else {
        res.destroy();
      }
    });
    stream.pipe(res);
  });
}

/**
 * Khoi tao HTTP static server voi co che chan path traversal.
 * @param {{ rootDir?: string }} [options]
 * @returns {http.Server}
 */
function createStaticServer(options = {}) {
  const rootDir = path.resolve(options.rootDir || path.resolve(__dirname, "..", ".."));
  const webDir = path.resolve(rootDir, "src", "web");

  const allowlistedAssets = new Map([
    ["/vendor/ethers.min.js", path.resolve(rootDir, "node_modules", "ethers", "dist", "ethers.min.js")],
    ["/data/demo_keys/demo-accounts.json", path.resolve(rootDir, "data", "demo_keys", "demo-accounts.json")],
  ]);

  return http.createServer((req, res) => {
    if (req.method !== "GET" && req.method !== "HEAD") {
      sendText(res, 405, "Method Not Allowed");
      return;
    }

    const rawUrl = req.url || "/";
    const rawPathname = rawUrl.split("?")[0];

    let decodedPathname;
    try {
      decodedPathname = decodeURIComponent(rawPathname);
    } catch {
      sendText(res, 400, "Bad Request");
      return;
    }

    // Chan moi dang path traversal (raw hoac URL-encoded, slash hoac backslash, null byte)
    if (
      rawPathname.includes("..") ||
      decodedPathname.includes("..") ||
      rawPathname.includes("\\") ||
      decodedPathname.includes("\\") ||
      decodedPathname.includes("\0")
    ) {
      sendText(res, 403, "Forbidden");
      return;
    }

    if (allowlistedAssets.has(decodedPathname)) {
      serveFile(res, allowlistedAssets.get(decodedPathname));
      return;
    }

    const relativePath = decodedPathname === "/" ? "index.html" : decodedPathname.replace(/^\/+/, "");
    const targetPath = path.resolve(webDir, relativePath);

    if (targetPath !== webDir && !targetPath.startsWith(webDir + path.sep)) {
      sendText(res, 403, "Forbidden");
      return;
    }

    serveFile(res, targetPath);
  });
}

if (require.main === module) {
  const port = Number(process.env.WEB_PORT || process.env.PORT || 3000);
  const host = "127.0.0.1";
  const server = createStaticServer();
  server.listen(port, host, () => {
    console.log(`DT28 Web UI dang chay tai: http://${host}:${port}`);
    console.log("Che do offline: da anh xa /vendor/ethers.min.js tu node_modules cục bộ.");
  });
}

module.exports = { createStaticServer };
