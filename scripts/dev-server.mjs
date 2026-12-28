#!/usr/bin/env node
/**
 * Local static server with Netlify-like pretty URLs and form POST capture.
 * Submissions are appended to /tmp/bcg-form-submissions.jsonl for verification.
 * SSN values are redacted in the log.
 */
import http from "node:http";
import fs from "node:fs";
import path from "node:path";
import { URL } from "node:url";

const root = path.resolve(path.dirname(new URL(import.meta.url).pathname), "..");
const port = Number(process.env.PORT || 4173);
const logFile = "/tmp/bcg-form-submissions.jsonl";

const mime = {
  ".html": "text/html; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".txt": "text/plain; charset=utf-8",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".ico": "image/x-icon",
};

function resolveFile(urlPath) {
  const decoded = decodeURIComponent(urlPath.split("?")[0]);
  const clean = decoded.replace(/\/+$/, "") || "/";
  const candidates = [];
  if (clean === "/") candidates.push("index.html");
  else {
    candidates.push(clean.slice(1));
    candidates.push(clean.slice(1) + ".html");
    candidates.push(path.join(clean.slice(1), "index.html"));
  }
  for (const relative of candidates) {
    const full = path.join(root, relative);
    if (full.startsWith(root) && fs.existsSync(full) && fs.statSync(full).isFile()) {
      return full;
    }
  }
  return null;
}

function redact(fields) {
  const copy = { ...fields };
  if (copy.ssn) copy.ssn = "***-**-" + String(copy.ssn).replace(/\D/g, "").slice(-4);
  return copy;
}

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, `http://127.0.0.1:${port}`);

  if (req.method === "POST") {
    const chunks = [];
    for await (const chunk of req) chunks.push(chunk);
    const raw = Buffer.concat(chunks).toString("utf8");
    const params = Object.fromEntries(new URLSearchParams(raw));
    fs.appendFileSync(
      logFile,
      JSON.stringify({ at: new Date().toISOString(), path: url.pathname, fields: redact(params) }) + "\n"
    );
    res.writeHead(200, { "Content-Type": "text/plain; charset=utf-8" });
    res.end("OK");
    return;
  }

  const filePath = resolveFile(url.pathname);
  if (!filePath) {
    res.writeHead(404, { "Content-Type": "text/plain; charset=utf-8" });
    res.end("Not found");
    return;
  }

  const ext = path.extname(filePath);
  res.writeHead(200, { "Content-Type": mime[ext] || "application/octet-stream" });
  fs.createReadStream(filePath).pipe(res);
});

server.listen(port, "127.0.0.1", () => {
  console.log(`Dev server running at http://127.0.0.1:${port}`);
});
