import { describe, expect, it } from "vitest";
import { sha256HexV1 } from "./public-audit-luna-evidence-hash-v1.js";
import { PUBLIC_AUDIT_LUNA_MASKER_VERSION_V1 } from "./public-audit-luna-evidence-masking-v1.js";
import {
  PublicAuditLunaTransformationErrorV1,
  transformPublicAuditLunaEvidenceFragmentV1,
} from "./public-audit-luna-evidence-transformation-v1.js";

const TRANSFORMED_AT = "2026-12-21T10:00:00.000Z";

// Ejemplo ficticio del dictamen #13 §3.c.
const DICTAMEN_ORIGINAL =
  "Para obtener información sobre nuestras cookies publicitarias puede contactar con privacidad@example.com o llamar al 900 000 000.";
const DICTAMEN_REDACTED =
  "Para obtener información sobre nuestras cookies publicitarias puede contactar con [CORREO ENMASCARADO] o llamar al [TELÉFONO ENMASCARADO].";

describe("transformación de fragmentos de evidencia de Luna", () => {
  it("devuelve el fragmento enmascarado y los hashes del original y del enmascarado", () => {
    const result = transformPublicAuditLunaEvidenceFragmentV1({
      originalFragment: DICTAMEN_ORIGINAL,
      transformedAt: TRANSFORMED_AT,
    });
    expect(result.redactedFragment).toBe(DICTAMEN_REDACTED);
    expect(result.originalHash).toBe(sha256HexV1(DICTAMEN_ORIGINAL));
    expect(result.redactedHash).toBe(sha256HexV1(DICTAMEN_REDACTED));
    expect(result.originalHash).not.toBe(result.redactedHash);
  });

  it("registra los metadatos de transformación: versión del enmascarador, instante y omisiones", () => {
    const result = transformPublicAuditLunaEvidenceFragmentV1({
      originalFragment: DICTAMEN_ORIGINAL,
      transformedAt: TRANSFORMED_AT,
    });
    expect(result.transformation).toEqual({
      maskerVersion: PUBLIC_AUDIT_LUNA_MASKER_VERSION_V1,
      transformedAt: TRANSFORMED_AT,
      omissions: [
        { kind: "correo", placeholder: "[CORREO ENMASCARADO]", count: 1 },
        { kind: "telefono", placeholder: "[TELÉFONO ENMASCARADO]", count: 1 },
      ],
      urlUserinfoRemovals: 0,
    });
  });

  it("registra en los metadatos las URL a las que se eliminó userinfo, sin etiqueta (LV5d)", () => {
    const result = transformPublicAuditLunaEvidenceFragmentV1({
      originalFragment: "Enlace https://usuario:clave@example.com/politica y https://ana@ejemplo.es",
      transformedAt: TRANSFORMED_AT,
    });
    expect(result.redactedFragment).toBe("Enlace https://example.com/politica y https://ejemplo.es");
    expect(result.transformation.urlUserinfoRemovals).toBe(2);
    expect(result.transformation.omissions).toEqual([]);
  });

  it("la lista de omisiones solo incluye las categorías con al menos una omisión, en orden fijo", () => {
    const result = transformPublicAuditLunaEvidenceFragmentV1({
      originalFragment: "Llame al 612 345 678 o escriba a ana@ejemplo.es y a ana2@ejemplo.es",
      transformedAt: TRANSFORMED_AT,
    });
    expect(result.transformation.omissions).toEqual([
      { kind: "correo", placeholder: "[CORREO ENMASCARADO]", count: 2 },
      { kind: "telefono", placeholder: "[TELÉFONO ENMASCARADO]", count: 1 },
    ]);
  });

  it("registra el DNI y el NIE con contexto como categorías separadas con su etiqueta (LV5d, dictamen #15 §8.a)", () => {
    const result = transformPublicAuditLunaEvidenceFragmentV1({
      originalFragment: "DNI 12.345.678-Z y NIE X1234567L",
      transformedAt: TRANSFORMED_AT,
    });
    expect(result.redactedFragment).toBe("DNI [DNI ENMASCARADO] y NIE [NIE ENMASCARADO]");
    expect(result.transformation.omissions).toEqual([
      { kind: "dni", placeholder: "[DNI ENMASCARADO]", count: 1 },
      { kind: "nie", placeholder: "[NIE ENMASCARADO]", count: 1 },
    ]);
  });

  it("sin datos personales, no hay omisiones y el fragmento queda igual", () => {
    const result = transformPublicAuditLunaEvidenceFragmentV1({
      originalFragment: "Sin datos personales en este texto.",
      transformedAt: TRANSFORMED_AT,
    });
    expect(result.redactedFragment).toBe("Sin datos personales en este texto.");
    expect(result.transformation.omissions).toEqual([]);
    expect(result.redactedHash).toBe(result.originalHash);
  });

  it("no devuelve el original: la salida solo contiene el enmascarado y los hashes", () => {
    const result = transformPublicAuditLunaEvidenceFragmentV1({
      originalFragment: DICTAMEN_ORIGINAL,
      transformedAt: TRANSFORMED_AT,
    });
    const serialized = JSON.stringify(result);
    expect(serialized).not.toContain("privacidad@example.com");
    expect(serialized).not.toContain("900 000 000");
    expect(Object.keys(result).sort()).toEqual(["originalHash", "redactedFragment", "redactedHash", "transformation"]);
  });

  it("el hash del original permite comprobar la misma entrada sin conservar el texto", () => {
    const first = transformPublicAuditLunaEvidenceFragmentV1({
      originalFragment: DICTAMEN_ORIGINAL,
      transformedAt: TRANSFORMED_AT,
    });
    const second = transformPublicAuditLunaEvidenceFragmentV1({
      originalFragment: DICTAMEN_ORIGINAL,
      transformedAt: "2026-12-22T10:00:00.000Z",
    });
    expect(second.originalHash).toBe(first.originalHash);
    expect(second.redactedHash).toBe(first.redactedHash);
  });

  it("rechaza un instante de transformación no canónico", () => {
    let caught: unknown;
    try {
      transformPublicAuditLunaEvidenceFragmentV1({ originalFragment: "x", transformedAt: "ayer" });
    } catch (error) {
      caught = error;
    }
    expect(caught).toBeInstanceOf(PublicAuditLunaTransformationErrorV1);
    expect((caught as PublicAuditLunaTransformationErrorV1).code).toBe("invalid_instant");
  });

  it("propaga el error del enmascarador ante una entrada que no es texto", () => {
    expect(() =>
      transformPublicAuditLunaEvidenceFragmentV1({
        originalFragment: 612345678 as unknown as string,
        transformedAt: TRANSFORMED_AT,
      }),
    ).toThrow(TypeError);
  });
});
