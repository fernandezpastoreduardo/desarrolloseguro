import { describe, expect, it } from "vitest";
import {
  computePublicAuditLunaEvidenceRetentionV1,
  PublicAuditLunaEvidenceRetentionErrorV1,
  PUBLIC_AUDIT_LUNA_EVIDENCE_RETENTION_CLASSES_V1,
} from "./public-audit-luna-evidence-retention-v1.js";
import {
  liftPublicAuditLunaLegalHoldV1,
  placePublicAuditLunaLegalHoldV1,
  PublicAuditLunaLegalHoldErrorV1,
  type PublicAuditLunaLegalHoldV1,
} from "./public-audit-luna-evidence-legal-hold-v1.js";

const CAPTURED = "2026-12-21T10:00:00.000Z";

function errorCodeOf(action: () => unknown): string {
  try {
    action();
  } catch (error) {
    if (
      error instanceof PublicAuditLunaEvidenceRetentionErrorV1 ||
      error instanceof PublicAuditLunaLegalHoldErrorV1
    ) {
      return error.code;
    }
    throw error;
  }
  throw new Error("se esperaba un error");
}

function liftedHold(legalReviewDate: string): PublicAuditLunaLegalHoldV1 {
  return liftPublicAuditLunaLegalHoldV1(placePublicAuditLunaLegalHoldV1({ placedAt: "2027-01-05T00:00:00.000Z" }), {
    liftedAt: "2027-01-06T00:00:00.000Z",
    reason: "Revisión jurídica",
    legalReviewDate,
  });
}

describe("retención de evidencias de Luna: sin hallazgo", () => {
  it("conserva 30 días desde la captura", () => {
    expect(computePublicAuditLunaEvidenceRetentionV1({ clase: "sin_hallazgo", capturedAt: CAPTURED })).toEqual({
      expiresAt: "2027-01-20T10:00:00.000Z",
      basis: "default_capture_period",
      reviewDueAt: null,
    });
  });

  it("los 30 días son exactos en ms: 30 × 24 h, también a través de cambios de mes y de horario", () => {
    const result = computePublicAuditLunaEvidenceRetentionV1({
      clase: "sin_hallazgo",
      capturedAt: "2027-02-27T23:59:59.999Z",
    });
    expect(result.expiresAt).toBe("2027-03-29T23:59:59.999Z");
  });

  it("acepta una captura sin milisegundos", () => {
    const result = computePublicAuditLunaEvidenceRetentionV1({
      clase: "sin_hallazgo",
      capturedAt: "2026-12-21T10:00:00Z",
    });
    expect(result.expiresAt).toBe("2027-01-20T10:00:00.000Z");
  });
});

describe("retención de evidencias de Luna: candidato publicado", () => {
  it("sin retirar, no tiene vencimiento fijo: se conserva mientras esté publicado", () => {
    expect(
      computePublicAuditLunaEvidenceRetentionV1({
        clase: "candidato_publicado",
        capturedAt: CAPTURED,
        publishedAt: "2027-01-10T09:00:00.000Z",
        withdrawnAt: null,
      }),
    ).toEqual({ expiresAt: null, basis: "published_not_withdrawn", reviewDueAt: null });
  });

  it("tras la retirada conserva 12 meses adicionales", () => {
    expect(
      computePublicAuditLunaEvidenceRetentionV1({
        clase: "candidato_publicado",
        capturedAt: CAPTURED,
        publishedAt: "2027-01-10T09:00:00.000Z",
        withdrawnAt: "2027-03-15T08:00:00.000Z",
      }),
    ).toEqual({
      expiresAt: "2028-03-15T08:00:00.000Z",
      basis: "candidate_withdrawn_plus_12_months",
      reviewDueAt: null,
    });
  });

  it("la retirada el mismo instante de la publicación cuenta como retirada válida", () => {
    expect(
      computePublicAuditLunaEvidenceRetentionV1({
        clase: "candidato_publicado",
        capturedAt: CAPTURED,
        publishedAt: "2027-01-10T09:00:00.000Z",
        withdrawnAt: "2027-01-10T09:00:00.000Z",
      }).expiresAt,
    ).toBe("2028-01-10T09:00:00.000Z");
  });

  it("el 29 de febrero + 12 meses cae el 28 de febrero del año siguiente", () => {
    expect(
      computePublicAuditLunaEvidenceRetentionV1({
        clase: "candidato_publicado",
        capturedAt: "2028-01-01T00:00:00.000Z",
        publishedAt: "2028-01-02T00:00:00.000Z",
        withdrawnAt: "2028-02-29T12:30:00.000Z",
      }).expiresAt,
    ).toBe("2029-02-28T12:30:00.000Z");
  });

  it("el cambio de año no altera la hora ni los milisegundos", () => {
    expect(
      computePublicAuditLunaEvidenceRetentionV1({
        clase: "candidato_publicado",
        capturedAt: "2026-06-01T00:00:00.000Z",
        publishedAt: "2026-06-02T00:00:00.000Z",
        withdrawnAt: "2026-12-31T23:59:59.999Z",
      }).expiresAt,
    ).toBe("2027-12-31T23:59:59.999Z");
  });
});

