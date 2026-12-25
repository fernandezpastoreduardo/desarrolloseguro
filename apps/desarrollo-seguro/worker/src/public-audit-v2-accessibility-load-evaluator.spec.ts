import { describe, expect, it } from "vitest";
import {
  PUBLIC_AUDIT_ACCESSIBILITY_CHECK_CODES_V1,
  parsePublicAuditAccessibilityLoadResultV1,
} from "@desarrolloseguro/core";
import {
  evaluateAccessibilityLoadV1,
  type AccessibilityLoadContextV1,
  type AccessibilityPageSnapshotV1,
} from "./public-audit-v2-accessibility-load-evaluator.js";
import type { PublicAuditAccessibilityElementV1 } from "./public-audit-v2-accessibility-check-input.js";

const CONTEXT: AccessibilityLoadContextV1 = {
  profile: "desktop",
  loadNumber: 1,
  requestedUrl: "https://example.test/",
  finalUrl: "https://example.test/",
  measuredAt: "2026-12-24T10:00:00.000Z",
  browser: { name: "Chromium", version: "1" },
  viewport: { width: 1440, height: 900 },
  consentState: "not_interacted",
};

function el(
  tag: string,
  attributes: Record<string, string>,
  accessibleName: string | null,
  nameSource: PublicAuditAccessibilityElementV1["nameSource"],
  hidden = false,
  position = 0,
): PublicAuditAccessibilityElementV1 {
  return { tag, position, attributes, hidden, accessibleName, nameSource };
}

const CLEAN: AccessibilityPageSnapshotV1 = {
  observation: { status: "observed" },
  htmlLang: "es",
  title: "Inicio",
  elements: [
    el("meta", { name: "viewport", content: "width=device-width" }, null, "none", false, 0),
    el("img", { alt: "Logotipo" }, "Logotipo", "alt", false, 1),
    el("img", { alt: "" }, null, "none", false, 2),
    el("input", { type: "text", id: "nombre" }, "Nombre", "label", false, 3),
    el("input", { type: "text", "aria-labelledby": "x" }, "Correo", "aria-labelledby", false, 4),
    el("input", { type: "text" }, null, "none", true, 5),
    el("a", { href: "/contacto" }, "Contacto", "content", false, 6),
    el("button", {}, "Buscar", "content", false, 7),
    el("a", { href: "/icono", "aria-label": "Inicio" }, "Inicio", "aria-label", false, 8),
  ],
};

describe("evaluateAccessibilityLoadV1", () => {
  it("devuelve un resultado por comprobación, válido para el parser del contrato", () => {
    const results = evaluateAccessibilityLoadV1(CLEAN, CONTEXT, PUBLIC_AUDIT_ACCESSIBILITY_CHECK_CODES_V1);
    expect(results).toHaveLength(6);
    for (const result of results) {
      expect(result.state).toBe("evaluated_pass");
      expect(() => parsePublicAuditAccessibilityLoadResultV1(result)).not.toThrow();
    }
  });

  it("una imagen sin atributo alt produce incidencia con su recuento y su candidato", () => {
    const snapshot: AccessibilityPageSnapshotV1 = {
      ...CLEAN,
      elements: [...CLEAN.elements, el("img", { src: "/foto.jpg" }, null, "none", false, 9)],
    };
    const image = evaluateAccessibilityLoadV1(snapshot, CONTEXT, ["image_text_alternative_missing"])[0];
    expect(image?.state).toBe("evaluated_issue");
    expect(image?.evidence.candidates).toHaveLength(1);
  });

  it("una página bloqueada deja todas las comprobaciones en not_evaluable, nunca en evaluated_pass", () => {
    const blocked: AccessibilityPageSnapshotV1 = {
      observation: { status: "blocked", reasonCode: "server_error" },
      htmlLang: null,
      title: null,
      elements: [],
    };
    const results = evaluateAccessibilityLoadV1(blocked, CONTEXT, PUBLIC_AUDIT_ACCESSIBILITY_CHECK_CODES_V1);
    expect(results.map((result) => result.state)).toEqual(Array(6).fill("not_evaluable"));
    expect(results.every((result) => result.reasonCode === "server_error")).toBe(true);
  });

  it("la evidencia lleva perfil, número de carga y código de la regla, sin valores de página", () => {
    const [language] = evaluateAccessibilityLoadV1(CLEAN, { ...CONTEXT, loadNumber: 2 }, ["language_not_declared"]);
    expect(language?.evidence).toMatchObject({ ruleCode: "language_not_declared", profile: "desktop", loadNumber: 2 });
  });
});
