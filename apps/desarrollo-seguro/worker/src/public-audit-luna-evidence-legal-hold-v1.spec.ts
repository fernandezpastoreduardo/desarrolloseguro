import { describe, expect, it } from "vitest";
import {
  assertValidPublicAuditLunaLegalHoldV1,
  computePublicAuditLunaLegalHoldReviewDueV1,
  liftPublicAuditLunaLegalHoldV1,
  PUBLIC_AUDIT_LUNA_LEGAL_HOLD_REVIEW_INTERVAL_MONTHS_V1,
  placePublicAuditLunaLegalHoldV1,
  PublicAuditLunaLegalHoldErrorV1,
} from "./public-audit-luna-evidence-legal-hold-v1.js";

const PLACED = "2027-03-01T10:00:00.000Z";

function errorCodeOf(action: () => unknown): string {
  try {
    action();
  } catch (error) {
    if (error instanceof PublicAuditLunaLegalHoldErrorV1) return error.code;
    throw error;
  }
  throw new Error("se esperaba un error");
}

describe("conservación excepcional: colocación", () => {
  it("una conservación recién colocada está activa y su última revisión es la de colocación", () => {
    expect(placePublicAuditLunaLegalHoldV1({ placedAt: PLACED })).toEqual({
      status: "active",
      placedAt: PLACED,
      lastReviewedAt: PLACED,
    });
  });

  it("rechaza una fecha de colocación no canónica", () => {
    expect(errorCodeOf(() => placePublicAuditLunaLegalHoldV1({ placedAt: "2027-03-01" }))).toBe("invalid_instant");
  });
});

describe("conservación excepcional: revisión periódica cada 6 meses", () => {
  it("el intervalo es de 6 meses", () => {
    expect(PUBLIC_AUDIT_LUNA_LEGAL_HOLD_REVIEW_INTERVAL_MONTHS_V1).toBe(6);
  });

  it("la primera revisión vence 6 meses después de la colocación", () => {
    expect(computePublicAuditLunaLegalHoldReviewDueV1(placePublicAuditLunaLegalHoldV1({ placedAt: PLACED }))).toBe(
      "2027-09-01T10:00:00.000Z",
    );
  });

  it("calcula el vencimiento desde la última revisión, no desde la colocación", () => {
    const hold = {
      status: "active" as const,
      placedAt: PLACED,
      lastReviewedAt: "2027-06-30T08:00:00.000Z",
    };
    expect(computePublicAuditLunaLegalHoldReviewDueV1(hold)).toBe("2027-12-30T08:00:00.000Z");
  });

  it("el día que no existe en el mes de vencimiento cae en el último día", () => {
    const hold = {
      status: "active" as const,
      placedAt: "2027-08-31T00:00:00.000Z",
      lastReviewedAt: "2027-08-31T00:00:00.000Z",
    };
    expect(computePublicAuditLunaLegalHoldReviewDueV1(hold)).toBe("2028-02-29T00:00:00.000Z");
  });

  it("una conservación levantada no tiene revisión pendiente", () => {
    const lifted = liftPublicAuditLunaLegalHoldV1(placePublicAuditLunaLegalHoldV1({ placedAt: PLACED }), {
      liftedAt: "2027-04-01T00:00:00.000Z",
      reason: "Reclamación resuelta y sin acciones pendientes",
      legalReviewDate: "2027-04-01T00:00:00.000Z",
    });
    expect(computePublicAuditLunaLegalHoldReviewDueV1(lifted)).toBeNull();
  });
});