describe("retención de evidencias de Luna: incumplimiento acreditado publicado", () => {
  it("sin retirar, no tiene vencimiento fijo", () => {
    expect(
      computePublicAuditLunaEvidenceRetentionV1({
        clase: "acreditado_publicado",
        capturedAt: CAPTURED,
        publishedAt: "2027-01-10T09:00:00.000Z",
        withdrawnAt: null,
      }),
    ).toEqual({ expiresAt: null, basis: "published_not_withdrawn", reviewDueAt: null });
  });

  it("tras la retirada conserva 3 años adicionales", () => {
    expect(
      computePublicAuditLunaEvidenceRetentionV1({
        clase: "acreditado_publicado",
        capturedAt: CAPTURED,
        publishedAt: "2027-01-10T09:00:00.000Z",
        withdrawnAt: "2027-03-15T08:00:00.000Z",
      }),
    ).toEqual({ expiresAt: "2030-03-15T08:00:00.000Z", basis: "accredited_withdrawn_plus_36_months", reviewDueAt: null });
  });

  it("el 29 de febrero + 3 años cae el 28 de febrero", () => {
    expect(
      computePublicAuditLunaEvidenceRetentionV1({
        clase: "acreditado_publicado",
        capturedAt: "2028-01-01T00:00:00.000Z",
        publishedAt: "2028-01-02T00:00:00.000Z",
        withdrawnAt: "2028-02-29T00:00:00.000Z",
      }).expiresAt,
    ).toBe("2031-02-28T00:00:00.000Z");
  });

  it("el régimen acreditado es distinto del de candidato: 36 meses frente a 12", () => {
    const withdrawn = "2027-05-05T05:05:05.005Z";
    const candidate = computePublicAuditLunaEvidenceRetentionV1({
      clase: "candidato_publicado",
      capturedAt: CAPTURED,
      publishedAt: "2027-01-10T09:00:00.000Z",
      withdrawnAt: withdrawn,
    });
    const accredited = computePublicAuditLunaEvidenceRetentionV1({
      clase: "acreditado_publicado",
      capturedAt: CAPTURED,
      publishedAt: "2027-01-10T09:00:00.000Z",
      withdrawnAt: withdrawn,
    });
    expect(candidate.expiresAt).toBe("2028-05-05T05:05:05.005Z");
    expect(accredited.expiresAt).toBe("2030-05-05T05:05:05.005Z");
  });
});

