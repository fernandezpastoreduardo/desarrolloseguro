import { randomUUID } from "node:crypto";
import { describe, expect, it } from "vitest";
import {
  PUBLISHED_CONSENT_STAGE_MOTIVES_V2,
  PUBLISHED_CONSENT_STAGE_STATUSES_V2,
  type PublicAuditPublishedConsentStageV2,
} from "@desarrolloseguro/core/public-audit-published-consent-stage-v2";
import { assemblePublicAuditBaselineAggregateV2 } from "./public-audit-baseline-aggregate-v2.js";
import type { PublicAuditBaselineCaptureInputV2 } from "./public-audit-baseline-capture-bundle-v2.js";
import {
  annotateAfterRejectWithRecognition,
  annotateBrowserObservationWithRecognition,
  createDefaultPublicAuditTrackerCatalogV2,
} from "./public-audit-v2-tracker-recognition-annotator.js";

/*
 * La clase entera de `report_validation_failed` por huecos de la observación: ninguna combinación de fuentes sin medir,
 * etapa de consentimiento, causa de captura y peticiones de terceros aún en vuelo puede hacer fallar el ensamblado, y
 * ninguna observación esencial incompleta puede quedar sin declarar su hueco.
 */

const T = "2026-12-15T10:00:05.000Z";
const CATALOG = createDefaultPublicAuditTrackerCatalogV2();
const SOURCES = ["dns", "tls", "http", "headers"] as const;

const OBSERVED: Pick<PublicAuditBaselineCaptureInputV2, (typeof SOURCES)[number]> = {
  dns: { state: "observed", evidence: { aRecordCount: 2, aaaaRecordCount: 1, addressClass: "all_public" } },
  tls: { state: "observed", evidence: { protocol: "TLSv1.3", certificate: "valid", hostnameMatch: "match" } },
  http: { state: "observed", evidence: { statusCode: 200, redirect: null } },
  headers: { state: "observed", evidence: { hsts: true, nosniff: true, frameProtection: true, referrerPolicy: true, csp: false } },
};
const UNMEASURED = {
  dns: "dns_metadata_unavailable",
  tls: "tls_metadata_unavailable",
  http: "http_metadata_unavailable",
  headers: "headers_redirect_response_not_attributable",
} as const;

type Load = "complete" | "incomplete";

/** Hechos del navegador con una petición de terceros todavía sin respuesta cuando se lee la lista. */
function browserFacts(pageLoad: Load, inFlight: boolean) {
  return {
    observedAt: T, pageLoad, cookies: [], webStorage: [],
    thirdPartyRequests: inFlight
      ? [{ hostname: "cdn.example.net", resourceType: "fetch", statusCode: null, outcome: "pending" as const, hasIdentifierParam: false }]
      : [],
  };
}

function capture(unmeasured: readonly (typeof SOURCES)[number][], extra: Partial<PublicAuditBaselineCaptureInputV2> = {}) {
  const sources = Object.fromEntries(SOURCES.map((source) => [source,
    unmeasured.includes(source) ? { state: "unavailable", cause: UNMEASURED[source] } : OBSERVED[source]]));
  return {
    analysisId: "123e4567-e89b-42d3-a456-426614174030",
    runId: "123e4567-e89b-42d3-a456-426614174031",
    requestId: "123e4567-e89b-42d3-a456-426614174032",
    requestedHostname: "example.org", observedAt: T,
    ...sources, ...extra,
  } as PublicAuditBaselineCaptureInputV2;
}

function aggregate(
  input: PublicAuditBaselineCaptureInputV2,
  consentStage?: PublicAuditPublishedConsentStageV2,
  captureCauseCode?: "capture_observation_incomplete" | "capture_timeout",
) {
  return assemblePublicAuditBaselineAggregateV2({
    capture: input, reportId: randomUUID(), startedAt: "2026-12-15T10:00:00.000Z",
    completedAt: "2026-12-15T10:00:10.000Z", createId: randomUUID,
    ...(consentStage === undefined ? {} : { consentStage }),
    ...(captureCauseCode === undefined ? {} : { captureCauseCode }),
  });
}

