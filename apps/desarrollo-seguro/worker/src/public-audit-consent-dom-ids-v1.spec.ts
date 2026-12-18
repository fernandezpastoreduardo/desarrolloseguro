import { describe, expect, it, vi } from "vitest";
import { readPublicAuditConsentDomIdsV1 } from "./public-audit-consent-dom-ids-v1.js";

/** Sesión CDP simulada: responde por `backendNodeId` con la respuesta indicada o con un error. */
function fakeSession(responses: Record<number, unknown | Error | "hang">) {
  return {
    send: vi.fn(async (method: string, params: Record<string, unknown>) => {
      if (method !== "DOM.describeNode") throw new Error(`unexpected_method:${method}`);
      const response = responses[params.backendNodeId as number];
      if (response === "hang") return new Promise(() => undefined);
      if (response instanceof Error) throw response;
      return response;
    }),
    on: vi.fn(),
    off: vi.fn(),
  };
}

const describeWithId = (id: string) => ({ node: { attributes: ["class", "banner", "id", id] } });

describe("readPublicAuditConsentDomIdsV1", () => {
  it("éxito: devuelve el id de cada nodo en el mismo orden", async () => {
    const session = fakeSession({
      1: describeWithId("onetrust-reject-all-handler"),
      2: { node: { attributes: ["class", "x"] } },
      3: describeWithId("CybotCookiebotDialogBodyButtonDecline"),
    });
    const result = await readPublicAuditConsentDomIdsV1({ session, backendNodeIds: [1, 2, 3] });
    expect(result).toEqual({
      ids: ["onetrust-reject-all-handler", null, "CybotCookiebotDialogBodyButtonDecline"],
      failedLookups: 0,
      skippedLookups: 0,
    });
    expect(session.send).toHaveBeenCalledWith("DOM.describeNode", { backendNodeId: 1, depth: 0 });
  });

  it("no envía consultas para nodos sin backendNodeId válido", async () => {
    const session = fakeSession({});
    const result = await readPublicAuditConsentDomIdsV1({ session, backendNodeIds: [null, 0, -3, 1.5] });
    expect(result.ids).toEqual([null, null, null, null]);
    expect(session.send).not.toHaveBeenCalled();
  });

  it("fallo parcial: una consulta que lanza y otra que expira no abortan las demás", async () => {
    const session = fakeSession({
      1: new Error("cdp_protocol_error"),
      2: describeWithId("onetrust-reject-all-handler"),
      3: "hang",
    });
    const result = await readPublicAuditConsentDomIdsV1({ session, backendNodeIds: [1, 2, 3] });
    expect(result.ids).toEqual([null, "onetrust-reject-all-handler", null]);
    expect(result.failedLookups).toBe(2);
    expect(result.skippedLookups).toBe(0);
  }, 10_000);

  it("fallo total: todas las consultas fallan y todos los ids quedan a null", async () => {
    const session = fakeSession({
      1: new Error("cdp_protocol_error"),
      2: { unexpected: true },
    });
    const result = await readPublicAuditConsentDomIdsV1({ session, backendNodeIds: [1, 2] });
    expect(result).toEqual({ ids: [null, null], failedLookups: 2, skippedLookups: 0 });
  });

  it("forma malformada del atributo (lista impar o valor no textual) cuenta como fallo", async () => {
    const session = fakeSession({
      1: { node: { attributes: ["id"] } },
      2: { node: { attributes: ["id", 7] } },
    });
    const result = await readPublicAuditConsentDomIdsV1({ session, backendNodeIds: [1, 2] });
    expect(result).toEqual({ ids: [null, null], failedLookups: 2, skippedLookups: 0 });
  });

  it("un id con caracteres no permitidos o demasiado largo queda a null sin contar como fallo", async () => {
    const session = fakeSession({
      1: describeWithId("bad id with spaces"),
      2: describeWithId(`a${"b".repeat(200)}`),
    });
    const result = await readPublicAuditConsentDomIdsV1({ session, backendNodeIds: [1, 2] });
    expect(result).toEqual({ ids: [null, null], failedLookups: 0, skippedLookups: 0 });
  });

  it("respeta el máximo de consultas y cuenta las omitidas", async () => {
    const responses: Record<number, unknown> = {};
    const backendNodeIds: number[] = [];
    for (let id = 1; id <= 70; id += 1) {
      responses[id] = describeWithId(`node-${id}`);
      backendNodeIds.push(id);
    }
    const session = fakeSession(responses);
    const result = await readPublicAuditConsentDomIdsV1({ session, backendNodeIds });
    expect(session.send).toHaveBeenCalledTimes(64);
    expect(result.ids.filter((id) => id !== null)).toHaveLength(64);
    expect(result.skippedLookups).toBe(6);
    expect(result.failedLookups).toBe(0);
  });
});
