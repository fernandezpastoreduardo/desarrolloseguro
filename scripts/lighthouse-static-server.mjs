import { createServer } from "node:https";
import { readFile, stat } from "node:fs/promises";
import { extname, resolve, sep } from "node:path";

const MIME_TYPES = new Map([
  [".css", "text/css; charset=utf-8"],
  [".html", "text/html; charset=utf-8"],
  [".ico", "image/x-icon"],
  [".jpeg", "image/jpeg"],
  [".jpg", "image/jpeg"],
  [".js", "text/javascript; charset=utf-8"],
  [".json", "application/json; charset=utf-8"],
  [".png", "image/png"],
  [".svg", "image/svg+xml"],
  [".txt", "text/plain; charset=utf-8"],
  [".webmanifest", "application/manifest+json"],
  [".webp", "image/webp"],
  [".woff", "font/woff"],
  [".woff2", "font/woff2"],
]);

export function resolveLighthouseAssetPath(distDirectory, requestPath) {
  if (typeof requestPath !== "string") return null;

  let pathname;
  try {
    pathname = decodeURIComponent(new URL(requestPath, "https://127.0.0.1").pathname);
  } catch {
    return null;
  }

  if (!pathname.startsWith("/app/")) return null;
  const relativePath = pathname.slice("/app/".length);
  if (relativePath.split(/[\\/]/u).some((part) => part === "..")) return null;

  const root = resolve(distDirectory);
  const candidate = resolve(root, relativePath || "index.html");
  if (candidate !== root && !candidate.startsWith(`${root}${sep}`)) return null;
  return candidate;
}

export function lighthouseMimeType(path) {
  return MIME_TYPES.get(extname(path).toLowerCase()) ?? "application/octet-stream";
}

export function createLighthouseStaticServer({ distDirectory, key, cert }) {
  const root = resolve(distDirectory);

  return createServer({ key, cert }, async (request, response) => {
    if (request.method !== "GET" && request.method !== "HEAD") {
      response.writeHead(405, { Allow: "GET, HEAD" });
      response.end();
      return;
    }

    const candidate = resolveLighthouseAssetPath(root, request.url ?? "");
    if (!candidate) {
      response.writeHead(404);
      response.end();
      return;
    }

    let filePath = candidate;
    try {
      if ((await stat(filePath)).isDirectory()) filePath = resolve(filePath, "index.html");
      await stat(filePath);
    } catch {
      const relativePath = filePath.slice(root.length + 1);
      if (relativePath.startsWith("assets/")) {
        response.writeHead(404);
        response.end();
        return;
      }
      filePath = resolve(root, "index.html");
    }

    if (filePath !== root && !filePath.startsWith(`${root}${sep}`)) {
      response.writeHead(404);
      response.end();
      return;
    }

    const body = await readFile(filePath);
    response.writeHead(200, {
      "Cache-Control": filePath === resolve(root, "index.html") ? "no-store" : "public, max-age=31536000, immutable",
      "Content-Length": body.length,
      "Content-Type": lighthouseMimeType(filePath),
    });
    response.end(request.method === "HEAD" ? undefined : body);
  });
}
