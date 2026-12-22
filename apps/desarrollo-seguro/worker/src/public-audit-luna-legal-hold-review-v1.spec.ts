import { describe, expect, it } from "vitest";
import { placePublicAuditLunaLegalHoldV1, PublicAuditLunaLegalHoldErrorV1 } from "./public-audit-luna-evidence-legal-hold-v1.js";
import { PublicAuditLunaRecordFieldErrorV1 } from "./public-audit-luna-legal-hold-record-fields-v1.js";
import {
  PublicAuditLunaLegalHoldReviewErrorV1,
  type PublicAuditLunaLegalHoldReviewRequestV1,
  registerPublicAuditLunaLegalHoldReviewV1,
} from "./public-audit-luna-legal-hold-review-v1.js";

const PLACED = "2027-01-31T10:00:00.000Z";
const REVIEWED = "2027-08-15T08:00:00.000Z";

function baseRequest(overrides: Partial<PublicAuditLunaLegalHoldReviewRequestV1> = {}): PublicAuditLunaLegalHoldReviewRequestV1 {
  return {
    legalHoldId: "LH-0001",
    reviewedAt: REVIEWED,
    reviewer: "revisor-delegado",
    claimStatus: "abierta",
    justification: "reclamación abierta y necesidad probatoria vigente",
    decision: "mantener",
    hold: placePublicAuditLunaLegalHoldV1({ placedAt: PLACED }),
    ...overrides,
  };
}

function codeOf(action: () => unknown): string {
  try {
    action();
  } catch (error) {
    if (
      error instanceof PublicAuditLunaLegalHoldReviewErrorV1 ||
      error instanceof PublicAuditLunaRecordFieldErrorV1 ||
      error instanceof PublicAuditLunaLegalHoldErrorV1
    ) {
      return error.code;
    }
    throw error;
  }
  throw new Error("se esperaba un error");
}

describe("registro de la revisión semestral", () => {
  it("guarda id, fecha, revisor, estado, justificación, decisión y próxima revisión a 6 meses", () => {
    const { record, hold } = registerPublicAuditLunaLegalHoldReviewV1(baseRequest());

    expect(record).toEqual({
      legalHoldId: "LH-0001",
      reviewedAt: REVIEWED,
      reviewer: "revisor-delegado",
      claimStatus: "abierta",
      justification: "reclamación abierta y necesidad probatoria vigente",
      decision: "mantener",
      scheduledReviewDueAt: "2027-07-31T10:00:00.000Z",
      nextReviewDueAt: "2028-02-15T08:00:00.000Z",
    });
    expect(hold).toEqual({ status: "active", placedAt: PLACED, lastReviewedAt: REVIEWED });
  });

  it("con decisión revisar la conservación sigue activa y la próxima revisión vence a 6 meses", () => {
    const { record, hold } = registerPublicAuditLunaLegalHoldReviewV1(baseRequest({ decision: "revisar" }));
    expect(record.nextReviewDueAt).toBe("2028-02-15T08:00:00.000Z");
    expect(hold.status).toBe("active");
  });

  it("con decisión levantar no fija próxima revisión y no levanta por sí misma", () => {
    const { record, hold } = registerPublicAuditLunaLegalHoldReviewV1(
      baseRequest({ decision: "levantar", claimStatus: "cerrada" }),
    );
    expect(record.decision).toBe("levantar");
    expect(record.nextReviewDueAt).toBeNull();
    expect(hold.status).toBe("active");
  });

  it("el vencimiento del mes sin día equivalente cae en su último día", () => {
    const hold = placePublicAuditLunaLegalHoldV1({ placedAt: "2027-01-31T00:00:00.000Z" });
    const { record } = registerPublicAuditLunaLegalHoldReviewV1(
      baseRequest({ hold, reviewedAt: "2027-08-31T00:00:00.000Z" }),
    );
    expect(record.scheduledReviewDueAt).toBe("2027-07-31T00:00:00.000Z");
    expect(record.nextReviewDueAt).toBe("2028-02-29T00:00:00.000Z");
  });

  it("una revisión posterior a una anterior actualiza la última revisión de la conservación", () => {
    const hold = {
      status: "active" as const,
      placedAt: PLACED,
      lastReviewedAt: "2027-06-01T00:00:00.000Z",
    };
    const { hold: updated, record } = registerPublicAuditLunaLegalHoldReviewV1(baseRequest({ hold }));
    expect(updated.lastReviewedAt).toBe(REVIEWED);
    expect(record.scheduledReviewDueAt).toBe("2027-12-01T00:00:00.000Z");
  });
});

describe("registro de la revisión semestral: validaciones", () => {
  it("no revisa una conservación levantada", () => {
    const hold = { status: "lifted" as const, placedAt: PLACED, lastReviewedAt: PLACED, liftedAt: REVIEWED, liftReason: "motivo", legalReviewDate: REVIEWED };
    expect(codeOf(() => registerPublicAuditLunaLegalHoldReviewV1(baseRequest({ hold })))).toBe("not_active");
  });

  it("rechaza una revisión anterior a la última registrada", () => {
    const hold = placePublicAuditLunaLegalHoldV1({ placedAt: PLACED });
    const later = { ...hold, lastReviewedAt: "2027-09-01T00:00:00.000Z" };
    expect(codeOf(() => registerPublicAuditLunaLegalHoldReviewV1(baseRequest({ hold: later })))).toBe(
      "review_before_last_review",
    );
  });

  it("rechaza una decisión fuera de la lista cerrada", () => {
    expect(codeOf(() => registerPublicAuditLunaLegalHoldReviewV1(baseRequest({ decision: "borrar" as never })))).toBe(
      "invalid_decision",
    );
  });

  it("rechaza un estado de reclamación fuera de la lista cerrada", () => {
    expect(codeOf(() => registerPublicAuditLunaLegalHoldReviewV1(baseRequest({ claimStatus: "dudosa" as never })))).toBe(
      "invalid_claim_status",
    );
  });

  it("exige revisor y justificación", () => {
    expect(codeOf(() => registerPublicAuditLunaLegalHoldReviewV1(baseRequest({ reviewer: " " })))).toBe("missing_field");
    expect(codeOf(() => registerPublicAuditLunaLegalHoldReviewV1(baseRequest({ justification: "" })))).toBe("missing_field");
  });

  it("rechaza una fecha de revisión no canónica", () => {
    expect(codeOf(() => registerPublicAuditLunaLegalHoldReviewV1(baseRequest({ reviewedAt: "2027-08-15" })))).toBe(
      "invalid_instant",
    );
  });
});
