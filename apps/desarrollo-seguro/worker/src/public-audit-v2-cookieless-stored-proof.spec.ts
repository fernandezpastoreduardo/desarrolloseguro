import { describe, expect, it } from "vitest";
import { storedProofFromReload } from "./public-audit-v2-cookieless-stored-proof.js";

/*
 * Prueba «almacenado» como función pura: una huella cuenta solo si estaba en la instantánea previa a la recarga. Un
 * proveedor sin ninguna huella coincidente no entra, y el orden de proveedores es el de código UTF-16, no el de llegada.
 */

describe("storedProofFromReload", () => {
  it("publishes only the providers whose reload fingerprint was already stored before the reload, in code-point order", () => {
    const outcome = storedProofFromReload(
      ["fp-b", "fp-a"],
      new Map([
        ["zeta-ads", ["fp-b"]],
        ["alpha-analytics", ["fp-a", "fp-new"]],
        ["mid-heatmaps", ["fp-unknown"]],
      ]),
    );

    expect(outcome).toEqual({
      status: "completed",
      providerIds: ["alpha-analytics", "zeta-ads"],
      fingerprintsByProvider: { "alpha-analytics": ["fp-a"], "zeta-ads": ["fp-b"] },
    });
  });

  it("keeps each matched fingerprint once even when the reload repeats it", () => {
    const outcome = storedProofFromReload(["fp-a"], new Map([["alpha-analytics", ["fp-a", "fp-a", "fp-a"]]]));

    expect(outcome).toEqual({
      status: "completed",
      providerIds: ["alpha-analytics"],
      fingerprintsByProvider: { "alpha-analytics": ["fp-a"] },
    });
  });

  it("completes with no providers when the snapshot is empty or nothing in the reload was stored before", () => {
    expect(storedProofFromReload([], new Map([["alpha-analytics", ["fp-a"]]]))).toEqual({
      status: "completed",
      providerIds: [],
      fingerprintsByProvider: {},
    });
    expect(storedProofFromReload(["fp-x"], new Map())).toEqual({ status: "completed", providerIds: [], fingerprintsByProvider: {} });
  });
});
