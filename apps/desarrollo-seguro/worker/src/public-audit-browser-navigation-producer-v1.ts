import { normalizeHostname } from "@desarrolloseguro/core";
import type {
  PublicAuditCdpCaptureSnapshotV1,
  PublicAuditCdpSessionV1,
} from "./public-audit-cdp-network-interceptor-v1.js";
import { PublicAuditCdpNetworkInterceptorV1 } from "./public-audit-cdp-network-interceptor-v1.js";
import type {
  PublicAuditNetworkTimelineSnapshotV1,
} from "./public-audit-network-timeline-v1.js";
import type { PublicAuditRequestGateV1 } from "./public-audit-request-gate-v1.js";
import type { PublicAuditResponseCaptureMetadataV1 } from "./public-audit-response-body-capture-v1.js";

const NAVIGATION_TIMEOUT_MS = 15_000;
const POST_DOMCONTENTLOADED_WINDOW_MS = 1_000;
const SAFE_BROWSER_FAILURES = new Map([
  ["ERR_CERT", "capture_tls_failed"],
  ["ERR_SSL", "capture_tls_failed"],
  ["ERR_TUNNEL_CONNECTION_FAILED", "capture_proxy_tunnel_failed"],
  ["ERR_PROXY_CONNECTION_FAILED", "capture_proxy_tunnel_failed"],
  ["ERR_NAME_NOT_RESOLVED", "capture_dns_failed"],
  ["ERR_NAME_RESOLUTION_FAILED", "capture_dns_failed"],
  ["ERR_CONNECTION_REFUSED", "capture_network_failed"],
  ["ERR_CONNECTION_TIMED_OUT", "capture_network_failed"],
  ["ERR_CONNECTION_RESET", "capture_network_failed"],
  ["ERR_CONNECTION_CLOSED", "capture_network_failed"],
  ["ERR_ADDRESS_UNREACHABLE", "capture_network_failed"],
  ["ERR_INTERNET_DISCONNECTED", "capture_network_failed"],
]);

export type PublicAuditNavigationPageV1 = {
  goto(url: string, options: { waitUntil: "domcontentloaded"; timeout: number }): Promise<unknown>;
  reload?(options: { waitUntil: "domcontentloaded"; timeout: number }): Promise<unknown>;
  url(): string;
  waitForTimeout(milliseconds: number): Promise<void>;
};

export type PublicAuditBrowserNavigationResultV1 = {
  status: PublicAuditCdpCaptureSnapshotV1["status"];
  causeCode: string | null;
  hostname: string;
  finalHostname: string;
  timeline: PublicAuditNetworkTimelineSnapshotV1;
};

export type PublicAuditBrowserNavigationOptionsV1 = {
  hostname: string;
  targetUrl: string;
  page: PublicAuditNavigationPageV1;
  session: PublicAuditCdpSessionV1 & { detach(): Promise<void> };
  gate: Pick<PublicAuditRequestGateV1, "inspect">;
  isRelevantResponse?: (metadata: PublicAuditResponseCaptureMetadataV1) => boolean;
  inspectResponseChunk?: (metadata: PublicAuditResponseCaptureMetadataV1, bytes: Uint8Array) => Promise<void>;
};

export type PublicAuditBrowserNavigationSessionV1 = {
  navigate(): Promise<PublicAuditBrowserNavigationResultV1>;
  reload(): Promise<PublicAuditBrowserNavigationResultV1>;
  setPhase(phase: "rejected" | "accepted" | "withdrawn"): number;
  snapshot(): Promise<PublicAuditBrowserNavigationResultV1>;
  close(): Promise<PublicAuditBrowserNavigationResultV1>;
};

/** Observes one initial public navigation on a caller-owned isolated page. */
export async function capturePublicAuditBrowserNavigationV1(
  options: PublicAuditBrowserNavigationOptionsV1,
): Promise<PublicAuditBrowserNavigationResultV1> {
  const session = await openPublicAuditBrowserNavigationSessionV1(options);
  await session.navigate();
  return session.close();
}

