/**
 * Recorrido integrado de «no aplica» en la etapa de consentimiento (spec `public-audit-v2-consent-not-applicable.md`,
 * secciones 3, 4 y 10.1, y decisión de 2026-12-21). Orden y evidencia por etapa:
 *   1. dos cargas previas a elegir → glue de consentimiento (`publishConsentStage`) → valor publicable;
 *   2. observación del navegador (con o sin paso de rechazo) → agregado (`assemblePublicAuditBaselineAggregateV2`);
 *   3. informe: estado de la etapa, observación esencial y etiqueta de la nota.
 *
 * Tres escenarios sintéticos de referencia:
 *   - sin cookies no exentas ni banner: «no aplica» y observación esencial completa, aunque no exista control de rechazo;
 *   - cookie de seguimiento sin banner: NO «no aplica»; la regla A sigue acreditada y la etapa exige el paso de rechazo;
 *   - banner con rechazo funcional: flujo normal, con el rechazo observado y la observación esencial completa.
 */
import { describe, expect, it } from "vitest";
import { randomUUID } from "node:crypto";
import { INTEGRATED_TRACKER_COOKIE_RECOGNIZER } from "./privacy-tracker-catalog.js";
import { assemblePublicAuditBaselineAggregateV2 } from "./public-audit-baseline-aggregate-v2.js";
import type { PublicAuditBaselineCaptureInputV2 } from "./public-audit-baseline-capture-bundle-v2.js";
import {
  cleanObservedLoad,
  cookie,
  FIXTURE_SITE,
  observationWith,
  observedBrowser,
  POLICY_READ_UNDECLARED_ONLY,
} from "./public-audit-v2-consent-stage-observation-fixtures.js";
import { rejectControlIn, publicationInputOf } from "./public-audit-v2-consent-stage-publication-fixtures.js";
import { publishConsentStage } from "./public-audit-v2-consent-stage-publication.js";
import { consentStageLoadOf } from "./public-audit-v2-consent-stage-loads.js";
import type { ConsentStageObservation } from "./public-audit-v2-consent-stage-observation-types.js";
import {
  annotateBrowserObservationWithRecognition,
  createDefaultPublicAuditTrackerCatalogV2,
} from "./public-audit-v2-tracker-recognition-annotator.js";

const T = "2026-12-23T10:00:05.000Z";
const SITE = "example.org";
const IDS = {
  analysisId: "123e4567-e89b-42d3-a456-426614174030",
  runId: "123e4567-e89b-42d3-a456-426614174031",
  requestId: "123e4567-e89b-42d3-a456-426614174032",
};
const CATALOG = createDefaultPublicAuditTrackerCatalogV2();

/** Captura de red completa y cabeceras completas: el resultado depende solo de la etapa de consentimiento y del navegador. */
function networkCapture(): PublicAuditBaselineCaptureInputV2 {
  return {
    ...IDS, requestedHostname: SITE, observedAt: T,
    dns: { state: "observed", evidence: { aRecordCount: 2, aaaaRecordCount: 1, addressClass: "all_public" } },
    tls: { state: "observed", evidence: { protocol: "TLSv1.3", certificate: "valid", hostnameMatch: "match" } },
    http: { state: "observed", evidence: { statusCode: 200, redirect: null } },
    headers: { state: "observed", evidence: { hsts: true, nosniff: true, frameProtection: true, referrerPolicy: true, csp: true } },
  };
}

/** Observación del navegador antes de elegir, ya anotada con el catálogo, como la entrega el procesador. */
function browserBeforeChoice(cookieNames: readonly string[]) {
  return annotateBrowserObservationWithRecognition({
    observedAt: T,
    pageLoad: "complete",
    cookies: cookieNames.map((name) => ({ name, domain: SITE, secure: true, httpOnly: false, sameSite: "lax", session: true, setBy: "unknown" })),
    webStorage: [],
    thirdPartyRequests: [],
  }, SITE, CATALOG);
}

/** Lectura del navegador tras un rechazo aplicado, sin datos nuevos. */
const BROWSER_AFTER_REJECT = { cookies: [], webStorage: [], thirdPartyRequests: [], browserLoadComplete: true, observedAt: T };

/** Glue de consentimiento sobre las dos cargas, con el mismo catálogo que usa el procesador en producción. */
function publishStage(observation: ConsentStageObservation) {
  return publishConsentStage(publicationInputOf(observation), INTEGRATED_TRACKER_COOKIE_RECOGNIZER);
}

function assemble(capture: PublicAuditBaselineCaptureInputV2, consentStage: ReturnType<typeof publishStage>["consentStage"]) {
  return assemblePublicAuditBaselineAggregateV2({
    capture, reportId: randomUUID(), startedAt: "2026-12-23T10:00:00.000Z",
    completedAt: "2026-12-23T10:00:10.000Z", createId: randomUUID, consentStage,
  });
}

