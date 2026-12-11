import { createServer } from "node:https";
import { readFile, stat } from "node:fs/promises";
import { gzip } from "node:zlib";
import { promisify } from "node:util";
import { extname, resolve, sep } from "node:path";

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

export const LIGHTHOUSE_REPORT_ID = "123e4567-e89b-42d3-a456-426614174200";
export const LIGHTHOUSE_REPORT_HOST = "example.org";
const PUBLIC_AUDIT_API_ROOT = "/api/desarrollo-seguro/v1/public-audit";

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

export function resolveLighthouseFixtureResponse(requestPath, reportFixture) {
  if (!reportFixture || reportFixture.policyVersion !== "public-audit-published-report-v2" ||
      reportFixture.reportId !== LIGHTHOUSE_REPORT_ID || reportFixture.hostname !== LIGHTHOUSE_REPORT_HOST) return null;

  let url;
  try {
    url = new URL(requestPath, "https://127.0.0.1");
  } catch {
    return null;
  }
  if (url.origin !== "https://127.0.0.1" || url.search || url.hash) return null;

  const reportPath = `${PUBLIC_AUDIT_API_ROOT}/reports/${LIGHTHOUSE_REPORT_ID}`;
  if (url.pathname === reportPath) {
    return {
      statusCode: 200,
      contentType: "application/json; charset=utf-8",
      body: Buffer.from(JSON.stringify(reportFixture)),
    };
  }

  if (url.pathname === `${PUBLIC_AUDIT_API_ROOT}/domains/${LIGHTHOUSE_REPORT_HOST}/history`) {
    return {
      statusCode: 200,
      contentType: "application/json; charset=utf-8",
      body: Buffer.from("[]"),
    };
  }
  return null;
}

export function createLighthouseStaticServer({ distDirectory, key, cert, publicAuditReportFixture }) {
  const root = resolve(distDirectory);

  return createServer({ key, cert }, async (request, response) => {
    if (request.method !== "GET" && request.method !== "HEAD") {
      response.writeHead(405, { Allow: "GET, HEAD" });
      response.end();
      return;
    }

    const fixtureResponse = resolveLighthouseFixtureResponse(request.url ?? "", publicAuditReportFixture);
    if (fixtureResponse) {
      const encoded = await encodeLighthouseResponse(
        fixtureResponse.contentType,
        request.headers["accept-encoding"],
        fixtureResponse.body,
      );
      const headers = {
        "Cache-Control": "no-store",
        "Content-Length": encoded.contentLength,
        "Content-Type": fixtureResponse.contentType,
        Vary: encoded.vary,
      };
      if (encoded.contentEncoding) headers["Content-Encoding"] = encoded.contentEncoding;
      response.writeHead(fixtureResponse.statusCode, headers);
      response.end(request.method === "HEAD" ? undefined : encoded.body);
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

    const originalBody = await readFile(filePath);
    const contentType = lighthouseMimeType(filePath);
    const encoded = await encodeLighthouseResponse(contentType, request.headers["accept-encoding"], originalBody);
    const headers = {
      "Cache-Control": filePath === resolve(root, "index.html") ? "no-store" : "public, max-age=31536000, immutable",
      "Content-Length": encoded.contentLength,
      "Content-Type": contentType,
      Vary: encoded.vary,
    };
    if (encoded.contentEncoding) headers["Content-Encoding"] = encoded.contentEncoding;
    response.writeHead(200, headers);
    response.end(request.method === "HEAD" ? undefined : encoded.body);
  });
}