describe("retención de evidencias de Luna: conservación excepcional (legal_hold)", () => {
  const placedAt = "2027-01-05T00:00:00.000Z";

  it("activa, no tiene vencimiento fijo y fija la primera revisión 6 meses después de la colocación", () => {
    expect(
      computePublicAuditLunaEvidenceRetentionV1({
        clase: "legal_hold",
        underlying: { clase: "sin_hallazgo", capturedAt: CAPTURED },
        hold: placePublicAuditLunaLegalHoldV1({ placedAt }),
      }),
    ).toEqual({ expiresAt: null, basis: "legal_hold_active", reviewDueAt: "2027-07-05T00:00:00.000Z" });
  });

  it("no se levanta por el mero transcurso del plazo ordinario: sigue sin vencimiento años después", () => {
    expect(
      computePublicAuditLunaEvidenceRetentionV1({
        clase: "legal_hold",
        underlying: { clase: "sin_hallazgo", capturedAt: "2020-01-01T00:00:00.000Z" },
        hold: placePublicAuditLunaLegalHoldV1({ placedAt: "2020-01-02T00:00:00.000Z" }),
      }).expiresAt,
    ).toBeNull();
  });

  it("no se levanta por el cierre de la incidencia: una retirada publicada sigue sin vencimiento mientras esté activa", () => {
    expect(
      computePublicAuditLunaEvidenceRetentionV1({
        clase: "legal_hold",
        underlying: {
          clase: "acreditado_publicado",
          capturedAt: CAPTURED,
          publishedAt: "2027-01-10T09:00:00.000Z",
          withdrawnAt: "2027-02-01T00:00:00.000Z",
        },
        hold: placePublicAuditLunaLegalHoldV1({ placedAt }),
      }),
    ).toEqual({ expiresAt: null, basis: "legal_hold_active", reviewDueAt: "2027-07-05T00:00:00.000Z" });
  });

  it("la revisión periódica se cuenta desde la última revisión registrada", () => {
    expect(
      computePublicAuditLunaEvidenceRetentionV1({
        clase: "legal_hold",
        underlying: { clase: "sin_hallazgo", capturedAt: CAPTURED },
        hold: { status: "active", placedAt, lastReviewedAt: "2027-06-30T12:00:00.000Z" },
      }).reviewDueAt,
    ).toBe("2027-12-30T12:00:00.000Z");
  });

  it("levantada, la expiración es la posterior entre el vencimiento ordinario y la revisión jurídica (ordinario posterior)", () => {
    expect(
      computePublicAuditLunaEvidenceRetentionV1({
        clase: "legal_hold",
        underlying: {
          clase: "candidato_publicado",
          capturedAt: CAPTURED,
          publishedAt: "2027-01-10T09:00:00.000Z",
          withdrawnAt: "2027-03-15T08:00:00.000Z",
        },
        hold: liftedHold("2027-06-01T00:00:00.000Z"),
      }),
    ).toEqual({ expiresAt: "2028-03-15T08:00:00.000Z", basis: "legal_hold_lifted", reviewDueAt: null });
  });

  it("levantada, la expiración es la posterior entre el vencimiento ordinario y la revisión jurídica (revisión posterior)", () => {
    expect(
      computePublicAuditLunaEvidenceRetentionV1({
        clase: "legal_hold",
        underlying: { clase: "sin_hallazgo", capturedAt: CAPTURED },
        hold: liftedHold("2028-01-10T00:00:00.000Z"),
      }),
    ).toEqual({ expiresAt: "2028-01-10T00:00:00.000Z", basis: "legal_hold_lifted", reviewDueAt: null });
  });

  it("levantada sobre una evidencia que sigue publicada, no tiene vencimiento fijo", () => {
    expect(
      computePublicAuditLunaEvidenceRetentionV1({
        clase: "legal_hold",
        underlying: { clase: "candidato_publicado", capturedAt: CAPTURED, publishedAt: "2027-01-10T09:00:00.000Z", withdrawnAt: null },
        hold: liftedHold("2027-06-01T00:00:00.000Z"),
      }),
    ).toEqual({ expiresAt: null, basis: "legal_hold_lifted", reviewDueAt: null });
  });

  it("rechaza una colocación anterior a la captura", () => {
    expect(
      errorCodeOf(() =>
        computePublicAuditLunaEvidenceRetentionV1({
          clase: "legal_hold",
          underlying: { clase: "sin_hallazgo", capturedAt: CAPTURED },
          hold: placePublicAuditLunaLegalHoldV1({ placedAt: "2026-12-20T23:59:59.999Z" }),
        }),
      ),
    ).toBe("hold_before_capture");
  });

  it("rechaza una conservación con estado desconocido y no la trata como activa", () => {
    expect(
      errorCodeOf(() =>
        computePublicAuditLunaEvidenceRetentionV1({
          clase: "legal_hold",
          underlying: { clase: "sin_hallazgo", capturedAt: CAPTURED },
          hold: { status: "reclamacion", placedAt, lastReviewedAt: placedAt } as unknown as PublicAuditLunaLegalHoldV1,
        }),
      ),
    ).toBe("invalid_hold");
  });

  it("rechaza una conservación sin fecha de colocación en lugar de asumir una", () => {
    expect(
      errorCodeOf(() =>
        computePublicAuditLunaEvidenceRetentionV1({
          clase: "legal_hold",
          underlying: { clase: "sin_hallazgo", capturedAt: CAPTURED },
          hold: { status: "active" } as unknown as PublicAuditLunaLegalHoldV1,
        }),
      ),
    ).toBe("invalid_instant");
  });
});

