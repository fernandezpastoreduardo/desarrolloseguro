import { describe, expect, it, vi } from "vitest";
import type { PublicAuditCdpSessionV1 } from "./public-audit-cdp-network-interceptor-v1.js";
import { readConsentAncestorsByBackendNodeId } from "./public-audit-v2-consent-container-context-by-node.js";

function sessionWith(send: (method: string, params: Record<string, unknown>) => Promise<unknown>) {
  return { send: vi.fn(send) } as unknown as PublicAuditCdpSessionV1;
}

describe("consent ancestors of a control without a DOM id", () => {
  it("returns null for each node that cannot be read, without failing the others", async () => {
    const session = sessionWith(async (method, params) => {
      if (method === "DOM.resolveNode" && params.backendNodeId === 1) throw new Error("node_detached");
      if (method === "DOM.resolveNode") return { object: { objectId: String(params.backendNodeId) } };
      return { result: { value: params.objectId === "2" ? null : [] } };
    });
    await expect(readConsentAncestorsByBackendNodeId(session, [1, 2, 3])).resolves.toEqual([null, null, []]);
  });

  it("stops asking the browser after 64 controls and leaves the rest without context", async () => {
    const session = sessionWith(async (method) =>
      method === "DOM.resolveNode" ? { object: { objectId: "node" } } : { result: { value: [] } });
    const results = await readConsentAncestorsByBackendNodeId(session, Array.from({ length: 66 }, (_, index) => index + 1));
    expect(results.filter((value) => value !== null)).toHaveLength(64);
    expect(results.slice(64)).toEqual([null, null]);
    expect(session.send).toHaveBeenCalledTimes(128);
  });
});
