import { describe, expect, it } from "vitest";
import { PublicAuditLunaLegalHoldErrorV1, placePublicAuditLunaLegalHoldV1 } from "./public-audit-luna-evidence-legal-hold-v1.js";
import { PublicAuditLunaRecordFieldErrorV1 } from "./public-audit-luna-legal-hold-record-fields-v1.js";
import {
  PublicAuditLunaLegalHoldLiftErrorV1,
  type PublicAuditLunaLegalHoldLiftRequestV1,
  registerPublicAuditLunaLegalHoldLiftV1,
} from "./public-audit-luna-legal-hold-lift-v1.js";

const PLACED = "2027-03-01T10:00:00.000Z";
const DECIDED = "2027-06-01T09:30:00.000Z";
const REVIEW = "2027-05-15T00:00:00.000Z";
const ORDINARY_CAPTURE = { clase: "sin_hallazgo" as const, capturedAt: "2027-01-01T00:00:00.000Z" };

function baseRequest(overrides: Partial<PublicAuditLunaLegalHoldLiftRequestV1> = {}): PublicAuditLunaLegalHoldLiftRequestV1 {
  return {
    legalHoldId: "LH-0001",
    claimId: "REC-2027-042",
    affectedEvidenceIds: ["EV-1", "EV-2"],
    holdReason: "reclamación en curso sobre el aviso",
    claimStatus: "cerrada",
    reason: "reclamación resuelta y revisión jurídica favorable",
    result: "levantar",
    authorizedBy: "responsable-delegada",
    decidedAt: DECIDED,
    legalReviewDate: REVIEW,
    hold: placePublicAuditLunaLegalHoldV1({ placedAt: PLACED }),
    ordinary: ORDINARY_CAPTURE,
    ...overrides,
  };
}

function codeOf(action: () => unknown): string {
  try {
    action();
  } catch (error) {
    if (
      error instanceof PublicAuditLunaLegalHoldLiftErrorV1 ||
      error instanceof PublicAuditLunaRecordFieldErrorV1 ||
      error instanceof PublicAuditLunaLegalHoldErrorV1
    ) {
      return error.code;
    }
    throw error;
  }
  throw new Error("se esperaba un error");
}

describe("registro del levantamiento: resultado levantar", () => {
  it("guarda todos los campos del registro mínimo y pasa la conservación a levantada", () => {
    const { record, hold } = registerPublicAuditLunaLegalHoldLiftV1(baseRequest());

    expect(record).toEqual({
      legalHoldId: "LH-0001",
      claimId: "REC-2027-042",
      affectedEvidenceIds: ["EV-1", "EV-2"],
      holdReason: "reclamación en curso sobre el aviso",
      claimStatus: "cerrada",
      reason: "reclamación resuelta y revisión jurídica favorable",
      result: "levantar",
      authorizedBy: "responsable-delegada",
      decidedAt: DECIDED,
      legalReviewDate: REVIEW,
      ordinaryExpiresAt: "2027-01-31T00:00:00.000Z",
      ordinaryRemainingDays: 0,
      holdStatusAfter: "lifted",
    });
    expect(hold).toMatchObject({ status: "lifted", liftedAt: DECIDED, liftReason: record.reason, legalReviewDate: REVIEW });
  });

  it("calcula el plazo ordinario restante en días completos desde la decisión", () => {
    const { record } = registerPublicAuditLunaLegalHoldLiftV1(
      baseRequest({ ordinary: { clase: "sin_hallazgo", capturedAt: "2027-05-20T00:00:00.000Z" } }),
    );
    expect(record.ordinaryExpiresAt).toBe("2027-06-19T00:00:00.000Z");
    expect(record.ordinaryRemainingDays).toBe(17);
  });

  it("evidencia publicada sin retirar: el plazo ordinario es publicación más 90 días", () => {
    const { record } = registerPublicAuditLunaLegalHoldLiftV1(
      baseRequest({
        ordinary: {
          clase: "candidato_publicado",
          capturedAt: "2027-01-01T00:00:00.000Z",
          publishedAt: "2027-01-10T00:00:00.000Z",
          withdrawnAt: null,
        },
      }),
    );
    expect(record.ordinaryExpiresAt).toBe("2027-04-10T00:00:00.000Z");
    expect(record.ordinaryRemainingDays).toBe(0);
  });

  it("exige fecha de revisión jurídica", () => {
    expect(codeOf(() => registerPublicAuditLunaLegalHoldLiftV1(baseRequest({ legalReviewDate: null })))).toBe(
      "legal_review_date_missing",
    );
  });

  it("rechaza una fecha de revisión anterior a la colocación", () => {
    expect(
      codeOf(() =>
        registerPublicAuditLunaLegalHoldLiftV1(baseRequest({ legalReviewDate: "2027-02-01T00:00:00.000Z" })),
      ),
    ).toBe("legal_review_before_placed");
  });

  it("exige motivo del levantamiento y persona autorizante", () => {
    expect(codeOf(() => registerPublicAuditLunaLegalHoldLiftV1(baseRequest({ reason: "   " })))).toBe("missing_field");
    expect(codeOf(() => registerPublicAuditLunaLegalHoldLiftV1(baseRequest({ authorizedBy: "" })))).toBe("missing_field");
  });
});

