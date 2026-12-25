import { describe, expect, it } from "vitest";
import type { PublicAuditCdpSessionV1 } from "./public-audit-cdp-network-interceptor-v1.js";
import { readPublicAuditV2ControlReadings } from "./public-audit-v2-consent-control-measure.js";

// CUB2 (bandera DS_PUBLIC_AUDIT_V2_CONSENT_LOCATOR_V2_ENABLED): lectura en el navegador de la visibilidad y la cobertura
// de los botones candidatos, y de su mechanismKey. Un fallo de lectura deja el control como no visible (fail-closed).

const VISIBLE_BOX = { x: 10, y: 20, width: 120, height: 40 };

function fakeSession(handler: (method: string, params: Record<string, unknown>) => Promise<unknown>): PublicAuditCdpSessionV1 {
  return { send: (method: string, params: Record<string, unknown> = {}) => handler(method, params) } as unknown as PublicAuditCdpSessionV1;
}

describe("readPublicAuditV2ControlReadings", () => {
  it("mide caja, opacidad, visibilidad, cobertura y mechanismKey de cada objetivo", async () => {
    const session = fakeSession(async (method) => {
      if (method === "DOM.resolveNode") return { object: { objectId: "obj-1" } };
      if (method === "Runtime.callFunctionOn") {
        return {
          result: {
            value: {
              box: VISIBLE_BOX, opacity: 1, visibility: "visible", centerCovered: false, mechanismKey: "div#cmp",
            },
          },
        };
      }
      return {};
    });

    const readings = await readPublicAuditV2ControlReadings(session, [{ index: 3, backendNodeId: 77 }]);

    expect(readings.get(3)).toEqual({
      measure: { box: VISIBLE_BOX, opacity: 1, visibility: "visible", centerCovered: false },
      mechanismKey: "div#cmp",
    });
  });

  it("un fallo de lectura deja el control como no visible y sin mecanismo", async () => {
    const session = fakeSession(async () => {
      throw new Error("cdp_failure");
    });

    const readings = await readPublicAuditV2ControlReadings(session, [{ index: 0, backendNodeId: 5 }]);

    expect(readings.get(0)).toEqual({
      measure: { box: { x: 0, y: 0, width: 0, height: 0 }, opacity: 0, visibility: "hidden", centerCovered: true },
      mechanismKey: null,
    });
  });

  it("una forma de respuesta inesperada cuenta como no visible", async () => {
    const session = fakeSession(async (method) => {
      if (method === "DOM.resolveNode") return { object: { objectId: "obj-2" } };
      if (method === "Runtime.callFunctionOn") return { result: { value: { box: "x" } } };
      return {};
    });

    const readings = await readPublicAuditV2ControlReadings(session, [{ index: 1, backendNodeId: 9 }]);

    expect(readings.get(1)?.measure.opacity).toBe(0);
    expect(readings.get(1)?.mechanismKey).toBeNull();
  });

  it("libera el objeto remoto aunque la medición falle", async () => {
    const released: unknown[] = [];
    const session = fakeSession(async (method, params) => {
      if (method === "DOM.resolveNode") return { object: { objectId: "obj-3" } };
      if (method === "Runtime.callFunctionOn") throw new Error("cdp_failure");
      if (method === "Runtime.releaseObject") released.push(params.objectId);
      return {};
    });

    await readPublicAuditV2ControlReadings(session, [{ index: 0, backendNodeId: 4 }]);

    expect(released).toEqual(["obj-3"]);
  });
});