/** Opens a persistent network observer so later consent phases share one timeline and CDP session. */
export async function openPublicAuditBrowserNavigationSessionV1(
  options: PublicAuditBrowserNavigationOptionsV1,
): Promise<PublicAuditBrowserNavigationSessionV1> {
  const hostname = normalizeInputHostname(options.hostname);
  const targetUrl = options.targetUrl;
  if (!isCanonicalTargetUrl(targetUrl, hostname)) throw new Error("public_audit_navigation_target_invalid");
  const interceptor = new PublicAuditCdpNetworkInterceptorV1({
    session: options.session,
    gate: options.gate,
    ...(options.isRelevantResponse ? { isRelevantResponse: options.isRelevantResponse } : {}),
    ...(options.inspectResponseChunk ? { inspectResponseChunk: options.inspectResponseChunk } : {}),
  });
  let finalHostname = hostname;
  let failure: { status: "incomplete" | "failed"; causeCode: string } | null = null;
  let navigationAttempted = false;
  let closed = false;
  let cleanupFailed = false;

  try {
    await interceptor.start();
  } catch {
    failure = { status: "failed", causeCode: "capture_protocol_failed" };
  }

  const readResult = async (): Promise<PublicAuditBrowserNavigationResultV1> => {
    let snapshot: PublicAuditCdpCaptureSnapshotV1;
    try {
      snapshot = await interceptor.snapshot();
    } catch {
      snapshot = { status: "failed", causeCode: "capture_protocol_failed", timeline: emptyTimeline() };
    }
    if (cleanupFailed || snapshot.causeCode === "capture_cleanup_failed") {
      return result("failed", "capture_cleanup_failed", hostname, finalHostname, snapshot.timeline);
    }
    if (failure) return result(failure.status, failure.causeCode, hostname, finalHostname, snapshot.timeline);
    if (!navigationAttempted) return result("incomplete", "capture_observation_incomplete", hostname, finalHostname, snapshot.timeline);
    if (snapshot.status === "failed") return result("failed", "capture_protocol_failed", hostname, finalHostname, snapshot.timeline);
    if (snapshot.status === "incomplete" || !snapshot.timeline.complete) {
      return result("incomplete", "capture_observation_incomplete", hostname, finalHostname, snapshot.timeline);
    }
    return result("complete", null, hostname, finalHostname, snapshot.timeline);
  };

  return {
    async navigate() {
      if (closed || navigationAttempted) {
        return result("failed", "capture_protocol_failed", hostname, finalHostname, emptyTimeline());
      }
      navigationAttempted = true;
      if (!failure) {
        try {
          const response = await options.page.goto(targetUrl, {
            waitUntil: "domcontentloaded",
            timeout: NAVIGATION_TIMEOUT_MS,
          });
          if (response === null || response === undefined) throw new Error("public_audit_navigation_response_missing");
          finalHostname = readFinalHostname(options.page.url());
          await options.page.waitForTimeout(POST_DOMCONTENTLOADED_WINDOW_MS);
        } catch (error) {
          failure = isTimeout(error)
            ? { status: "incomplete", causeCode: "capture_timeout" }
            : { status: "failed", causeCode: classifyBrowserNavigationFailure(error) };
        }
      }
      return readResult();
    },
    async reload() {
      if (closed || !navigationAttempted || failure || !options.page.reload) {
        return result("failed", "capture_protocol_failed", hostname, finalHostname, emptyTimeline());
      }
      try {
        const response = await options.page.reload({ waitUntil: "domcontentloaded", timeout: NAVIGATION_TIMEOUT_MS });
        if (response === null || response === undefined) throw new Error("public_audit_navigation_response_missing");
        finalHostname = readFinalHostname(options.page.url());
        await options.page.waitForTimeout(POST_DOMCONTENTLOADED_WINDOW_MS);
      } catch (error) {
        failure = isTimeout(error)
          ? { status: "incomplete", causeCode: "capture_timeout" }
          : { status: "failed", causeCode: classifyBrowserNavigationFailure(error) };
      }
      return readResult();
    },
    setPhase(phase) {
      if (closed || !navigationAttempted || failure) {
        throw new Error("public_audit_navigation_session_state_invalid");
      }
      return interceptor.setPhase(phase);
    },
    snapshot: readResult,
    async close() {
      if (!closed) {
        closed = true;
        try { await interceptor.close(); } catch { cleanupFailed = true; }
        try { await options.session.detach(); } catch { cleanupFailed = true; }
      }
      return readResult();
    },
  };
}

function normalizeInputHostname(value: unknown): string {
  try {
    if (typeof value !== "string" || normalizeHostname(value) !== value) {
      throw new Error("public_audit_navigation_target_invalid");
    }
    return value;
  } catch {
    throw new Error("public_audit_navigation_target_invalid");
  }
}

function isCanonicalTargetUrl(value: string, hostname: string): boolean {
  if (Buffer.byteLength(value, "utf8") > 2_048) return false;
  try {
    const url = new URL(value);
    return (url.protocol === "http:" || url.protocol === "https:") &&
      url.username === "" && url.password === "" && url.search === "" && url.hash === "" &&
      url.hostname === hostname && url.href === value;
  } catch {
    return false;
  }
}

function readFinalHostname(value: string): string {
  try {
    const url = new URL(value);
    if ((url.protocol !== "http:" && url.protocol !== "https:") || url.username !== "" || url.password !== "") {
      throw new Error("public_audit_final_target_invalid");
    }
    return normalizeHostname(url.hostname);
  } catch {
    throw new Error("public_audit_final_target_invalid");
  }
}

function isTimeout(value: unknown): boolean {
  return value instanceof Error && value.name === "TimeoutError";
}

function classifyBrowserNavigationFailure(value: unknown): string {
  if (!(value instanceof Error)) return "capture_navigation_failed";
  const browserCode = /net::(ERR_[A-Z0-9_]+)/u.exec(value.message)?.[1];
  if (!browserCode) return "capture_navigation_failed";
  if (browserCode.startsWith("ERR_CERT_")) return "capture_tls_failed";
  if (browserCode.startsWith("ERR_SSL_")) return "capture_tls_failed";
  return SAFE_BROWSER_FAILURES.get(browserCode) ?? "capture_navigation_failed";
}

function result(
  status: PublicAuditBrowserNavigationResultV1["status"],
  causeCode: string | null,
  hostname: string,
  finalHostname: string,
  timeline: PublicAuditNetworkTimelineSnapshotV1,
): PublicAuditBrowserNavigationResultV1 {
  return { status, causeCode, hostname, finalHostname, timeline };
}

function emptyTimeline(): PublicAuditNetworkTimelineSnapshotV1 {
  return { events: [], complete: false, causeCode: "network_metadata_unavailable" };
}
