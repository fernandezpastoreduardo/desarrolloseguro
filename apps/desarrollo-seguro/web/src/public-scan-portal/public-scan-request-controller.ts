import type { AnalysisRequestResult, DomainStatus } from "./public-scan-contract.js";

export type PublicScanRequestContext = {
  status: DomainStatus | null;
  targetUrl: string;
  authorizationConfirmed: boolean;
  portalState: "idle" | "loading" | "ready" | "error";
};

export type PublicScanRequestOutcome =
  | { kind: "ignored" }
  | { kind: "stale" }
  | { kind: "failed" }
  | { kind: "accepted"; response: AnalysisRequestResult };

export type PublicScanRequestCallbacks = {
  isTargetCurrent: (hostname: string, targetUrl: string) => boolean;
  onStarted: (status: DomainStatus, targetUrl: string) => void;
};

type TargetKey = { hostname: string; targetUrl: string };

export function createPublicScanRequestController(
  submit: (hostname: string, targetUrl: string) => Promise<AnalysisRequestResult>,
) {
  let activeRequest: TargetKey | null = null;

  function matchesTarget(left: TargetKey | null, right: TargetKey): boolean {
    return left?.hostname === right.hostname && left.targetUrl === right.targetUrl;
  }

  async function request(
    context: PublicScanRequestContext,
    callbacks: PublicScanRequestCallbacks,
  ): Promise<PublicScanRequestOutcome> {
    const status = context.status;
    const targetUrl = context.targetUrl;
    if (
      !status ||
      !targetUrl ||
      !context.authorizationConfirmed ||
      context.portalState === "loading"
    ) return { kind: "ignored" };

    const target = { hostname: status.hostname, targetUrl };
    if (matchesTarget(activeRequest, target)) return { kind: "ignored" };

    activeRequest = target;
    callbacks.onStarted(status, targetUrl);

    try {
      const response = await submit(status.hostname, targetUrl);
      if (!callbacks.isTargetCurrent(status.hostname, targetUrl)) return { kind: "stale" };
      return { kind: "accepted", response };
    } catch {
      if (!callbacks.isTargetCurrent(status.hostname, targetUrl)) return { kind: "stale" };
      return { kind: "failed" };
    } finally {
      if (activeRequest === target) activeRequest = null;
    }
  }

  return { request };
}
