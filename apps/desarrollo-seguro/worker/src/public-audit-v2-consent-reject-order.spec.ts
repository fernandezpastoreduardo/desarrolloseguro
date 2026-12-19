import { describe, expect, it } from "vitest";
import { orderPublicAuditV2RejectControls } from "./public-audit-v2-consent-reject-order.js";

describe("orderPublicAuditV2RejectControls", () => {
  it("ordena por posición en el árbol (orden DOM)", () => {
    const ordered = orderPublicAuditV2RejectControls([{ nodeIndex: 8 }, { nodeIndex: 2 }, { nodeIndex: 5 }]);
    expect(ordered.map((control) => control.nodeIndex)).toEqual([2, 5, 8]);
  });

  it("devuelve una copia congelada y no altera la entrada", () => {
    const input = [{ nodeIndex: 4 }, { nodeIndex: 1 }];
    const ordered = orderPublicAuditV2RejectControls(input);
    expect(Object.isFrozen(ordered)).toBe(true);
    expect(input.map((control) => control.nodeIndex)).toEqual([4, 1]);
  });

  it("es reproducible: la misma entrada da la misma salida", () => {
    const input = [{ nodeIndex: 3 }, { nodeIndex: 0 }, { nodeIndex: 7 }];
    expect(orderPublicAuditV2RejectControls(input)).toEqual(orderPublicAuditV2RejectControls(input));
  });

  it("lista vacía da lista vacía", () => {
    expect(orderPublicAuditV2RejectControls([])).toEqual([]);
  });
});