describe("registro del levantamiento: resultados mantener y revisar", () => {
  it.each(["mantener", "revisar"] as const)("%s no levanta la conservación y deja la fecha de revisión vacía", (result) => {
    const request = baseRequest({ result, legalReviewDate: null });
    const { record, hold } = registerPublicAuditLunaLegalHoldLiftV1(request);

    expect(record.result).toBe(result);
    expect(record.holdStatusAfter).toBe("active");
    expect(hold).toEqual(request.hold);
  });

  it("no acepta fecha de revisión jurídica si la decisión no es levantar", () => {
    expect(
      codeOf(() => registerPublicAuditLunaLegalHoldLiftV1(baseRequest({ result: "mantener", legalReviewDate: REVIEW }))),
    ).toBe("legal_review_date_unexpected");
  });
});

describe("registro del levantamiento: validaciones", () => {
  it("rechaza un resultado fuera de la lista cerrada", () => {
    expect(
      codeOf(() => registerPublicAuditLunaLegalHoldLiftV1(baseRequest({ result: "borrar" as unknown as "mantener" }))),
    ).toBe("invalid_result");
  });

  it("rechaza un estado de reclamación fuera de la lista cerrada", () => {
    expect(
      codeOf(() => registerPublicAuditLunaLegalHoldLiftV1(baseRequest({ claimStatus: "pendiente" as unknown as "abierta" }))),
    ).toBe("invalid_claim_status");
  });

  it("rechaza listas de evidencias vacías o con identificadores repetidos", () => {
    expect(codeOf(() => registerPublicAuditLunaLegalHoldLiftV1(baseRequest({ affectedEvidenceIds: [] })))).toBe(
      "invalid_evidence_list",
    );
    expect(
      codeOf(() => registerPublicAuditLunaLegalHoldLiftV1(baseRequest({ affectedEvidenceIds: ["EV-1", "EV-1"] }))),
    ).toBe("invalid_evidence_list");
  });

  it("rechaza una decisión anterior a la colocación", () => {
    expect(
      codeOf(() => registerPublicAuditLunaLegalHoldLiftV1(baseRequest({ decidedAt: "2027-02-01T00:00:00.000Z" }))),
    ).toBe("decided_before_placed");
  });

  it("rechaza una fecha de decisión no canónica", () => {
    expect(codeOf(() => registerPublicAuditLunaLegalHoldLiftV1(baseRequest({ decidedAt: "2027-06-01" })))).toBe(
      "invalid_instant",
    );
  });

  it("no admite decisiones sobre una conservación ya levantada", () => {
    const lifted = registerPublicAuditLunaLegalHoldLiftV1(baseRequest()).hold;
    expect(codeOf(() => registerPublicAuditLunaLegalHoldLiftV1(baseRequest({ hold: lifted, legalReviewDate: REVIEW })))).toBe(
      "not_active",
    );
  });
});
