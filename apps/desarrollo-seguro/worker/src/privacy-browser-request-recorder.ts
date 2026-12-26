import type { BrowserContext, Request } from "playwright";
import { type PrivacyBrowserRequestDecision, PrivacyBrowserRequestGate } from "./privacy-browser-request-gate.js";

export type PrivacyBrowserRequestLedger = {
  requestCount: number;
  blockedRequestCount: number;
  thirdPartyRequestHosts: Set<string>;
  signalHosts: Set<string>;
  overflow: boolean;
};

/** Installs Playwright network recorders while leaving decisions to the gate. */
export async function installRequestGate(
  context: BrowserContext,
  gate: PrivacyBrowserRequestGate,
  ledger: PrivacyBrowserRequestLedger,
  markRequestBlocked?: (request: Request, reason: PrivacyBrowserRequestDecision["reason"]) => void,
): Promise<Set<string>> {
  const flowHosts = new Set<string>();
  await context.route("**/*", async (route) => {
    const request = route.request();
    const decision = gate.inspect(request.url(), request.method());
    ledger.requestCount = gate.getRequestCount();
    if (decision.hostname) {
      ledger.signalHosts.add(decision.hostname);
      flowHosts.add(decision.hostname);
      if (decision.thirdParty) ledger.thirdPartyRequestHosts.add(decision.hostname);
    }
    if (!decision.allowed) {
      markRequestBlocked?.(request, decision.reason);
      ledger.blockedRequestCount += 1;
      if (decision.reason === "request_budget_exceeded") ledger.overflow = true;
      await route.abort("blockedbyclient").catch(() => undefined);
      return;
    }
    await route.fallback().catch(() => undefined);
  });
  await context.routeWebSocket("**/*", (socket) => {
    const decision = gate.inspect(socket.url(), "WEBSOCKET");
    ledger.requestCount = gate.getRequestCount();
    if (decision.hostname) {
      ledger.signalHosts.add(decision.hostname);
      flowHosts.add(decision.hostname);
      if (decision.thirdParty) ledger.thirdPartyRequestHosts.add(decision.hostname);
    }
    ledger.blockedRequestCount += 1;
    if (decision.reason === "request_budget_exceeded") ledger.overflow = true;
    socket.close({ code: 1008, reason: "websocket_blocked" });
  });
  return flowHosts;
}