describe("recorrido «no aplica»: sin cookies no exentas ni banner (sitio de prueba)", () => {
  it("publica «no aplica» con dos cargas limpias y la observación esencial queda completa sin paso de rechazo", () => {
    // Modal informativa sin controles de consentimiento: dos cargas limpias, sin cookies ni claves.
    const published = publishStage(observationWith(POLICY_READ_UNDECLARED_ONLY));
    expect(published.consentStage).toEqual({ status: "not_applicable", motive: "no_unexempt_cookies_two_loads" });

    // El paso de rechazo no encuentra control: `browserAfterReject` no existe y no debe impedir la observación esencial.
    const { run, report } = assemble({ ...networkCapture(), browser: browserBeforeChoice([]) }, published.consentStage);

    expect(run).toMatchObject({ status: "complete" });
    expect(run.coverage).toMatchObject({
      essentialObservationStatus: "complete",
      unobserved: [{ controlId: "DS-CAPTURE-01", stage: "capture", causeCode: "capture_observation_incomplete" }],
    });
    expect(run.stages.find(({ stage }) => stage === "consent")).toEqual({ stage: "consent", state: "complete" });
    expect(report).toMatchObject({
      status: "complete",
      consentStage: { status: "not_applicable", motive: "no_unexempt_cookies_two_loads" },
      score: { state: "scored" },
      coverage: { essentialObservationStatus: "complete" },
    });
    expect(report.findings.filter(({ classification }) => classification === "legal")).toEqual([]);
  });

  it("grumphya-like: solo peticiones bloqueadas por la puerta no impiden «no aplica» ni la observación esencial completa (spec 21, criterio 6)", () => {
    // Tres peticiones bloqueadas cuentan en discardedEntries, pero ninguna cookie ni clave quedó sin leer.
    const browser = observedBrowser({ discardedEntries: 3, unreadEntries: 0 });
    const load = cleanObservedLoad({ browser, storageReadComplete: consentStageLoadOf(browser).storageReadComplete });
    expect(load.storageReadComplete).toBe(true);

    const published = publishStage(observationWith(POLICY_READ_UNDECLARED_ONLY, [load, load]));
    expect(published.consentStage).toEqual({ status: "not_applicable", motive: "no_unexempt_cookies_two_loads" });

    const { run, report } = assemble({ ...networkCapture(), browser: browserBeforeChoice([]) }, published.consentStage);
    expect(run.coverage).toMatchObject({
      essentialObservationStatus: "complete",
      unobserved: [{ controlId: "DS-CAPTURE-01", stage: "capture", causeCode: "capture_observation_incomplete" }],
    });
    expect(report).toMatchObject({ consentStage: { status: "not_applicable" }, coverage: { essentialObservationStatus: "complete" } });
  });

  it("con un rechazo observado también publica «no aplica» sin cambiar la observación esencial", () => {
    const published = publishStage(observationWith(POLICY_READ_UNDECLARED_ONLY));
    const { run } = assemble({
      ...networkCapture(), browser: browserBeforeChoice([]), browserAfterReject: BROWSER_AFTER_REJECT,
    }, published.consentStage);

    expect(run.coverage.essentialObservationStatus).toBe("complete");
    expect(run.consentStates.rejected).toBe("observed");
  });
});

describe("recorrido: cookie de seguimiento sin banner (no «no aplica»)", () => {
  it("mantiene la infracción de la regla A y exige el paso de rechazo para la observación esencial", () => {
    // Cookie de analítica de un proveedor reconocido en las dos cargas, sin ningún control de consentimiento.
    const observation = observationWith(POLICY_READ_UNDECLARED_ONLY, [
      cleanObservedLoad({ browser: observedBrowser({ cookies: [cookie("_ga", FIXTURE_SITE)] }) }),
      cleanObservedLoad({ browser: observedBrowser({ cookies: [cookie("_ga", FIXTURE_SITE)] }) }),
    ]);
    const published = publishStage(observation);
    expect(published.consentStage.status).toBe("applicable");
    expect(published.consentStage.status).not.toBe("not_applicable");

    const { run, report } = assemble({ ...networkCapture(), browser: browserBeforeChoice(["_ga"]) }, published.consentStage);

    expect(report.consentStage).toMatchObject({ status: "applicable" });
    const legal = report.findings.filter(({ classification }) => classification === "legal");
    expect(legal).toHaveLength(1);
    expect(legal[0]).toMatchObject({ findingCode: "tracking_storage_before_choice", status: "accredited" });
    expect(run.coverage.essentialObservationStatus).toBe("incomplete");
    expect(run.stages.find(({ stage }) => stage === "consent")).toEqual({
      stage: "consent", state: "incomplete", causeCode: "capture_observation_incomplete",
    });
    expect(report.score).toMatchObject({ state: "not_evaluable", reasonCodes: ["essential_observation_incomplete"] });
  });
});

describe("recorrido: banner con rechazo funcional", () => {
  it("publica el flujo normal con el control localizado y completa la observación con el rechazo aplicado", () => {
    const observation = observationWith(POLICY_READ_UNDECLARED_ONLY, [
      cleanObservedLoad({ controlNodes: [rejectControlIn("cmp-a")] }),
      cleanObservedLoad({ controlNodes: [rejectControlIn("cmp-a")] }),
    ]);
    const published = publishStage(observation);
    expect(published.consentStage).toEqual({ status: "applicable", motive: "consent_control_located" });

    const { run, report } = assemble({
      ...networkCapture(), browser: browserBeforeChoice([]), browserAfterReject: BROWSER_AFTER_REJECT,
    }, published.consentStage);

    expect(run.coverage.essentialObservationStatus).toBe("complete");
    expect(run.consentStates.rejected).toBe("observed");
    expect(report.consentStage).toEqual({ status: "applicable", motive: "consent_control_located" });
  });
});
