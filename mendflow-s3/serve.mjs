#!/usr/bin/env node
/**
 * Local dev: production SPA from repo root (index.html + js/*), not Vite stub in public/.
 * API proxied via mendflow-osiris-mock/scripts/mf-api-proxy.mjs
 */
import http from "node:http";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const SPA_ROOT = path.resolve(__dirname, "..");
const SHELL_ASSETS = path.join(__dirname, "public");
const PORT = Number(process.env.PORT || 4521);
const HOST = process.env.HOST || "0.0.0.0";

const proxyMod = path.resolve(__dirname, "../mendflow-osiris-mock/scripts/mf-api-proxy.mjs");
const { attachMfApiMiddleware, proxyMfApi } = await import(pathToFileURL(proxyMod).href);

const MIME = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".png": "image/png",
  ".svg": "image/svg+xml",
  ".woff2": "font/woff2",
  ".woff": "font/woff",
  ".json": "application/json; charset=utf-8",
};

function resolveFile(urlPath) {
  const decoded = decodeURIComponent(urlPath.split("?")[0]);
  if (decoded === "/" || decoded === "") {
    return path.join(SPA_ROOT, "index.html");
  }
  const rel = decoded.replace(/^\//, "");
  const spaFile = path.join(SPA_ROOT, rel);
  if (spaFile.startsWith(SPA_ROOT) && fs.existsSync(spaFile) && fs.statSync(spaFile).isFile()) {
    return spaFile;
  }
  const shellFile = path.join(SHELL_ASSETS, rel);
  if (shellFile.startsWith(SHELL_ASSETS) && fs.existsSync(shellFile) && fs.statSync(shellFile).isFile()) {
    return shellFile;
  }
  return path.join(SPA_ROOT, "index.html");
}

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url || "/", `http://${req.headers.host}`);
  if (url.pathname.startsWith("/api/")) {
    try {
      const apiPath = url.pathname.replace(/^\/api/, "") + url.search;
      let body = null;
      if (req.method !== "GET" && req.method !== "HEAD") {
        body = await new Promise((resolve) => {
          const chunks = [];
          req.on("data", (c) => chunks.push(c));
          req.on("end", () => resolve(Buffer.concat(chunks).toString("utf8") || null));
        });
      }
      const out = await proxyMfApi(apiPath, { method: req.method, body });
      res.statusCode = out.status;
      res.setHeader("Content-Type", out.ct.includes("json") ? "application/json; charset=utf-8" : out.ct || "text/plain");
      res.end(out.text);
    } catch (e) {
      res.statusCode = 500;
      res.setHeader("Content-Type", "application/json; charset=utf-8");
      res.end(JSON.stringify({ error: String(e?.message || e) }));
    }
    return;
  }

  const filePath = resolveFile(url.pathname);
  const allowedRoots = [SPA_ROOT, SHELL_ASSETS];
  if (!allowedRoots.some((root) => filePath.startsWith(root))) {
    res.statusCode = 403;
    res.end("Forbidden");
    return;
  }

  fs.readFile(filePath, (err, buf) => {
    if (err) {
      res.statusCode = 404;
      res.end("Not found");
      return;
    }
    res.setHeader("Content-Type", MIME[path.extname(filePath)] || "application/octet-stream");
    res.end(buf);
  });
});

attachMfApiMiddleware?.({ use() {} });

server.listen(PORT, HOST, () => {
  console.log(`Mendflow prod SPA (local) → http://127.0.0.1:${PORT}/#/feed`);
  console.log(`  static root: ${SPA_ROOT}`);
});
