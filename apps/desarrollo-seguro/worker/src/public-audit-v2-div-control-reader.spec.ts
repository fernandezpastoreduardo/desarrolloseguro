import { describe, expect, it } from "vitest";
import type { PublicAuditCdpSessionV1 } from "./public-audit-cdp-network-interceptor-v1.js";
import {
  clickDivRejectControl,
  listDivRejectTextCandidates,
  MAX_DIV_REJECT_CANDIDATES,
  readDivRejectControlTargets,
} from "./public-audit-v2-div-control-reader.js";
import type { DivRejectControlFacts } from "./public-audit-v2-div-control-decision.js";

const VIEWPORT = { width: 1280, height: 800 };
const VALID_FACTS: DivRejectControlFacts = {
  textEqualsLabel: true,
  interactiveAncestor: false,
  disabled: false,
  cookieContainer: true,
  containerVisible: true,
  measure: { box: { x: 568, y: 571, width: 156, height: 46 }, opacity: 1, visibility: "visible", centerCovered: false },
};

function axText(name: string, backendDOMNodeId: number | null, extra: Record<string, unknown> = {}): Record<string, unknown> {
  return { role: { value: "StaticText" }, name: { value: name }, ignored: false, backendDOMNodeId, ...extra };
}

/** Sesión CDP simulada: árbol AX fijo, mediciones por backendNodeId y registro de los eventos de ratón. */
class FakeCdpSession implements PublicAuditCdpSessionV1 {
  readonly mouseEvents: Array<Record<string, unknown>> = [];
  readonly released: string[] = [];
  failAxTree = false;
  constructor(
    private readonly tree: unknown,
    private readonly factsByBackendId: Map<number, unknown>,
  ) {}
  async send(method: string, params: Record<string, unknown>): Promise<unknown> {
    if (method === "Accessibility.getFullAXTree") {
      if (this.failAxTree) throw new Error("secret CDP detail");
      return this.tree;
    }
    if (method === "DOM.resolveNode") return { object: { objectId: `obj-${String(params.backendNodeId)}` } };
    if (method === "Runtime.callFunctionOn") {
      const backendId = Number(String(params.objectId).replace("obj-", ""));
      return { result: { value: this.factsByBackendId.get(backendId) } };
    }
    if (method === "Runtime.releaseObject") {
      this.released.push(String(params.objectId));
      return {};
    }
    if (method === "Input.dispatchMouseEvent") {
      this.mouseEvents.push(params);
      return {};
    }
    throw new Error(`unexpected method ${method}`);
  }
  on(): void {}
  off(): void {}
}

describe("listDivRejectTextCandidates", () => {
  it("keeps only StaticText nodes with a closed-vocabulary label and a DOM backend id", () => {
    const tree = {
      nodes: [
        axText("Rechazar", 10),
        axText("Rechazar", null),
        axText("Rechazar", 11, { ignored: true }),
        axText("Texto cualquiera", 12),
        { role: { value: "button" }, name: { value: "Rechazar" }, ignored: false, backendDOMNodeId: 13 },
        axText("Aceptar", 14),
      ],
    };
    expect(listDivRejectTextCandidates(tree)).toEqual([{ label: "Rechazar", backendNodeId: 10 }]);
  });

  it("caps the number of text candidates", () => {
    const tree = { nodes: Array.from({ length: MAX_DIV_REJECT_CANDIDATES + 5 }, (_, index) => axText("Rechazar", index + 1)) };
    expect(listDivRejectTextCandidates(tree)).toHaveLength(MAX_DIV_REJECT_CANDIDATES);
  });

  it("returns no candidates for a malformed tree", () => {
    expect(listDivRejectTextCandidates(null)).toEqual([]);
    expect(listDivRejectTextCandidates({ nodes: "x" })).toEqual([]);
  });
});

describe("readDivRejectControlTargets", () => {
  it("returns only the text candidates whose page facts satisfy the criterion", async () => {
    const tree = { nodes: [axText("Rechazar", 20), axText("Rechazar", 21)] };
    const session = new FakeCdpSession(tree, new Map<number, unknown>([
      [20, VALID_FACTS],
      [21, { ...VALID_FACTS, cookieContainer: false }],
    ]));
    expect(await readDivRejectControlTargets(session, VIEWPORT)).toEqual([{ label: "Rechazar", backendNodeId: 20 }]);
  });

  it("treats malformed facts as no candidate (fail-closed)", async () => {
    const tree = { nodes: [axText("Rechazar", 30)] };
    const session = new FakeCdpSession(tree, new Map<number, unknown>([[30, { textEqualsLabel: "yes" }]]));
    expect(await readDivRejectControlTargets(session, VIEWPORT)).toEqual([]);
  });

  it("returns no candidates when the accessibility tree cannot be read or the viewport is unknown", async () => {
    const failing = new FakeCdpSession({ nodes: [axText("Rechazar", 40)] }, new Map([[40, VALID_FACTS]]));
    failing.failAxTree = true;
    expect(await readDivRejectControlTargets(failing, VIEWPORT)).toEqual([]);
    const session = new FakeCdpSession({ nodes: [axText("Rechazar", 41)] }, new Map([[41, VALID_FACTS]]));
    expect(await readDivRejectControlTargets(session, null)).toEqual([]);
  });

  it("releases every remote object it resolved", async () => {
    const session = new FakeCdpSession({ nodes: [axText("Rechazar", 50)] }, new Map([[50, VALID_FACTS]]));
    await readDivRejectControlTargets(session, VIEWPORT);
    expect(session.released).toEqual(["obj-50"]);
  });
});

describe("clickDivRejectControl", () => {
  it("dispatches one mouse click at the centre of the verified element", async () => {
    const session = new FakeCdpSession({ nodes: [] }, new Map([[60, VALID_FACTS]]));
    const clicked = await clickDivRejectControl(session, { label: "Rechazar", backendNodeId: 60 }, VIEWPORT);
    expect(clicked).toBe(true);
    expect(session.mouseEvents.map((event) => event.type)).toEqual(["mouseMoved", "mousePressed", "mouseReleased"]);
    expect(session.mouseEvents[1]).toMatchObject({ x: 646, y: 594, button: "left", clickCount: 1 });
  });

  it("dispatches no input when the element no longer satisfies the criterion", async () => {
    const session = new FakeCdpSession({ nodes: [] }, new Map([[61, { ...VALID_FACTS, containerVisible: false }]]));
    expect(await clickDivRejectControl(session, { label: "Rechazar", backendNodeId: 61 }, VIEWPORT)).toBe(false);
    expect(session.mouseEvents).toEqual([]);
  });
});
