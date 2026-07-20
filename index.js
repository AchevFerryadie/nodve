#!/usr/bin/env node

import http from "node:http";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import inj from "./injected.js";
import parseArgs from "yargs-parser";

/* ========================
   Setup
======================== */

const argv = parseArgs(process.argv.slice(2), {
  boolean: [
    "eruda",
    "mycss",
    "cf",
  ],
});

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const assetsDir = path.join(__dirname, "assets");
const serveDir = (argv._[0] && argv._[0] !== ".") ?
  argv._[0] : process.cwd();
const PORT = argv._[1] || process.env.PORT || 8000;

function inject(content) {
  if (argv.eruda) {
    content = content.replace("</head>", inj.eruda + "</head>");
  }
  if (argv.mycss) {
    content = content.replace("</head>", inj.mycss + "</head>");
  }
  if (argv.cf) {
    content = content.replace("<head>", "<head>" + inj.cf);
  }
  return content;
}

/* ========================
   MIME types
======================== */

const MIME = {
  ".html": "text/html; charset=utf-8",
  ".htm": "text/html; charset=utf-8",
  ".xhtml": "text/html; charset=utf-8",
  ".css":  "text/css; charset=utf-8",
  ".js":   "text/javascript; charset=utf-8",
  ".json": "application/json",
  ".png":  "image/png",
  ".jpg":  "image/jpeg",
  ".jpeg": "image/jpeg",
  ".webp": "image/webp",
  ".gif":  "image/gif",
  ".svg":  "image/svg+xml",
  ".ico":  "image/x-icon",
  ".txt":  "text/plain; charset=utf-8",
};

/* ========================
   Directory Index Renderer
======================== */

function renderDirectoryIndex(dirPath, urlPath = "/") {
  const entries = fs.readdirSync(dirPath, { withFileTypes: true });

  const list = entries
    .sort((a, b) => {
      if (a.isDirectory() && !b.isDirectory()) return -1;
      if (!a.isDirectory() && b.isDirectory()) return 1;
      return a.name.localeCompare(b.name);
    })
    .map((entry) => {
      const slash = entry.isDirectory() ? "/" : "";
      const href = path.posix.join(urlPath, entry.name) + slash;
      return `<li><a href="${href}">${entry.name}${slash}</a></li>`;
    })
    .join("\n");

  return `<!DOCTYPE html>
<html>
<head>
<meta charset="utf-8">
<title>Index of ${urlPath}</title>
<link rel="stylesheet" href="/__htmlserve__/css/dirlist.css">
</head>
<body>
<h1>Index of ${urlPath}</h1>
<ul>
${list}
</ul>
</body>
</html>`;
}

/* ========================
   Server
======================== */

const server = http.createServer((req, res) => {
  let reqPath = decodeURIComponent(req.url.split("?")[0]);

  /* ===== Serve internal assets ===== */
  if (reqPath.startsWith("/__htmlserve__/")) {
    const assetPath = path.join(assetsDir, reqPath.replace("/__htmlserve__/", ""));

    if (!assetPath.startsWith(assetsDir)) {
      res.writeHead(403);
      return res.end("Forbidden");
    }

    if (!fs.existsSync(assetPath)) {
      res.writeHead(404);
      return res.end("Not found");
    }

    const stream = fs.createReadStream(assetPath);
    res.writeHead(200);
    return stream.pipe(res);
  }

  /* ===== Root route ===== */
  if (reqPath === "/") {
    const indexHtml = path.join(serveDir, "index.html");
    const indexHtm = path.join(serveDir, "index.htm");

    if (fs.existsSync(indexHtml)) {
      const html = inject(fs.readFileSync(indexHtml, "utf8"));
      res.writeHead(200, { "Content-Type": "text/html; charset=utf-8" });
      return res.end(html);
    }
    if (fs.existsSync(indexHtm)) {
      const html = inject(fs.readFileSync(indexHtm, "utf8"));
      res.writeHead(200, { "Content-Type": "text/html; charset=utf-8" });
      return res.end(html);
    }
    const html = renderDirectoryIndex(serveDir, "/");
    res.writeHead(200, { "Content-Type": "text/html; charset=utf-8" });
    return res.end(html);
  }

  const filePath = path.join(serveDir, reqPath);

  /* ===== Security: prevent traversal ===== */
  if (!filePath.startsWith(serveDir)) {
    res.writeHead(403);
    return res.end("Forbidden");
  }

  if (reqPath.endsWith("/*")) {
    const html = renderDirectoryIndex(
      filePath.replace(/\*$/, ""),
      reqPath.replace(/\*$/, ""),
    );

    res.writeHead(200, { "Content-Type": "text/html; charset=utf-8" });
    return res.end(html);
  }

  if (!fs.existsSync(filePath)) {
    res.writeHead(404);
    return res.end("Not found");
  }

  /* ===== Directory handling ===== */
  if (fs.statSync(filePath).isDirectory()) {
    const indexHtml = path.join(filePath, "index.html");
    const indexHtm = path.join(filePath, "index.htm");

    if (fs.existsSync(indexHtml)) {
      const html = inject(fs.readFileSync(indexHtml, "utf8"));
      res.writeHead(200, { "Content-Type": "text/html; charset=utf-8" });
      return res.end(html);
    }
    if (fs.existsSync(indexHtm)) {
      const html = inject(fs.readFileSync(indexHtm, "utf8"));
      res.writeHead(200, { "Content-Type": "text/html; charset=utf-8" });
      return res.end(html);
    }

    const html = renderDirectoryIndex(
      filePath,
      reqPath.endsWith("/") ? reqPath : reqPath + "/",
    );
    res.writeHead(200, { "Content-Type": "text/html; charset=utf-8" });
    return res.end(html);
  }

  /* ===== Nonindex files ===== */
  const ext = path.extname(filePath);
  const contentType = MIME[ext] ?? "application/octet-stream";

  if (ext === ".html" || ext === ".htm" || ext === ".xhtml") {
    const html = inject(fs.readFileSync(filePath, "utf8"));
    res.writeHead(200, { "Content-Type": contentType });
    return res.end(html);
  }

  const stream = fs.createReadStream(filePath);
  res.writeHead(200, { "Content-Type": contentType });
  stream.pipe(res);
});

server.listen(PORT, () => {
  console.log(`Serving at http://localhost:${PORT}`);
});
