/**
 * Lector de UNA página de política de cookies (CP2, R7 a R9 de la spec public-audit-v2-cookie-policy-evidence).
 *
 * Orquesta HTTP directo, seguimiento de redirecciones dentro de la lista permitida, navegador solo si la lectura
 * HTTP no produce tablas ni texto utilizable, y los límites de Q7 (10 s, 1 MiB, 3 peticiones). Devuelve el
 * contenido (HTML o texto) o un motivo cerrado. No interactúa con la página ni guarda cookies o sesión.
 */
import { checkPolicyUrl } from "./public-audit-v2-cookie-policy-url-guard.js";
import { isUsableBody } from "./public-audit-v2-cookie-policy-usability.js";
import {
  COOKIE_POLICY_PAGE_LIMITS,
  systemPolicyTimers,
} from "./public-audit-v2-cookie-policy-page-port.js";
import type {
  CookiePolicyBodyFormat,
  CookiePolicyNotReadReason,
  PolicyBrowserPort,
  PolicyHttpPort,
  PolicyHttpResponse,
  PolicyTimers,
} from "./public-audit-v2-cookie-policy-page-port.js";

export type CookiePolicyPageRead = {
  readonly format: CookiePolicyBodyFormat;
  /** Contenido leído. Nunca se almacena ni se publica desde este módulo (R9). */
  readonly body: string;
  readonly source: "http" | "browser";
  readonly requestsCount: number;
  readonly redirectCount: number;
};

export type CookiePolicyPageResult =
  | { readonly status: "read"; readonly page: CookiePolicyPageRead }
  | { readonly status: "not_read"; readonly reason: CookiePolicyNotReadReason };

export type CookiePolicyPageReaderDependencies = {
  /** Nombres de host permitidos en minúsculas: el sitio auditado y el CMP reconocido. */
  readonly allowedHostnames: ReadonlySet<string>;
  readonly http: PolicyHttpPort;
  /** Opcional: sin navegador, una lectura HTTP sin contenido utilizable termina como no interpretable. */
  readonly browser?: PolicyBrowserPort;
  readonly timers?: PolicyTimers;
};

const REDIRECT_STATUSES = new Set([301, 302, 303, 307, 308]);
const NOT_FOUND_STATUSES = new Set([404, 410]);

type Budget = { requests: number; redirects: number };

/** Lee una única página de política con los límites de Q7. */
export async function readCookiePolicyPage(
  startUrl: string,
  dependencies: CookiePolicyPageReaderDependencies,
): Promise<CookiePolicyPageResult> {
  const timers = dependencies.timers ?? systemPolicyTimers;
  const controller = new AbortController();
  let deadlineHandle: unknown;
  const deadline = new Promise<CookiePolicyPageResult>((resolve) => {
    deadlineHandle = timers.setTimeout(() => {
      controller.abort();
      resolve({ status: "not_read", reason: "read_limit_exceeded" });
    }, COOKIE_POLICY_PAGE_LIMITS.timeMs);
  });
  try {
    return await Promise.race([
      readWithinBudget(startUrl, dependencies, controller.signal),
      deadline,
    ]);
  } finally {
    timers.clearTimeout(deadlineHandle);
  }
}

async function readWithinBudget(
  startUrl: string,
  dependencies: CookiePolicyPageReaderDependencies,
  signal: AbortSignal,
): Promise<CookiePolicyPageResult> {
  const start = checkPolicyUrl(startUrl, dependencies.allowedHostnames);
  if (!start.ok) return notRead("inaccessible");

  const budget: Budget = { requests: 0, redirects: 0 };
  let current = start.url;
  for (;;) {
    if (signal.aborted || budget.requests >= COOKIE_POLICY_PAGE_LIMITS.maxRequests) {
      return notRead("read_limit_exceeded");
    }
    budget.requests += 1;
    const response = await dependencies.http.get(current, {
      signal,
      maxBytes: COOKIE_POLICY_PAGE_LIMITS.maxBytes,
    });
    if (response.kind === "failed") return notRead("inaccessible");

    if (REDIRECT_STATUSES.has(response.status)) {
      budget.redirects += 1;
      if (response.location === undefined) return notRead("inaccessible");
      const next = checkPolicyUrl(response.location, dependencies.allowedHostnames, current.href);
      if (!next.ok) return notRead("inaccessible");
      current = next.url;
      continue;
    }
    return interpretHttpResponse(response, current, budget, dependencies, signal);
  }
}

async function interpretHttpResponse(
  response: Extract<PolicyHttpResponse, { kind: "response" }>,
  current: URL,
  budget: Budget,
  dependencies: CookiePolicyPageReaderDependencies,
  signal: AbortSignal,
): Promise<CookiePolicyPageResult> {
  if (NOT_FOUND_STATUSES.has(response.status)) return notRead("not_found");
  if (response.status < 200 || response.status > 299) return notRead("inaccessible");
  if (response.exceededLimit) return notRead("too_large");

  const format = formatOfContentType(response.contentType);
  if (format === null) return notRead("not_interpretable");
  if (exceedsLimit(response.body)) return notRead("too_large");

  if (isUsableBody(response.body, format)) {
    return {
      status: "read",
      page: {
        format,
        body: response.body,
        source: "http",
        requestsCount: budget.requests,
        redirectCount: budget.redirects,
      },
    };
  }
  return readWithBrowser(current, budget, dependencies, signal);
}

async function readWithBrowser(
  current: URL,
  budget: Budget,
  dependencies: CookiePolicyPageReaderDependencies,
  signal: AbortSignal,
): Promise<CookiePolicyPageResult> {
  if (dependencies.browser === undefined) return notRead("not_interpretable");
  if (signal.aborted || budget.requests >= COOKIE_POLICY_PAGE_LIMITS.maxRequests) {
    return notRead("read_limit_exceeded");
  }
  budget.requests += 1;

  const rendered = await dependencies.browser.render(current, {
    signal,
    maxBytes: COOKIE_POLICY_PAGE_LIMITS.maxBytes,
  });
  if (rendered.kind === "failed") return notRead("inaccessible");
  if (rendered.exceededLimit || exceedsLimit(rendered.html)) return notRead("too_large");
  if (!isUsableBody(rendered.html, "html")) return notRead("not_interpretable");
  return {
    status: "read",
    page: {
      format: "html",
      body: rendered.html,
      source: "browser",
      requestsCount: budget.requests,
      redirectCount: budget.redirects,
    },
  };
}

function formatOfContentType(contentType: string): CookiePolicyBodyFormat | null {
  const mime = contentType.split(";")[0].trim().toLowerCase();
  if (mime === "text/html" || mime === "application/xhtml+xml") return "html";
  if (mime === "text/plain") return "text";
  return null;
}

function exceedsLimit(body: string): boolean {
  return Buffer.byteLength(body, "utf8") > COOKIE_POLICY_PAGE_LIMITS.maxBytes;
}

function notRead(reason: CookiePolicyNotReadReason): CookiePolicyPageResult {
  return { status: "not_read", reason };
}
