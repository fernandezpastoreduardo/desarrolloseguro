import { cleanup, render } from "@testing-library/react";
import { createHash } from "node:crypto";
import { readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { PublicAuditReportView } from "./public-audit-report.js";
import {
  publicAuditReportFixture,
  publicAuditReportV2Fixture,
  type PublicAuditReportV2FixtureMode,
} from "./public-audit-report-test-fixture.js";

/**
 * Aceptación 11 de la spec de Luna (LV6): sin el dato de Luna en el informe publicado, ningún informe existente
 * cambia. El golden se generó desde la base anterior a LV6 (texto visible y huella del DOM de cada fixture) y esta
 * prueba exige igualdad exacta. Regenerar solo con una decisión de cambiar el informe: `DS_UPDATE_LUNA_GOLDEN=1`.
 */
const GOLDEN_PATH = join(dirname(new URL(import.meta.url).pathname), "luna-flag-off-golden.json");
const V2_MODES: PublicAuditReportV2FixtureMode[] = [
  "complete", "incomplete", "grave-cap", "critical-cap", "unknown-destination", "browser-state", "legitimate-interest",
];

type Golden = Record<string, { text: string; domSha256: string }>;

function snapshotOf(report: unknown): Golden[string] {
  const { container } = render(<PublicAuditReportView report={report} />);
  const text = (container.textContent ?? "").replace(/\s+/gu, " ").trim();
  const domSha256 = createHash("sha256").update(container.innerHTML).digest("hex");
  cleanup();
  return { text, domSha256 };
}

function currentSnapshots(): Golden {
  const result: Golden = {
    "v1-complete": snapshotOf(publicAuditReportFixture("complete")),
    "v1-incomplete": snapshotOf(publicAuditReportFixture("incomplete")),
  };
  for (const mode of V2_MODES) result[`v2-${mode}`] = snapshotOf(publicAuditReportV2Fixture(mode));
  return result;
}

describe("informe sin dato de Luna (aceptación 11)", () => {
  afterEach(cleanup);

  it("mantiene idéntico el texto visible y el DOM de cada fixture existente", () => {
    const current = currentSnapshots();
    if (process.env.DS_UPDATE_LUNA_GOLDEN === "1") writeFileSync(GOLDEN_PATH, `${JSON.stringify(current, null, 2)}\n`);
    const golden = JSON.parse(readFileSync(GOLDEN_PATH, "utf8")) as Golden;
    expect(Object.keys(current)).toEqual(Object.keys(golden));
    for (const key of Object.keys(golden)) {
      expect(current[key]?.text, `texto visible de ${key}`).toBe(golden[key]?.text);
      expect(current[key]?.domSha256, `DOM de ${key}`).toBe(golden[key]?.domSha256);
    }
  });
});
