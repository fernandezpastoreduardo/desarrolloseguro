import { createServer } from "node:https";
import { readFileSync } from "node:fs";
import { readFile, stat } from "node:fs/promises";
import { gzip } from "node:zlib";
import { promisify } from "node:util";
import { extname, resolve, sep } from "node:path";
import { publicCacheControl } from "./public-cache-policy.mjs";

const gzipAsync = promisify(gzip);
const COMPRESSIBLE_TYPES = new Set([
  "text/css; charset=utf-8",
  "text/html; charset=utf-8",
  "text/javascript; charset=utf-8",
  "application/json; charset=utf-8",
  "application/manifest+json",
  "image/svg+xml",
  "text/plain; charset=utf-8",
]);

function acceptsGzip(header = "") {
  return header.split(",").some((entry) => {
    const [encoding, ...parameters] = entry.trim().toLowerCase().split(";");
    if (encoding !== "gzip") return false;
    const normalizedParameters = parameters.map((parameter) => parameter.trim());
    const qualityParameters = normalizedParameters.filter((parameter) => parameter === "q" || parameter.startsWith("q="));
    if (qualityParameters.length > 1 || qualityParameters[0] === "q") return false;
    const qualityParameter = qualityParameters[0];
    if (qualityParameter === undefined) return true;
    const quality = qualityParameter.slice(2);
    if (!/^(?:0(?:\.\d{0,3})?|1(?:\.0{0,3})?)$/u.test(quality)) return false;
    return Number(quality) > 0;
  });
}

export async function encodeLighthouseResponse(contentType, acceptEncoding, originalBody) {
  const isCompressed = COMPRESSIBLE_TYPES.has(contentType) && acceptsGzip(acceptEncoding);
  const body = isCompressed ? await gzipAsync(originalBody) : originalBody;
  return {
    body,
    contentEncoding: isCompressed ? "gzip" : undefined,
    contentLength: body.length,
    vary: "Accept-Encoding",
  };
}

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

// /app/ es una aplicación de una sola entrada: las rutas inexistentes caen en su index.html.
// /desarrollo-seguro/ son páginas estáticas: una ruta inexistente responde 404.
const LIGHTHOUSE_ROUTES = [
  { prefix: "/app/", directory: "", spaFallback: true },
  { prefix: "/desarrollo-seguro/", directory: "desarrollo-seguro", spaFallback: false },
];

export function resolveLighthouseRoute(distDirectory, requestPath) {
  if (typeof requestPath !== "string") return null;

  let pathname;
  try {
    pathname = decodeURIComponent(new URL(requestPath, "https://127.0.0.1").pathname);
  } catch {
    return null;
  }

  const route = LIGHTHOUSE_ROUTES.find(({ prefix }) => pathname.startsWith(prefix));
  if (!route) return null;
  const relativePath = pathname.slice(route.prefix.length);
  if (relativePath.split(/[\\/]/u).some((part) => part === "..")) return null;

  const root = resolve(distDirectory);
  const base = resolve(root, route.directory);
  const candidate = resolve(base, relativePath || "index.html");
  if (candidate !== base && !candidate.startsWith(`${base}${sep}`)) return null;
  return { filePath: candidate, base, root, spaFallback: route.spaFallback };
}

export function resolveLighthouseAssetPath(distDirectory, requestPath) {
  return resolveLighthouseRoute(distDirectory, requestPath)?.filePath ?? null;
}

export function lighthouseMimeType(path) {
  return MIME_TYPES.get(extname(path).toLowerCase()) ?? "application/octet-stream";
}

function serveApiFixture(apiFixtures, request, response) {
  let pathname;
  try {
    pathname = new URL(request.url ?? "", "https://127.0.0.1").pathname;
  } catch {
    return false;
  }
  const fixture = apiFixtures.find(({ path }) => path === pathname);
  if (!fixture) return false;
  response.writeHead(200, {
    "Cache-Control": "no-store",
    "Content-Length": fixture.body.length,
    "Content-Type": "application/json; charset=utf-8",
  });
  response.end(request.method === "HEAD" ? undefined : fixture.body);
  return true;
}

// Política de seguridad de contenido que genera la compilación (`nginx-security-headers.conf`). El
// laboratorio la envía igual que nginx en producción: sin ella no detecta un bloqueo de la CSP (por
// ejemplo, de un paquete diferido), que solo se vería en producción. Sin el archivo no añade cabecera.
export function readGeneratedContentSecurityPolicy(distDirectory) {
  let source;
  try {
    source = readFileSync(resolve(distDirectory, "nginx-security-headers.conf"), "utf8");
  } catch (error) {
    if (error?.code === "ENOENT") return undefined;
    throw error;
  }
  const policy = source.match(/^add_header Content-Security-Policy "([^"]+)" always;$/mu)?.[1];
  if (!policy) throw new Error("lighthouse_csp_header_unreadable");
  return policy;
}

// `apiFixtures`: respuestas JSON exactas para rutas `/api/` concretas; cualquier otra ruta sigue en 404.
export function createLighthouseStaticServer({ distDirectory, key, cert, apiFixtures = [] }) {
  const root = resolve(distDirectory);
  const contentSecurityPolicy = readGeneratedContentSecurityPolicy(root);

  return createServer({ key, cert }, async (request, response) => {
    if (request.method !== "GET" && request.method !== "HEAD") {
      response.writeHead(405, { Allow: "GET, HEAD" });
      response.end();
      return;
    }

    if (serveApiFixture(apiFixtures, request, response)) return;

    const route = resolveLighthouseRoute(root, request.url ?? "");
    if (!route) {
      response.writeHead(404);
      response.end();
      return;
    }

    let filePath = route.filePath;
    try {
      if ((await stat(filePath)).isDirectory()) filePath = resolve(filePath, "index.html");
      await stat(filePath);
    } catch {
      const relativePath = filePath.slice(route.base.length + 1);
      if (!route.spaFallback || relativePath.startsWith("assets/")) {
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

    const originalBody = await readFile(filePath);
    const contentType = lighthouseMimeType(filePath);
    const encoded = await encodeLighthouseResponse(contentType, request.headers["accept-encoding"], originalBody);
    const headers = {
      "Cache-Control": publicCacheControl(new URL(request.url ?? "", "https://127.0.0.1").pathname),
      "Content-Length": encoded.contentLength,
      "Content-Type": contentType,
      Vary: encoded.vary,
    };
    if (encoded.contentEncoding) headers["Content-Encoding"] = encoded.contentEncoding;
    if (contentSecurityPolicy) headers["Content-Security-Policy"] = contentSecurityPolicy;
    response.writeHead(200, headers);
    response.end(request.method === "HEAD" ? undefined : encoded.body);
  });
}
