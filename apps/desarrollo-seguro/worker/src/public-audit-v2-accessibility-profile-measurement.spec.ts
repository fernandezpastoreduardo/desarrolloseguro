import { describe, expect, it } from "vitest";
import { PUBLIC_AUDIT_ACCESSIBILITY_CHECK_CODES_V1, type PublicAuditAccessibilityCheckCodeV1 } from "@desarrolloseguro/core";
import {
  measureAccessibilityProfileV1,
  type AccessibilityLoadRunnerV1,
} from "./public-audit-v2-accessibility-profile-measurement.js";
import {
  candidate,
  loadResultFixture,
  type ConfirmationFixtureOverrides,
} from "./public-audit-v2-accessibility-confirmation-fixtures.js";

const OBSERVED_AT = "2026-12-24T10:00:00.000Z";
const TARGET = "https://example.test/";
const ALL = PUBLIC_AUDIT_ACCESSIBILITY_CHECK_CODES_V1;

/** Carga sintética: cada comprobación en un estado, o `issue` para incidencia con un candidato. */
function load(
  profile: "mobile" | "desktop",
  loadNumber: 1 | 2 | 3,
  states: ConfirmationFixtureOverrides = {},
  codes: readonly PublicAuditAccessibilityCheckCodeV1[] = ALL,
) {
  return codes.map((code) => loadResultFixture(profile, loadNumber, code, states[code] ?? "evaluated_pass"));
}

function runnerFrom(script: Record<number, () => ReturnType<typeof load>>, calls: Array<readonly string[]>): AccessibilityLoadRunnerV1 {
  return async (_profile, loadNumber, codes) => {
    calls.push(codes);
    const produce = script[loadNumber];
    if (produce === undefined) throw new Error("unexpected_load");
    return produce().filter((result) => codes.includes(result.evidence.ruleCode));
  };
}

describe("measureAccessibilityProfileV1", () => {
  it("dos cargas limpias dan una fila medida sin tercera carga", async () => {
    const calls: string[][] = [];
    const runner = runnerFrom({ 1: () => load("desktop", 1), 2: () => load("desktop", 2) }, calls);
    const result = await measureAccessibilityProfileV1({ profile: "desktop", targetUrl: TARGET, observedAt: OBSERVED_AT, runLoad: runner });
    expect(result.row.status).toBe("measured");
    expect(result.row.noIssuesPublished).toBe(true);
    expect(calls).toHaveLength(2);
  });

  it("una incidencia en una sola carga pide la tercera solo para esa comprobación", async () => {
    const calls: string[][] = [];
    const runner = runnerFrom(
      {
        1: () => load("mobile", 1, { image_text_alternative_missing: { issue: [candidate("img", ["src"])] } }),
        2: () => load("mobile", 2),
        3: () => load("mobile", 3, {}, ["image_text_alternative_missing"]),
      },
      calls,
    );
    await measureAccessibilityProfileV1({ profile: "mobile", targetUrl: TARGET, observedAt: OBSERVED_AT, runLoad: runner });
    expect(calls[2]).toEqual(["image_text_alternative_missing"]);
  });

  it("un error de carga nunca se propaga: el perfil queda not_measured_failed", async () => {
    const runner: AccessibilityLoadRunnerV1 = async (_profile, loadNumber) => {
      if (loadNumber === 2) throw new Error("browser_crashed https://secreto.example/?token=1");
      return load("desktop", 1);
    };
    const result = await measureAccessibilityProfileV1({ profile: "desktop", targetUrl: TARGET, observedAt: OBSERVED_AT, runLoad: runner });
    expect(result.row.status).toBe("not_measured_failed");
    expect(result.row.noIssuesPublished).toBe(false);
    expect(JSON.stringify(result)).not.toContain("secreto");
  });

  it("una comprobación no evaluable no hace fallar la medición", async () => {
    const runner = runnerFrom(
      { 1: () => load("desktop", 1, { language_not_declared: "not_evaluable" }), 2: () => load("desktop", 2, { language_not_declared: "not_evaluable" }) },
      [],
    );
    const result = await measureAccessibilityProfileV1({ profile: "desktop", targetUrl: TARGET, observedAt: OBSERVED_AT, runLoad: runner });
    expect(result.row.status).toBe("measured");
    expect(result.row.noIssuesPublished).toBe(false);
  });
});
