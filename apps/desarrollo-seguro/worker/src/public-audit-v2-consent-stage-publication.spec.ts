import { describe, expect, it } from "vitest";
import {
  cleanObservedLoad,
  completeSnapshot,
  failedBrowser,
  observedBrowser,
  POLICY_READ_UNDECLARED_ONLY,
  observationWith,
} from "./public-audit-v2-consent-stage-observation-fixtures.js";
import {
  ambiguousControl,
  configureControlIn,
  publicationInputOf,
  rejectControlIn,
} from "./public-audit-v2-consent-stage-publication-fixtures.js";
import { publishConsentStage } from "./public-audit-v2-consent-stage-publication.js";
import type { ConsentStagePublicationInput } from "./public-audit-v2-consent-stage-publication-types.js";
import { INTEGRATED_TRACKER_COOKIE_RECOGNIZER } from "./privacy-tracker-catalog.js";

const publish = (input: Parameters<typeof publishConsentStage>[0]) =>
  publishConsentStage(input, INTEGRATED_TRACKER_COOKIE_RECOGNIZER);

const NOT_LOCATED = { state: "not_located" } as const;
const PROBE_COOKIE_NAME = "zz_probe_cookie_nombre";

describe("glue de la etapa de consentimiento (T2b-4): módulo", () => {
  it("publica no aplica con diagnóstico vacío cuando no hay cookies no exentas ni controles", () => {
    const result = publish(publicationInputOf(observationWith(POLICY_READ_UNDECLARED_ONLY)));
    expect(result).toMatchObject({
      consentStage: { status: "not_applicable", motive: "no_unexempt_cookies_two_loads" },
      diagnostic: null,
    });
  });

  it("publica aplicable cuando hay un control de consentimiento con contexto", () => {
    const load = cleanObservedLoad({ controlNodes: [rejectControlIn()] });
    const result = publish(publicationInputOf(observationWith(NOT_LOCATED, [load, cleanObservedLoad()])));
    expect(result.consentStage).toEqual({ status: "applicable", motive: "consent_control_located" });
    expect(result.diagnostic).toBeNull();
  });

  it("publica indeterminado por ambiguo sin corroborar, sin diagnóstico de fallo", () => {
    const load = cleanObservedLoad({ controlNodes: [ambiguousControl()] });
    const result = publish(publicationInputOf(observationWith(NOT_LOCATED, [load, cleanObservedLoad()])));
    expect(result).toMatchObject({
      consentStage: { status: "indeterminate", motive: "ambiguous_consent_control" },
      diagnostic: null,
    });
  });

  it("publica observation_failed con el código de fallo de la observación en el diagnóstico de la etapa", () => {
    const load = cleanObservedLoad({ browser: failedBrowser("navigation_timeout") });
    const result = publish(publicationInputOf(observationWith(NOT_LOCATED, [load, cleanObservedLoad()])));
    expect(result).toMatchObject({
      consentStage: { status: "indeterminate", motive: "observation_failed" },
      diagnostic: { stage: "stage", code: "navigation_timeout" },
    });
  });

  it("publica observation_failed con diagnóstico observation_read_failed cuando falta el snapshot del documento", () => {
    const load = cleanObservedLoad({ snapshot: undefined });
    const result = publish(publicationInputOf(observationWith(NOT_LOCATED, [load, cleanObservedLoad()])));
    expect(result.consentStage).toEqual({ status: "indeterminate", motive: "observation_failed" });
    expect(result.diagnostic).toEqual({ stage: "stage", code: "observation_read_failed" });
  });

  it("publica observation_failed con diagnóstico de truncado cuando el snapshot se truncó", () => {
    const load = cleanObservedLoad({ snapshot: completeSnapshot("dom") });
    const result = publish(publicationInputOf(observationWith(NOT_LOCATED, [load, cleanObservedLoad()])));
    expect(result.consentStage).toEqual({ status: "indeterminate", motive: "observation_truncated" });
    expect(result.diagnostic).toEqual({ stage: "stage", code: "dom" });
  });

  it("un error del adaptador se publica como observation_failed con diagnóstico de la etapa adapter", () => {
    const load = cleanObservedLoad({ browser: { ...failedBrowser("navigation_failed"), failureCode: null } });
    const result = publish(publicationInputOf(observationWith(NOT_LOCATED, [load, cleanObservedLoad()])));
    expect(result).toMatchObject({
      consentStage: { status: "indeterminate", motive: "observation_failed" },
      diagnostic: { stage: "adapter", code: "consent_stage_load_failed_without_failure_code" },
    });
  });

  it("una observación con datos y sin marca de página se publica como fallo de adapter", () => {
    const load = cleanObservedLoad({ browser: observedBrowser({ pageLoad: null }) });
    const result = publish(publicationInputOf(observationWith(NOT_LOCATED, [load, cleanObservedLoad()])));
    expect(result.consentStage).toEqual({ status: "indeterminate", motive: "observation_failed" });
    expect(result.diagnostic).toEqual({ stage: "adapter", code: "consent_stage_load_observed_without_page_load" });
  });

  it("una entrada con otro número de cargas falla en la etapa input", () => {
    const observation = observationWith(NOT_LOCATED);
    const input = { ...publicationInputOf(observation), loads: [observation.loads[0]] } as unknown as ConsentStagePublicationInput;
    expect(publish(input)).toMatchObject({
      consentStage: { status: "indeterminate", motive: "observation_failed" },
      diagnostic: { stage: "input", code: "consent_stage_input_invalid" },
    });
  });

  it("un estado de política desconocido falla en la etapa input", () => {
    const input = {
      ...publicationInputOf(observationWith(NOT_LOCATED)),
      cookiePolicy: { state: "inventado" },
    } as unknown as ConsentStagePublicationInput;
    expect(publish(input).diagnostic).toEqual({ stage: "input", code: "consent_stage_input_invalid" });
  });

  it("un nodo de control malformado falla en la etapa corroboration con código inesperado", () => {
    const load = cleanObservedLoad({ controlNodes: [null as unknown as never] });
    const result = publish(publicationInputOf(observationWith(NOT_LOCATED, [load, cleanObservedLoad()])));
    expect(result).toMatchObject({
      consentStage: { status: "indeterminate", motive: "observation_failed" },
      diagnostic: { stage: "corroboration", code: "unexpected_error" },
    });
  });

  it("un error inesperado de la política no copia su mensaje al diagnóstico", () => {
    const policy = {
      state: "read" as const,
      declarationOf: () => {
        throw new Error(`fallo con ${PROBE_COOKIE_NAME}`);
      },
    };
    const load = cleanObservedLoad({ browser: observedBrowser({ cookies: [{ name: PROBE_COOKIE_NAME, domain: "www.ejemplo-consentimiento.test", secure: true, httpOnly: false, sameSite: "lax", session: true, setBy: "unknown" }] }) });
    const result = publish(publicationInputOf(observationWith(policy, [load, cleanObservedLoad()])));
    expect(result.diagnostic).toEqual({ stage: "adapter", code: "unexpected_error" });
    expect(JSON.stringify(result)).not.toContain(PROBE_COOKIE_NAME);
  });

  it("la corroboración de cada carga es independiente", () => {
    const corroborated = cleanObservedLoad({ controlNodes: [ambiguousControl("cmp-a"), configureControlIn("cmp-a")] });
    const alone = cleanObservedLoad({ controlNodes: [ambiguousControl("cmp-b")] });
    const result = publish(publicationInputOf(observationWith(NOT_LOCATED, [corroborated, alone])));
    expect(result.consentStage).toEqual({ status: "applicable", motive: "consent_control_located" });
  });
});
