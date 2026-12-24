import { createHash } from "node:crypto";
import { readFile, realpath } from "node:fs/promises";
import { extname, join, sep } from "node:path";

const TYPES = { ".html": "text/html; charset=utf-8", ".js": "text/javascript; charset=utf-8", ".css": "text/css; charset=utf-8", ".json": "application/json", ".svg": "image/svg+xml", ".png": "image/png", ".woff2": "font/woff2", ".txt": "text/plain; charset=utf-8" };

/** Pages load nothing from the internet and run only their own scripts, listed here by hash. */
export function policyFor(html) {
  const hashes = [...html.matchAll(/<script(?![^>]*\bsrc=)(?![^>]*application\/json)[^>]*>([\s\S]*?)<\/script>/gi)]
    .map((m) => `'sha256-${createHash("sha256").update(m[1]).digest("base64")}'`);
  return [
    "default-src 'none'", `script-src 'self' ${hashes.join(" ")}`.trim(), "style-src 'self' 'unsafe-inline'", "img-src 'self' data: blob:",
    "font-src 'self' data:", "connect-src 'self'", "worker-src 'self' blob:", "frame-src 'self'", "base-uri 'none'", "form-action 'none'", "frame-ancestors 'self'",
  ].join("; ");
}

/** Serve /_shell/* from the package's page folder and everything else from the app's web folder. */
export function createServer({ web, page, host }) {
  return async function serve(request) {
    const url = new URL(request.url);
    const missing = new Response("Not found", { status: 404 });
    if (url.host !== host || request.method !== "GET") return missing;
    let path = decodeURIComponent(url.pathname);
    const shell = path.startsWith("/_shell/");
    const root = await realpath(shell ? page : web);
    if (shell) path = path.slice(7);
    if (path.endsWith("/")) path += "index.html";
    let file, body;
    try {
      file = await realpath(join(root, path));
      if (!file.startsWith(root + sep)) return missing;
      body = await readFile(file);
    } catch {
      return missing;
    }
    const headers = { "content-type": TYPES[extname(file)] || "application/octet-stream", "x-content-type-options": "nosniff", "cache-control": "no-cache" };
    if (extname(file) === ".html") {
      const html = body.toString("utf8").replace(/<head>/i, '<head><link rel="stylesheet" href="/_shell/fonts.css"><script src="/_shell/bridge.js"></script>');
      headers["content-security-policy"] = policyFor(html);
      return new Response(html, { headers });
    }
    return new Response(body, { headers });
  };
}