describe("ensamblado V2 con peticiones de terceros en vuelo tras la carga", () => {
  it("assembles when a request started after a complete load is still in flight before the choice", () => {
    const browser = annotateBrowserObservationWithRecognition(browserFacts("complete", true), "example.org", CATALOG);

    const { captureFacts } = aggregate(capture([], { browser }));

    expect(captureFacts.branches[0]!.phases[0]).toMatchObject({
      browserLoadComplete: false, thirdPartyRequests: [expect.objectContaining({ outcome: "pending" })],
    });
  });

  it("assembles when the request still in flight is one fired after the reject click", () => {
    const browser = annotateBrowserObservationWithRecognition(browserFacts("complete", false), "example.org", CATALOG);
    const browserAfterReject = {
      ...annotateAfterRejectWithRecognition(
        { status: "applied", ...browserFacts("complete", true), pendingRequestCount: 0 } as never, "example.org", CATALOG),
      observedAt: T,
    };

    const { captureFacts } = aggregate(capture([], { browser, browserAfterReject }));

    expect(captureFacts.branches[0]!.phases[1]).toMatchObject({ browserLoadComplete: false });
  });

  it("keeps a complete load as complete when nothing is in flight", () => {
    const browser = annotateBrowserObservationWithRecognition(browserFacts("complete", false), "example.org", CATALOG);

    const { captureFacts } = aggregate(capture([], { browser }));

    expect(captureFacts.branches[0]!.phases[0]).toMatchObject({ browserLoadComplete: true });
  });
});

describe("ensamblado V2 con cualquier combinación de huecos (exhaustivo)", () => {
  const unmeasuredSets = Array.from({ length: 16 }, (_, mask) => SOURCES.filter((_source, bit) => (mask & (1 << bit)) !== 0));
  const allConsents: PublicAuditPublishedConsentStageV2[] = PUBLISHED_CONSENT_STAGE_STATUSES_V2.flatMap((status) =>
    PUBLISHED_CONSENT_STAGE_MOTIVES_V2.flatMap((motive): PublicAuditPublishedConsentStageV2[] => motive !== "third_party_unresponsive" ? [{ status, motive }]
      // El contrato solo admite este motivo como «no concluyente» y con sus hosts.
      : status === "indeterminate" ? [{ status, motive, unresponsiveThirdParties: ["cdn.tercero.example"] }] : []));
  // El barrido cruzado usa un motivo por estado y el único que cambia la causa; el resto va en su propia prueba.
  const consents = [undefined, ...PUBLISHED_CONSENT_STAGE_STATUSES_V2.map((status) =>
    ({ status, motive: "cookie_policy_not_located" as const })),
  { status: "indeterminate" as const, motive: "observation_failed" as const }];
  const causes = [undefined, "capture_observation_incomplete", "capture_timeout"] as const;
  const browsers = ["ausente", "solo_antes", "antes_y_rechazo"] as const;
  const loads = [["complete", false], ["complete", true], ["incomplete", false], ["incomplete", true]] as const;

  it("declares a gap for every published consent status and motive left incomplete", { timeout: 120_000 }, () => {
    for (const unmeasured of [[], ["headers"]] as const) {
      for (const consent of allConsents) {
        const { run } = aggregate(capture(unmeasured), consent);
        const { essentialObservationStatus, unobserved } = run.coverage;
        expect(essentialObservationStatus === "complete" || unobserved.length > 0, `${consent.status}/${consent.motive}`).toBe(true);
      }
    }
  });

  it.each(unmeasuredSets.map((set) => [set.join("+") || "todo medido", set] as const))(
    "never throws and never leaves an incomplete essential observation without a declared gap: %s",
    { timeout: 300_000 },
    (_label, unmeasured) => {
      const problems: string[] = [];
      // Sin ninguna fuente medida no hay checkpoint inicial: el procesador no adjunta entonces hechos de navegador.
      const available = unmeasured.length === SOURCES.length ? (["ausente"] as const) : browsers;
      for (const browserShape of available) {
        for (const [pageLoad, inFlight] of browserShape === "ausente" ? loads.slice(0, 1) : loads) {
          const facts = browserFacts(pageLoad, inFlight);
          const annotated = annotateBrowserObservationWithRecognition(facts, "example.org", CATALOG);
          const extra = browserShape === "ausente" ? {}
            : browserShape === "solo_antes" ? { browser: annotated }
              : { browser: annotated, browserAfterReject: { ...annotated, observedAt: T } };
          const input = capture(unmeasured, extra);
          for (const consent of consents) {
            for (const cause of causes) {
              const label = `${browserShape} ${pageLoad} inFlight=${inFlight} ${consent?.status}/${consent?.motive} ${cause}`;
              try {
                const { run, report } = aggregate(input, consent, cause);
                for (const coverage of [run.coverage, report.coverage]) {
                  if (coverage.essentialObservationStatus !== "complete" && coverage.unobserved.length === 0) {
                    problems.push(`sin hueco declarado: ${label}`);
                  }
                }
              } catch (error) {
                problems.push(`${(error as Error).message}: ${label}`);
              }
            }
          }
        }
      }
      expect(problems.slice(0, 5)).toEqual([]);
      expect(problems).toHaveLength(0);
    },
  );
});
