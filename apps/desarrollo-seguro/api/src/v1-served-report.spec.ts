import { describe, expect, it, vi } from "vitest";
import { PublicScanService } from "./public-scan/public-scan.service.js";

/**
 * Snapshot de los informes V1 (/app/): lo que sirve `reports/:id` no debe cambiar sin una decisión jurídica registrada.
 * Actualizado por AMT-V1 (dictamen 38): la salida V1 ya no sirve cuantía, clasificación de infracción ni los artículos
 * sancionadores (38.4.g, 39.1.c, 43.1). Los demás campos siguen siendo los de origin/main.
 */
const REPORT_ID = "8d140e17-68d6-489a-b451-7e87408187ae";

function v1StoredReport() {
  return {
    id: REPORT_ID,
    hostname: "example.com",
    profileVersion: "domain-v5",
    scannerVersion: "domain-v5-network-adapter-2",
    vantage: "same_vps",
    trigger: "scheduled",
    startedAt: new Date("2026-11-03T10:00:00.000Z"),
    completedAt: new Date("2026-11-03T10:01:00.000Z"),
    expiresAt: new Date("2030-01-01T00:00:00.000Z"),
    verdict: "inconclusive",
    scope: ["/"],
    processorTransparencyAssessment: null,
    publicPolicyTransparencyAssessment: null,
    checks: [
      {
        controlId: "DS-HDR-01",
        status: "unknown",
        required: true,
        severity: "high",
        observedAt: new Date("2026-11-03T10:00:30.000Z"),
        targetPath: "/",
        method: "GET",
        summary: "Comprobación DS-HDR-01: unknown.",
        limitation: "Resultado limitado al perfil domain-v5.",
      },
    ],
    legalCookieFindings: [
      {
        ruleId: "lssi-cookie-no-prior-consent-v1",
        ruleVersion: "1.0.0",
        status: "accredited",
        title: "Cookies no exentas instaladas antes de la elección",
        description: "Instalación de cookies antes de una elección del usuario.",
        jurisdiction: "ES",
        articles: ["22.2", "38.4.g", "39.1.c", "43.1"].map((article) => ({
          law: "LSSI",
          article,
          url: "https://www.boe.es/buscar/act.php?id=BOE-A-2002-13758",
        })),
        infringementClass: "minor",
        sanction: { type: "statutory_maximum", currency: "EUR", maximum: 30000 },
        authority: "Agencia Española de Protección de Datos",
        evidence: [{
          flow: "initial",
          phase: "before_choice",
          capturedAtMs: 1,
          cookieName: "_ga",
          cookieDomain: "example.com",
          provider: "Analítica",
          purpose: "Medición",
          attributionRuleId: "rule-1",
          correlatedRequestHosts: ["example.com"],
        }],
        evidenceComplete: true,
      },
    ],
  };
}

describe("informes V1 (/app/) sin cuantías ni artículos sancionadores (dictamen 38)", () => {
  it("sirve reports/:id según el snapshot V1 sin sanciones", async () => {
    vi.useFakeTimers({ now: new Date("2026-11-03T10:30:00.000Z") });
    try {
      const service = new PublicScanService({
        scanStore: {
          readPublicDomainSnapshot: vi.fn(),
          readPublicReport: vi.fn().mockResolvedValue(v1StoredReport()),
        },
      });
      const result = await service.getReport(REPORT_ID);
      expect(JSON.stringify(result, null, 2)).toMatchFileSnapshot("./v1-served-report.snapshot.json");
    } finally {
      vi.useRealTimers();
    }
  });
});