describe("conservación excepcional: levantamiento explícito", () => {
  const active = placePublicAuditLunaLegalHoldV1({ placedAt: PLACED });

  it("se levanta con motivo y fecha de revisión jurídica", () => {
    expect(
      liftPublicAuditLunaLegalHoldV1(active, {
        liftedAt: "2027-09-01T09:00:00.000Z",
        reason: "  Reclamación interna resuelta  ",
        legalReviewDate: "2027-08-30T00:00:00.000Z",
      }),
    ).toEqual({
      status: "lifted",
      placedAt: PLACED,
      lastReviewedAt: PLACED,
      liftedAt: "2027-09-01T09:00:00.000Z",
      liftReason: "Reclamación interna resuelta",
      legalReviewDate: "2027-08-30T00:00:00.000Z",
    });
  });

  it("no se levanta sin motivo", () => {
    expect(
      errorCodeOf(() =>
        liftPublicAuditLunaLegalHoldV1(active, {
          liftedAt: "2027-09-01T00:00:00.000Z",
          reason: "   ",
          legalReviewDate: "2027-09-01T00:00:00.000Z",
        }),
      ),
    ).toBe("missing_lift_reason");
  });

  it("no se levanta sin fecha de revisión jurídica válida", () => {
    expect(
      errorCodeOf(() =>
        liftPublicAuditLunaLegalHoldV1(active, {
          liftedAt: "2027-09-01T00:00:00.000Z",
          reason: "motivo",
          legalReviewDate: "31/08/2027",
        }),
      ),
    ).toBe("invalid_instant");
  });

  it("no se levanta antes de la colocación", () => {
    expect(
      errorCodeOf(() =>
        liftPublicAuditLunaLegalHoldV1(active, {
          liftedAt: "2027-02-28T23:59:59.999Z",
          reason: "motivo",
          legalReviewDate: "2027-03-01T10:00:00.000Z",
        }),
      ),
    ).toBe("lifted_before_placed");
  });

  it("la fecha de revisión jurídica no puede ser anterior a la colocación", () => {
    expect(
      errorCodeOf(() =>
        liftPublicAuditLunaLegalHoldV1(active, {
          liftedAt: "2027-09-01T00:00:00.000Z",
          reason: "motivo",
          legalReviewDate: "2027-02-28T00:00:00.000Z",
        }),
      ),
    ).toBe("legal_review_before_placed");
  });

  it("no se relevanta una conservación ya levantada", () => {
    const lifted = liftPublicAuditLunaLegalHoldV1(active, {
      liftedAt: "2027-09-01T00:00:00.000Z",
      reason: "motivo",
      legalReviewDate: "2027-09-01T00:00:00.000Z",
    });
    expect(
      errorCodeOf(() =>
        liftPublicAuditLunaLegalHoldV1(lifted, {
          liftedAt: "2027-10-01T00:00:00.000Z",
          reason: "otro",
          legalReviewDate: "2027-10-01T00:00:00.000Z",
        }),
      ),
    ).toBe("not_active");
  });
});

describe("conservación excepcional: validación de la forma almacenada", () => {
  it("acepta una conservación activa válida", () => {
    expect(assertValidPublicAuditLunaLegalHoldV1({ status: "active", placedAt: PLACED, lastReviewedAt: PLACED })).toEqual(
      { status: "active", placedAt: PLACED, lastReviewedAt: PLACED },
    );
  });

  it("rechaza un estado desconocido", () => {
    expect(
      errorCodeOf(() => assertValidPublicAuditLunaLegalHoldV1({ status: "closed", placedAt: PLACED, lastReviewedAt: PLACED })),
    ).toBe("invalid_hold");
  });

  it("rechaza una revisión anterior a la colocación", () => {
    expect(
      errorCodeOf(() =>
        assertValidPublicAuditLunaLegalHoldV1({
          status: "active",
          placedAt: PLACED,
          lastReviewedAt: "2027-02-01T00:00:00.000Z",
        }),
      ),
    ).toBe("review_before_placed");
  });

  it("rechaza un levantamiento almacenado sin motivo", () => {
    expect(
      errorCodeOf(() =>
        assertValidPublicAuditLunaLegalHoldV1({
          status: "lifted",
          placedAt: PLACED,
          lastReviewedAt: PLACED,
          liftedAt: "2027-09-01T00:00:00.000Z",
          liftReason: "",
          legalReviewDate: "2027-09-01T00:00:00.000Z",
        }),
      ),
    ).toBe("missing_lift_reason");
  });

  it("rechaza un valor que no es objeto", () => {
    expect(errorCodeOf(() => assertValidPublicAuditLunaLegalHoldV1(null))).toBe("invalid_hold");
  });
});