describe("retención de evidencias de Luna: validación de entradas", () => {
  it("expone las cuatro clases cerradas del régimen, con la conservación excepcional en lugar de reclamación", () => {
    expect([...PUBLIC_AUDIT_LUNA_EVIDENCE_RETENTION_CLASSES_V1]).toEqual([
      "sin_hallazgo",
      "candidato_publicado",
      "acreditado_publicado",
      "legal_hold",
    ]);
  });

  it("rechaza una clase desconocida", () => {
    const input = { clase: "otra", capturedAt: CAPTURED } as unknown as Parameters<
      typeof computePublicAuditLunaEvidenceRetentionV1
    >[0];
    expect(errorCodeOf(() => computePublicAuditLunaEvidenceRetentionV1(input))).toBe("unknown_class");
  });

  it("rechaza la clase retirada 'reclamacion'", () => {
    const input = { clase: "reclamacion", capturedAt: CAPTURED } as unknown as Parameters<
      typeof computePublicAuditLunaEvidenceRetentionV1
    >[0];
    expect(errorCodeOf(() => computePublicAuditLunaEvidenceRetentionV1(input))).toBe("unknown_class");
  });

  it("no admite una conservación anidada dentro de otra", () => {
    const nested = {
      clase: "legal_hold",
      underlying: { clase: "legal_hold", capturedAt: CAPTURED },
      hold: placePublicAuditLunaLegalHoldV1({ placedAt: CAPTURED }),
    } as unknown as Parameters<typeof computePublicAuditLunaEvidenceRetentionV1>[0];
    expect(errorCodeOf(() => computePublicAuditLunaEvidenceRetentionV1(nested))).toBe("unknown_class");
  });

  it.each([
    ["fecha inexistente (30 de febrero)", "2026-02-30T00:00:00Z"],
    ["sin hora", "2026-12-21"],
    ["desfase horario en lugar de Z", "2026-12-21T10:00:00+01:00"],
    ["minúsculas o espacio", "2026-12-21t10:00:00z"],
    ["cadena vacía", ""],
    ["texto libre", "ayer"],
    ["hora inexistente", "2026-12-21T25:00:00Z"],
  ])("rechaza una captura con formato inválido: %s", (_label, capturedAt) => {
    expect(errorCodeOf(() => computePublicAuditLunaEvidenceRetentionV1({ clase: "sin_hallazgo", capturedAt }))).toBe(
      "invalid_instant",
    );
  });

  it("rechaza una captura ausente o no textual", () => {
    const input = { clase: "sin_hallazgo", capturedAt: 1_766_300_000_000 } as unknown as Parameters<
      typeof computePublicAuditLunaEvidenceRetentionV1
    >[0];
    expect(errorCodeOf(() => computePublicAuditLunaEvidenceRetentionV1(input))).toBe("invalid_instant");
  });

  it("rechaza una retirada ausente (undefined) en lugar de null", () => {
    const input = {
      clase: "candidato_publicado",
      capturedAt: CAPTURED,
      publishedAt: "2027-01-10T09:00:00.000Z",
    } as unknown as Parameters<typeof computePublicAuditLunaEvidenceRetentionV1>[0];
    expect(errorCodeOf(() => computePublicAuditLunaEvidenceRetentionV1(input))).toBe("invalid_instant");
  });

  it("rechaza una publicación anterior a la captura", () => {
    expect(
      errorCodeOf(() =>
        computePublicAuditLunaEvidenceRetentionV1({
          clase: "candidato_publicado",
          capturedAt: CAPTURED,
          publishedAt: "2026-12-20T23:59:59.999Z",
          withdrawnAt: null,
        }),
      ),
    ).toBe("publication_before_capture");
  });

  it("acepta una publicación en el mismo instante de la captura", () => {
    expect(
      computePublicAuditLunaEvidenceRetentionV1({
        clase: "acreditado_publicado",
        capturedAt: CAPTURED,
        publishedAt: CAPTURED,
        withdrawnAt: null,
      }).basis,
    ).toBe("published_not_withdrawn");
  });

  it("rechaza una retirada anterior a la publicación", () => {
    expect(
      errorCodeOf(() =>
        computePublicAuditLunaEvidenceRetentionV1({
          clase: "acreditado_publicado",
          capturedAt: CAPTURED,
          publishedAt: "2027-01-10T09:00:00.000Z",
          withdrawnAt: "2027-01-10T08:59:59.999Z",
        }),
      ),
    ).toBe("withdrawal_before_publication");
  });

  it("valida la publicación aunque la retirada sea null", () => {
    expect(
      errorCodeOf(() =>
        computePublicAuditLunaEvidenceRetentionV1({
          clase: "candidato_publicado",
          capturedAt: CAPTURED,
          publishedAt: "no-es-fecha",
          withdrawnAt: null,
        }),
      ),
    ).toBe("invalid_instant");
  });

  it("no altera la entrada", () => {
    const input = {
      clase: "candidato_publicado" as const,
      capturedAt: CAPTURED,
      publishedAt: "2027-01-10T09:00:00.000Z",
      withdrawnAt: "2027-03-15T08:00:00.000Z",
    };
    const snapshot = JSON.stringify(input);
    computePublicAuditLunaEvidenceRetentionV1(input);
    expect(JSON.stringify(input)).toBe(snapshot);
  });
});
