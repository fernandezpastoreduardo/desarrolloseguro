import type { PublicAuditPublishedBeforeChoiceV1 } from "@desarrolloseguro/core/public-audit-before-choice-published-v1";
import type { PublicAuditV2TransparencyUnmeasured } from "./public-audit-v2-transparency-causes.js";
import type { PublishedConsentClickV2 } from "@desarrolloseguro/core/public-audit-published-consent-choice-v2";
import { PUBLISHED_CONSENT_CLICK_TEXT_CHARS_V2 } from "@desarrolloseguro/core/public-audit-published-consent-choice-v2";
import {
  consentChoiceReadingOf,
  publishableConsentChoice,
  repeatConsentChoice,
  type PublicAuditV2ConsentChoiceReading,
} from "./public-audit-v2-consent-choice-repeat.js";
import type { PublicAuditPublishedClarityBeforeChoiceV1 } from "@desarrolloseguro/core/public-audit-clarity-before-choice-v1";
import type { PublicAuditClarityEvidenceItem, PublicAuditClarityEvidenceSealer } from "./public-audit-clarity-evidence-seal.js";
import { recordBeforeChoiceEvidence } from "./public-audit-v2-before-choice-evidence.js";
import { beforeChoiceOfLoads, beforeChoiceTracesOfLoads } from "./public-audit-v2-before-choice-loads.js";
import { clarityBeforeChoiceOfLoads } from "./public-audit-v2-clarity-loads.js";
import { markPublicAuditV2TransparencyWithoutMechanism } from "./public-audit-v2-transparency-reading.js";
import { randomUUID } from "node:crypto";
import { parsePublicAuditIdentifierTransmissionV1 } from "@desarrolloseguro/core";
import type { PublicAuditPublishedConsentNoticeV2 } from "@desarrolloseguro/core/public-audit-published-consent-notice-v2";
import { consentNoticeOrderDiscordantBefore, publishConsentNotice } from "./public-audit-v2-consent-notice-publication.js";
import type { PublicAuditPublishedConsentStageV2 } from "@desarrolloseguro/core/public-audit-published-consent-stage-v2";
import { writeSafeStageError } from "./public-audit-safe-error.js";
import { assemblyRejectionOf } from "./public-audit-assembly-rejection-v2.js";
import {
  parsePublicAuditAccessibilityMeasurementsV1,
  parsePublicAuditPerformanceMeasurementsV1,
  type PublicAuditAccessibilityMeasurementV1,
  type PublicAuditCaptureCaptureCauseV2,
  type PublicAuditPerformanceMeasurementV1,
} from "@desarrolloseguro/core";
import type { PublicAuditBaselineCaptureInputV2 } from "./public-audit-baseline-capture-bundle-v2.js";
import type { PublicAuditV2BrowserObserveOptions } from "./public-audit-v2-browser-coordinator-client.js";
import type { PublicAuditV2AfterReject, PublicAuditV2ClickEvidence } from "./public-audit-v2-browser-observation-types.js";
import type {
  PublicAuditV2BrowserFailureCode,
  PublicAuditV2BrowserObservation,
} from "./public-audit-v2-browser-observation-types.js";
import {
  diagnoseBrowserFailure,
  diagnoseEgressUnverified,
  diagnoseAcceptWithdrawNotAttempted,
  diagnoseAfterRejectNotApplied,
  diagnoseBrowserObservationError,
  diagnoseNetworkBaselineMissing,
  diagnoseUnexpectedObservation,
  type PublicAuditV2BrowserDiagnostic,
} from "./public-audit-v2-browser-diagnostic.js";
import { assembleIncompleteProcessorResultV2 } from "./public-audit-v2-incomplete-result.js";
import { resolvePublicAuditV2ConsentLocatorV2Enabled } from "./public-audit-v2-browser-config.js";
import { noticeSearchOf, rejectSearchLimitationOf, type PublicAuditV2NoticeSearch } from "./public-audit-v2-reject-search.js";
import { rejectAmbiguityReportLimitationOf } from "./public-audit-v2-reject-ambiguity-limitation.js";
import {
  createPublicAuditV2NetworkStage,
  type PublicAuditTransportRunnerV2,
  type PublicAuditV2NetworkMeasurement,
} from "./public-audit-v2-network-stage.js";
import {
  createPublicAuditV2ProgressSequence,
  failOpenProgressPhase,
  PublicAuditV2ProgressSequenceError,
  type PublicAuditV2ProgressSequence,
} from "./public-audit-v2-progress-sequence.js";
import type { PublicAuditV2BrowserPhaseEvent } from "./public-audit-v2-browser-progress-line.js";
import type { PublicAuditProcessorClaimV2, PublicAuditProcessorResultV2 } from "./public-audit-worker-loop-v2.js";
import { publishedLegitimateInterestFactOf } from "./public-audit-v2-li-options-published-fact.js";
import { collectVisualEvidence, type CollectedVisualEvidence } from "./public-audit-v2-visual-evidence-collect.js";
import type { PublicAuditVisualEvidenceSealer } from "./public-audit-visual-evidence-seal.js";
import { observeConsentStageLoads } from "./public-audit-v2-consent-stage-loads.js";
import {
  consentDecisionDetailOf,
  consentStageCodesOf,
  type PublicAuditV2ConsentDiagnosis,
} from "./public-audit-v2-consent-stage-diagnosis.js";
import { decideConsentStageFromLoads, type ReadCookiePolicy } from "./public-audit-v2-consent-stage-decision.js";
import { notMeasuredPerformanceRows } from "./public-audit-v2-performance-run.js";
import { notMeasuredAccessibilityRows } from "./public-audit-v2-accessibility-run.js";
import { ACCESSIBILITY_CALL_TIMEOUT_MS } from "./public-audit-v2-accessibility-budget.js";
import {
  annotateAfterRejectWithRecognition,
  annotateBrowserObservationWithRecognition,
  type PublicAuditTrackerCatalogV2,
} from "./public-audit-v2-tracker-recognition-annotator.js";

export type PublicAuditV2BrowserProcessorDependencies = {
  runner: PublicAuditTransportRunnerV2;
  /**
   * Observation runner, injected and mandatory. Production wiring (image, coordinator, per-hop SSRF) is pending a
   * decision of the developer; this processor is not registered by default.
   */
  observeBeforeChoice(
    targetUrl: string,
    signal: AbortSignal,
    options: PublicAuditV2BrowserObserveOptions,
  ): Promise<PublicAuditV2BrowserObservation>;
  /**
   * Pide la observación posterior al rechazo del consentimiento (paso 2a). Con `false` (defecto) la entrada no cambia.
   * Solo una lectura `applied` entra en el informe, en la fase `rejected` (paso 2b-ii).
   */
  afterReject?: boolean;
  /** Pide la medición sin cookies (C2a). Con `false` (defecto) la entrada no cambia. Sus resultados no entran en el informe todavía. */
  cookieless?: boolean;
  /** Pide las lecturas del panel de opciones LI (pieza A). Con `false` (defecto) la entrada no cambia. */
  legitimateInterestOptions?: boolean;
  /**
   * Pide la etapa de consentimiento (T2b). Apagado por defecto. Con `true`, el procesador ejecuta dos cargas
   * independientes con captura previa a elegir (tarea 3a). Sus resultados aún no entran en el informe.
   */
  consentStage?: boolean;
  /** Pide la medición de Transparencia (peso cero). Apagado por defecto: ni se pide ni se publica. */
  transparency?: boolean;
  /**
   * Cifrado de la evidencia visual (spec `public-audit-v2-visual-evidence.md`). Ausente = no hay clave: no se piden
   * imágenes, no se guarda ninguna y el tope de ausencia no se activa. Solo tiene efecto con `consentStage`.
   */
  sealVisualEvidence?: PublicAuditVisualEvidenceSealer;
  /** Cifrado de la evidencia de Clarity. Ausente = sin clave: no se pide el registro. */
  sealClarityEvidence?: PublicAuditClarityEvidenceSealer;
  /**
   * Lectura pasiva de la política de cookies para la etapa de consentimiento (3b-5b). Ausente = bandera apagada: no se
   * lee ninguna página. Solo tiene efecto con `consentStage`, porque los enlaces vienen de sus cargas.
   */
  readCookiePolicy?: ReadCookiePolicy;
  /**
   * Etapa de rendimiento (tarea 7b): ejecución aparte que devuelve dos filas `performance_measurement`. Ausente = la
   * bandera está apagada: no se ejecuta nada y el informe no cambia. Sus fallos se convierten en filas `not_measured_failed`.
   */
  measurePerformance?(
    targetUrl: string,
    signal: AbortSignal,
    options?: { jobId?: string },
  ): Promise<PublicAuditPerformanceMeasurementV1[]>;
  /**
   * Medición de accesibilidad (ACC1): ejecución aparte que devuelve una fila por perfil. Ausente = bandera apagada: no se
   * ejecuta nada y el informe no cambia. Sus fallos y su presupuesto de tiempo se convierten en filas `not_measured_failed`.
   */
  measureAccessibility?(
    targetUrl: string,
    signal: AbortSignal,
    options?: { jobId?: string },
  ): Promise<PublicAuditAccessibilityMeasurementV1[]>;
  /** Presupuesto de tiempo propio de la medición de accesibilidad, en ms. Ausente = el de la etapa. */
  accessibilityTimeoutMs?: number;
  /** Nota V3 (T5b). Ausente o apagada, el informe no cambia. */
  catalog: PublicAuditTrackerCatalogV2;
  onProgress(progress: { stage: string; code: string }): void;
  /** Ha terminado (bien o mal) una ejecución del coordinador: el trabajo avanza aunque la fase pública no cambie. */
  onActivity?(): void;
  now?: () => Date;
  createId?: () => string;
  /** Bandera de hechos de transporte (DS_PUBLIC_AUDIT_V2_TRANSPORT_FACTS_ENABLED). Apagada, la medición no cambia. */
  transportFactsEnabled?: boolean;
  /** Bandera de la dimensión de seguridad. Apagada, el informe no cambia. */
  securityDimension?: boolean;
  /**
   * Bandera del localizador de consentimiento V2 (DS_PUBLIC_AUDIT_V2_CONSENT_LOCATOR_V2_ENABLED). Ausente: se lee del
   * entorno, igual que el paso de rechazo. Apagada, la ambigüedad del rechazo no entra en el informe.
   */
  consentLocatorV2Enabled?: boolean;
};

/**
 * V2 processor with the browser observation before any choice (E4-2b). The network baseline is measured first and
 * reused unchanged; the browser facts are attached only when the browser observation completed and the network
 * baseline has its checkpoint. Otherwise the report is the network report, and the capture stage publishes the closed
 * cause of the browser observation (the internal failure code is not published).
 */
export function createPublicAuditV2BrowserProcessor(options: PublicAuditV2BrowserProcessorDependencies) {
  const dependencies = reportingActivity(options);
  const createId = dependencies.createId ?? randomUUID;
  const locatorV2Enabled = dependencies.consentLocatorV2Enabled ?? resolvePublicAuditV2ConsentLocatorV2Enabled(process.env);
  const network = createPublicAuditV2NetworkStage({
    runner: dependencies.runner,
    now: dependencies.now ?? (() => new Date()),
    createId,
    ...(dependencies.transportFactsEnabled === undefined ? {} : { transportFactsEnabled: dependencies.transportFactsEnabled }),
  });
  return {
    async execute(claim: PublicAuditProcessorClaimV2, signal: AbortSignal): Promise<PublicAuditProcessorResultV2> {
      const progress = createPublicAuditV2ProgressSequence(dependencies.onProgress);
      const measurement = await network.measure(claim, signal, progress);
      if ("outcome" in measurement) return measurement;
      try {
        progress.emit("capture", "started");
        // E-2: la observación informa en curso de la captura terminada y del inicio del consentimiento.
        const live: LivePhases = { captureDone: false, consentOpened: false };
        const onPhase = (event: PublicAuditV2BrowserPhaseEvent): void => {
          if (event.stage === "capture") {
            progress.emit("capture", networkAttempted(measurement.capture) ? "completed" : "partial");
            live.captureDone = true;
          } else {
            progress.emit("consent", "started");
            live.consentOpened = true;
          }
        };
        const browser = await withBrowserObservation(dependencies, claim, signal, measurement, onPhase);
        // Dos cargas de la etapa de consentimiento, solo con la bandera encendida. Con la lectura de política, su valor
        // publicable entra en el agregado (T5c, PR 1). Sin lectura o con la bandera apagada el informe no cambia.
        const consent = dependencies.consentStage === true ? await observeConsentStage(dependencies, claim, signal, browser.choiceReading?.buttonLabel ?? undefined, browser.rejectControlLocated === true) : undefined;
        // REJ2: segunda carga limpia, solo si la primera acredita persistencia de rastreo tras la elección.
        const clicks = browser.click === undefined ? [] : [publishedConsentClickOf(browser.click, 1)];
        let secondReading: Promise<PublicAuditV2AfterReject | undefined> | undefined;
        const loadRejectionAgain = () => (secondReading ??= observeAfterRejectAgain(dependencies, claim, signal));
        const consentChoice = publishableConsentChoice(
          await observeConsentChoice(
            claim, dependencies, browser.choiceReading, consent?.policyStatesButtonExcludesAll === true,
            async () => {
              const afterReject = await loadRejectionAgain();
              const click = clickOf(afterReject);
              if (click !== undefined) clicks.push(publishedConsentClickOf(click, 2));
              return afterReject;
            }),
          consent?.consentNotice);
        // Un proveedor visto solo por un intento bloqueado exige otra carga que lo confirme.
        const confirmed = browser.attemptedProviders === undefined
          ? browser.capture : withConfirmedAttempts(
            browser.capture, browser.attemptedProviders, browser.blockedProviders ?? [], await loadRejectionAgain());
        // La etapa de rendimiento es independiente: se ejecuta después de la observación y nunca cambia su resultado.
        const performance = await withPerformanceStage(dependencies, claim, signal, createId);
        // La medición de accesibilidad (ACC1) también es independiente: su presupuesto de tiempo nunca cambia el resultado del análisis.
        const accessibility = await withAccessibilityStage(dependencies, claim, signal);
        closeBrowserPhases(progress, live, browser, consent);
        progress.emit("luna_analysis", "unavailable");
        const withPerformance = performance === undefined ? confirmed : { ...confirmed, performanceMeasurements: performance };
        const measured = accessibility === undefined ? withPerformance : { ...withPerformance, accessibilityMeasurements: accessibility };
        // Sin mecanismo ni cookies no necesarias (etapa de consentimiento), las señales que dependen de él no aplican.
        const capture = measured.transparencyMeasurement !== undefined && consent?.published?.consentStage.status === "not_applicable"
          ? { ...measured, transparencyMeasurement: markPublicAuditV2TransparencyWithoutMechanism(measured.transparencyMeasurement) }
          : measured;
        const measuredRows = [...(performance ?? []), ...(accessibility ?? [])];
        const assembled = runEndingAt(measurement, latestInstant(browser.lastObservedAt, measuredRows));
        const rejectSearchLimitation = browser.rejectControlNotFound === true
          ? rejectSearchLimitationOf(consent?.noticeSearch) : undefined;
        progress.emit("assembly", "started");
        const result = assembleIncompleteProcessorResultV2({
          measurement: assembled, capture, targetUrl: claim.targetUrl, captureCauseCode: browser.captureCauseCode, createId,
          ...(browser.pageLoadCauseCode === undefined ? {} : { pageLoadCauseCode: browser.pageLoadCauseCode }),
          ...(browser.diagnostic === undefined ? {} : { browserDiagnostic: browser.diagnostic }),
          ...(rejectSearchLimitation === undefined ? {} : { rejectSearchLimitation }),
          // CUB2 C: solo con la bandera encendida y dos candidatos en el mismo gestor; en otro caso el informe no cambia.
          ...(locatorV2Enabled && rejectAmbiguityReportLimitationOf(browser.diagnostic?.rejectAmbiguity)
            ? { rejectAmbiguityLimitation: true } : {}),
          ...(consent?.published === undefined ? {} : { consentStage: consent.published.consentStage }),
          ...(consent?.consentNotice === undefined ? {} : { consentNotice: consent.consentNotice }),
          ...(consentChoice === undefined ? {} : { consentChoice }),
          ...(clicks.length === 0 ? {} : { consentClicks: clicks }),
          ...(consent?.noticeOrderDiscordantBefore === true ? { noticeOrderDiscordantBefore: true } : {}),
          ...(consent?.clarityBeforeChoice === undefined ? {} : { clarityBeforeChoice: consent.clarityBeforeChoice }),
          ...(consent?.beforeChoiceConnections === undefined ? {} : { beforeChoiceConnections: consent.beforeChoiceConnections }),
          ...(consent?.visualEvidence === undefined ? {} : { visualAbsenceEvidence: consent.visualEvidence.absence }),
          ...(consent?.published === undefined ? {} : { nonExemptCookiesBeforeChoice: consent.published.nonExemptCookiesBeforeChoice }),
          ...(consent === undefined ? {} : { consentDiagnosis: consent.diagnosis }),
          ...(browser.transparencyUnmeasured === undefined ? {} : {
            // Lo que la etapa de consentimiento marcó «no aplica» ya no está sin medir.
            transparencyUnmeasured: browser.transparencyUnmeasured.filter((entry) => capture.transparencyMeasurement?.signals
              .some(({ code, state }) => state === "not_measured" && entry.startsWith(`${code}:`))),
          }),
          ...(dependencies.securityDimension === undefined ? {} : { securityDimension: dependencies.securityDimension }),
        });
        // Se cifra antes de dar por ensamblado: sin las imágenes cifradas no sale el informe que publica sus hashes.
        const sealed = sealedClarityEvidenceOf(dependencies, sealedEvidenceOf(dependencies, result, consent), consent);
        progress.emit("assembly", "completed");
        return sealed;
      } catch (error) {
        // Un orden de progreso roto es un error de programación: no se convierte en fallo del informe.
        if (error instanceof PublicAuditV2ProgressSequenceError) throw error;
        writeSafeStageError("assembly", error);
        failOpenProgressPhase(progress);
        return {
          outcome: "failed", analysisId: claim.analysisId, failureCode: "report_validation_failed", stage: "assembly", failureCause: "assembly_failed",
          assemblyRejection: assemblyRejectionOf(error),
        };
      }
    },
  };
}

/** Avisa al terminar cada observación o medición, que son los pasos largos y silenciosos del trabajo. */
function reportingActivity(dependencies: PublicAuditV2BrowserProcessorDependencies): PublicAuditV2BrowserProcessorDependencies {
  const { onActivity, observeBeforeChoice, measurePerformance, measureAccessibility } = dependencies;
  if (onActivity === undefined) return dependencies;
  return {
    ...dependencies,
    observeBeforeChoice: async (...input) => {
      try { return await observeBeforeChoice(...input); } finally { onActivity(); }
    },
    ...(measurePerformance === undefined ? {} : {
      measurePerformance: async (...input: Parameters<typeof measurePerformance>) => {
        try { return await measurePerformance(...input); } finally { onActivity(); }
      },
    }),
    ...(measureAccessibility === undefined ? {} : {
      measureAccessibility: async (...input: Parameters<typeof measureAccessibility>) => {
        try { return await measureAccessibility(...input); } finally { onActivity(); }
      },
    }),
  };
}

/** Código de la fase `consent` producido por la etapa de consentimiento (vocabulario cerrado de progreso). */
export type ConsentStagePhaseCode = "completed" | "partial" | "failed";

/**
 * Resultado interno de la etapa: el código de su fase de progreso y, si hubo decisión, el valor publicable y la señal de
 * ausencia (que no se publica). Sin lectura de política no hay valor publicable.
 */
type ObservedConsentStage = {
  readonly policyStatesButtonExcludesAll?: boolean;
  readonly phaseCode: ConsentStagePhaseCode;
  /** `true` si la etapa publicó «no aplica»: no hay nada que rechazar, así que la lectura posterior al rechazo no cuenta. */
  readonly rejectNotRequired?: boolean;
  /** INC56: lo que el detector de aviso vio en las dos cargas. Solo se usa si el paso de rechazo no localizó control. */
  readonly noticeSearch?: PublicAuditV2NoticeSearch;
  /** Hecho medido «aviso de consentimiento visible al entrar». Ausente si la sonda no estaba encendida. */
  readonly consentNotice?: PublicAuditPublishedConsentNoticeV2;
  readonly noticeOrderDiscordantBefore?: boolean;
  /** Lo leído de Microsoft Clarity en las dos cargas limpias (dictamen 49). */
  readonly clarityBeforeChoice?: PublicAuditPublishedClarityBeforeChoiceV1;
  readonly beforeChoiceConnections?: PublicAuditPublishedBeforeChoiceV1;
  /** En claro y solo en memoria, hasta cifrarse. */
  readonly clarityEvidence?: readonly PublicAuditClarityEvidenceItem[];
  /** Recortes de las dos cargas sin aviso. */
  readonly visualEvidence?: CollectedVisualEvidence;
  readonly published?: {
    readonly consentStage: PublicAuditPublishedConsentStageV2;
    readonly nonExemptCookiesBeforeChoice: boolean | null;
  };
  /** Diagnóstico cerrado de la etapa (spec «no aplica», sección 22). Solo lo lee el bucle; no cambia el veredicto. */
  readonly diagnosis: PublicAuditV2ConsentDiagnosis;
};

/**
 * Etapa de consentimiento de la bandera encendida: dos cargas y la lectura de la política. Unas cargas fallidas se
 * publican como `indeterminate` con motivo `observation_failed` (causa concreta). Nunca lanza: los errores de carga los
 * recoge el módulo de cargas y los de la política los convierte `decideConsentStageFromLoads` en `policy_failed`.
 *
 * Mapeo a la fase `consent` del progreso (decisión documentada en la spec de la etapa de consentimiento):
 * - cargas fallidas → `failed`;
 * - decisión `decided` → `completed`;
 * - decisión `indeterminate` o `policy_failed` → `partial`;
 * - sin lectura de política (bandera apagada) → `partial`: hay cargas, pero la etapa no llega a decidir.
 * El código de la etapa no se emite como progreso propio: `closeBrowserPhases` lo combina con la lectura posterior al rechazo.
 */
async function observeConsentStage(
  dependencies: PublicAuditV2BrowserProcessorDependencies,
  claim: PublicAuditProcessorClaimV2,
  signal: AbortSignal,
  buttonLabel: string | undefined,
  rejectControlLocated: boolean,
): Promise<ObservedConsentStage> {
  const consentLoads = await observeConsentStageLoads(
    (url, stop, options) => dependencies.observeBeforeChoice(url, stop, {
      ...options, jobId: claim.jobId,
      ...(dependencies.sealVisualEvidence === undefined ? {} : { visualEvidence: true }),
      ...(dependencies.sealClarityEvidence === undefined ? {} : { clarityEvidence: true }),
    }),
    claim.targetUrl,
    signal,
  );
  if (!consentLoads.ok) {
    const codes = [...new Set(consentLoads.diagnostics.flatMap((diagnostic) => diagnostic.codes))];
    const responseShape = consentLoads.diagnostics.find((diagnostic) => diagnostic.responseShape !== undefined)?.responseShape;
    return {
      phaseCode: "failed",
      published: { consentStage: { status: "indeterminate", motive: "observation_failed" }, nonExemptCookiesBeforeChoice: null },
      diagnosis: {
        codes,
        decision: { status: "indeterminate", motive: "observation_failed", detail: null },
        ...(responseShape === undefined ? {} : { responseShape }),
      },
    };
  }
  // La medición del aviso visible no depende de la política de cookies ni de la decisión de la etapa.
  const consentNotice = publishConsentNotice(
    [consentLoads.loads[0].browser, consentLoads.loads[1].browser],
    dependencies.catalog.classifier,
    rejectControlLocated,
  );
  const noticeOrderDiscordantBefore = consentNoticeOrderDiscordantBefore(
    [consentLoads.loads[0].browser, consentLoads.loads[1].browser], dependencies.catalog.classifier);
  const visualEvidence = dependencies.sealVisualEvidence !== undefined && consentNotice?.visible === "no" && consentNotice.loadsAgree
    ? collectVisualEvidence([consentLoads.loads[0].browser, consentLoads.loads[1].browser])
    : undefined;
  const observedClarity = clarityBeforeChoiceOfLoads(consentLoads.loads.map(({ browser }) => browser));
  const observedConnections = beforeChoiceOfLoads(
    consentLoads.loads.map(({ browser }) => browser), dependencies.catalog.classifier);
  const clarityItems = consentLoads.loads.flatMap(({ browser }, index) =>
    (browser.clarityEvidence ?? []).map((detail, sequence) =>
      ({ load: index === 0 ? 1 as const : 2 as const, sequence: sequence + 1, detail })));
  const { clarityBeforeChoice, beforeChoiceConnections, evidenceItems: clarityEvidence } = recordBeforeChoiceEvidence({
    seal: dependencies.sealClarityEvidence, clarity: observedClarity, clarityItems, connections: observedConnections,
    traces: beforeChoiceTracesOfLoads(consentLoads.loads.map(({ browser }) => browser)),
    observedAt: new Date().toISOString(),
  });
  if (dependencies.readCookiePolicy === undefined) {
    return {
      phaseCode: "partial",
      ...(visualEvidence === undefined ? {} : { visualEvidence }),
      ...(consentNotice === undefined ? {} : { consentNotice }),
      ...(noticeOrderDiscordantBefore ? { noticeOrderDiscordantBefore } : {}),
      ...(clarityBeforeChoice === undefined ? {} : { clarityBeforeChoice }),
      ...(beforeChoiceConnections === undefined ? {} : { beforeChoiceConnections }),
      ...(clarityEvidence.length === 0 ? {} : { clarityEvidence }),
      diagnosis: { codes: consentStageCodesOf({ loads: consentLoads.loads, policyFailed: false, diagnostic: null }), decision: null },
    };
  }
  const decision = await decideConsentStageFromLoads({
    loads: consentLoads.loads,
    siteHostname: claim.hostname,
    readCookiePolicy: dependencies.readCookiePolicy,
    recognizer: dependencies.catalog.classifier,
    ...(buttonLabel === undefined ? {} : { buttonLabel }),
  });
  return {
    policyStatesButtonExcludesAll: decision.policyStatesButtonExcludesAll,
    phaseCode: decision.code === "decided" ? "completed" : "partial",
    rejectNotRequired: decision.consentStage.status === "not_applicable",
    noticeSearch: noticeSearchOf(consentLoads.loads),
    ...(visualEvidence === undefined ? {} : { visualEvidence }),
    ...(consentNotice === undefined ? {} : { consentNotice }),
    ...(noticeOrderDiscordantBefore ? { noticeOrderDiscordantBefore } : {}),
    ...(clarityBeforeChoice === undefined ? {} : { clarityBeforeChoice }),
    ...(beforeChoiceConnections === undefined ? {} : { beforeChoiceConnections }),
    ...(clarityEvidence.length === 0 ? {} : { clarityEvidence }),
    published: { consentStage: decision.consentStage, nonExemptCookiesBeforeChoice: decision.nonExemptCookiesBeforeChoice },
    diagnosis: {
      codes: consentStageCodesOf({ loads: consentLoads.loads, policyFailed: decision.policyFailed, diagnostic: decision.diagnostic }),
      decision: {
        status: decision.consentStage.status,
        motive: decision.consentStage.motive,
        detail: consentDecisionDetailOf(decision.diagnostic),
      },
    },
  };
}

/** Añade las imágenes cifradas solo cuando el informe publica sus hashes (tope 39 aplicado); si no, se descartan. */
function sealedEvidenceOf(
  dependencies: PublicAuditV2BrowserProcessorDependencies,
  result: PublicAuditProcessorResultV2,
  consent: ObservedConsentStage | undefined,
): PublicAuditProcessorResultV2 {
  if (result.outcome === "failed" || !("visualEvidence" in result.report) ||
      dependencies.sealVisualEvidence === undefined || consent?.visualEvidence === undefined) return result;
  return { ...result, visualEvidence: dependencies.sealVisualEvidence({ runId: result.runId }, consent.visualEvidence.images) };
}

/** Cifra los registros junto al informe que publica lo observado, con el estado de cada control como resultado. */
function sealedClarityEvidenceOf(
  dependencies: PublicAuditV2BrowserProcessorDependencies,
  result: PublicAuditProcessorResultV2,
  consent: ObservedConsentStage | undefined,
): PublicAuditProcessorResultV2 {
  const seal = dependencies.sealClarityEvidence;
  if (result.outcome === "failed" || seal === undefined || consent?.clarityEvidence === undefined) return result;
  const controls = (result.report.score as { controls?: readonly { controlId: string; status: string }[] }).controls;
  const sealed = (["P5", "P6", "P7"] as const).flatMap((controlId) => {
    const published = controlId === "P5" ? "clarityBeforeChoice" : "beforeChoiceConnections";
    const items = consent.clarityEvidence!.filter(({ control }) => (control ?? "P5") === controlId);
    if (items.length === 0 || !(published in result.report)) return [];
    const status = controls?.find((entry) => entry.controlId === controlId)?.status === "failed" ? "failed" : "not_evaluated";
    return seal({ runId: result.runId, result: status }, items);
  });
  return sealed.length === 0 ? result : { ...result, clarityEvidence: sealed };
}

/**
 * Ejecuta la etapa de rendimiento sin lanzar nunca: un fallo de la ejecución se publica como dos filas `not_measured_failed`
 * y el informe conserva el resto. Sin dependencia (bandera apagada) devuelve `undefined` y no cambia nada.
 */
async function withPerformanceStage(
  dependencies: PublicAuditV2BrowserProcessorDependencies,
  claim: PublicAuditProcessorClaimV2,
  signal: AbortSignal,
  createId: () => string,
): Promise<PublicAuditPerformanceMeasurementV1[] | undefined> {
  if (dependencies.measurePerformance === undefined) return undefined;
  try {
    // Filas que no cumplen el contrato (cardinalidad, perfiles, forma) son un fallo de la etapa, no un informe roto.
    return parsePublicAuditPerformanceMeasurementsV1(await dependencies.measurePerformance(claim.targetUrl, signal, { jobId: claim.jobId }));
  } catch {
    const observedAt = (dependencies.now ?? (() => new Date()))().toISOString();
    return notMeasuredPerformanceRows({ mobile: createId(), desktop: createId() }, observedAt);
  }
}

/**
 * Ejecuta la medición de accesibilidad sin lanzar nunca y con su propio presupuesto de tiempo. Un fallo, un contrato roto
 * o el agotamiento del presupuesto se publican como dos filas «No evaluada». Sin dependencia devuelve `undefined`.
 */
async function withAccessibilityStage(
  dependencies: PublicAuditV2BrowserProcessorDependencies,
  claim: PublicAuditProcessorClaimV2,
  signal: AbortSignal,
): Promise<PublicAuditAccessibilityMeasurementV1[] | undefined> {
  if (dependencies.measureAccessibility === undefined) return undefined;
  const timeoutMs = dependencies.accessibilityTimeoutMs ?? ACCESSIBILITY_CALL_TIMEOUT_MS;
  let deadline: ReturnType<typeof setTimeout> | undefined;
  const expired = new Promise<never>((_resolve, reject) => {
    deadline = setTimeout(() => reject(new Error("accessibility_stage_deadline")), timeoutMs);
  });
  try {
    const rows = await Promise.race([dependencies.measureAccessibility(claim.targetUrl, signal, { jobId: claim.jobId }), expired]);
    return parsePublicAuditAccessibilityMeasurementsV1(rows);
  } catch (error) {
    writeSafeStageError("accessibility", error);
    const observedAt = (dependencies.now ?? (() => new Date()))().toISOString();
    return notMeasuredAccessibilityRows(claim.targetUrl, () => observedAt);
  } finally {
    if (deadline !== undefined) clearTimeout(deadline);
  }
}

/** Instante más tardío entre las lecturas del consentimiento y las filas medidas (rendimiento, accesibilidad); `undefined` si no hay ninguna. */
function latestInstant(consentInstant: string | undefined, measuredRows: readonly { readonly observedAt: string }[]): string | undefined {
  const instants = [consentInstant, ...measuredRows.map(({ observedAt }) => observedAt)].filter((value): value is string => value !== undefined);
  if (instants.length === 0) return undefined;
  const [first, ...rest] = instants;
  return rest.reduce((latest, instant) => (Date.parse(instant) > Date.parse(latest) ? instant : latest), first);
}

/**
 * The run ends when its last observation ends: the post-click reading of `rejected` happens after the network
 * measurement, so the window must cover it (core rejects evidence outside `[startedAt, completedAt]`). Nothing else moves.
 */
function runEndingAt(measurement: PublicAuditV2NetworkMeasurement, lastObservedAt: string | undefined): PublicAuditV2NetworkMeasurement {
  if (lastObservedAt === undefined || Date.parse(lastObservedAt) <= Date.parse(measurement.completedAt)) return measurement;
  return { ...measurement, completedAt: lastObservedAt };
}

type BrowserOutcome = {
  capture: PublicAuditBaselineCaptureInputV2;
  /** Instant of the last browser reading that entered the report (`afterReject` applied), if any. */
  lastObservedAt?: string;
  /** Closed capture cause published on the capture stage when the browser evidence did not reach the report. */
  captureCauseCode?: PublicAuditCaptureCaptureCauseV2;
  /** Internal closed diagnosis of why the browser evidence did not reach the report. Never published. */
  diagnostic?: PublicAuditV2BrowserDiagnostic;
  transparencyUnmeasured?: PublicAuditV2TransparencyUnmeasured[];
  progressCode: "completed" | "partial" | "failed";
  /** La carga de la portada agotó la espera: se publica su causa en la cronología sin cambiar nota ni etapas. */
  pageLoadCauseCode?: "page_load_incomplete";
  /** INC56: con la carga completa, el paso de rechazo buscó y no localizó ningún control. */
  rejectControlNotFound?: boolean;
  /** El paso de rechazo localizó un control de rechazo (lo pulsó, lo encontró ambiguo o el clic no se aplicó). Lo usa la medición del aviso visible para no contradecirse. */
  rejectControlLocated?: boolean;
  /** Resultado de la fase consent: `completed` si la lectura posterior al rechazo entró, `partial` si se pidió y no entró. */
  consentCode: "completed" | "partial" | "unavailable";
  /** Elección pulsada y leída en el aviso (rechazo o botón sustituto). */
  choiceReading?: PublicAuditV2ConsentChoiceReading;
  /** Qué se pulsó en la primera carga. */
  click?: PublicAuditV2ClickEvidence;
  /** Proveedores que tras rechazar solo se vieron por un intento bloqueado: esperan confirmación. */
  attemptedProviders?: readonly string[];
  /** De ellos, los que en esa carga no tuvieron ninguna petición respondida. */
  blockedProviders?: readonly string[];
};

/** Fases de navegador ya publicadas durante la observación. */
type LivePhases = { captureDone: boolean; consentOpened: boolean };

/**
 * Cierra las fases de navegador con el resultado final, sin repetir lo ya publicado en curso. Una observación que falla
 * después de la lectura previa deja la captura terminada y el consentimiento en `failed`.
 */
function closeBrowserPhases(
  progress: PublicAuditV2ProgressSequence,
  live: LivePhases,
  browser: BrowserOutcome,
  stage: ObservedConsentStage | undefined,
): void {
  // INC56: con la búsqueda concluida, la lectura posterior al rechazo no rebaja el resultado de la etapa.
  const consent = browser.rejectControlNotFound === true && stage !== undefined
    ? stage.phaseCode
    : consentPhaseResult(browser.consentCode, stage);
  if (!live.captureDone) {
    progress.emit("capture", browser.progressCode);
    if (consent === "unavailable") {
      progress.emit("consent", "unavailable");
      return;
    }
    // Sin la señal en curso, el resultado del consentimiento se publica al terminar, como antes de E-2.
    progress.emit("consent", "started");
    progress.emit("consent", consent);
    return;
  }
  if (browser.progressCode === "failed") {
    if (!live.consentOpened) progress.emit("consent", "started");
    progress.emit("consent", "failed");
    return;
  }
  if (!live.consentOpened) {
    if (consent === "unavailable") {
      progress.emit("consent", "unavailable");
      return;
    }
    progress.emit("consent", "started");
    progress.emit("consent", consent);
    return;
  }
  // Con el consentimiento abierto siempre hay resultado: si no hay ninguno terminal, `partial`.
  progress.emit("consent", consent === "unavailable" ? "partial" : consent);
}

type ConsentPhaseResult = "completed" | "partial" | "failed" | "unavailable";

/** Orden de peor resultado: `failed` > `partial` > `completed` > `unavailable`. */
const CONSENT_PHASE_SEVERITY: Record<ConsentPhaseResult, number> = { unavailable: 0, completed: 1, partial: 2, failed: 3 };

/**
 * Resultado de la fase `consent`: sin etapa de consentimiento es la lectura posterior al rechazo; con ella, el peor de
 * los dos. Así la fase nunca queda `unavailable` ni `completed` si la etapa falló o no decidió.
 */
function consentPhaseResult(browserCode: ConsentPhaseResult, stage: ObservedConsentStage | undefined): ConsentPhaseResult {
  if (stage === undefined) return browserCode;
  // «No aplica» decidido: el rechazo no leído no es un resultado parcial de la fase (la etapa no tiene nada que rechazar).
  if (stage.rejectNotRequired === true && stage.phaseCode === "completed") return "completed";
  const stageCode = stage.phaseCode;
  return CONSENT_PHASE_SEVERITY[browserCode] >= CONSENT_PHASE_SEVERITY[stageCode] ? browserCode : stageCode;
}

type BrowserObservationAttempt =
  | { observation: PublicAuditV2BrowserObservation }
  | { diagnostic: PublicAuditV2BrowserDiagnostic };

/** Maps the closed browser failure to the closed capture cause already published by the timeline. */
const BROWSER_FAILURE_CAPTURE_CAUSE: Record<PublicAuditV2BrowserFailureCode, PublicAuditCaptureCaptureCauseV2> = {
  invalid_target: "capture_protocol_failed",
  invalid_proxy: "capture_protocol_failed",
  browser_launch_failed: "capture_protocol_failed",
  navigation_failed: "capture_protocol_failed",
  navigation_timeout: "capture_timeout",
  navigation_no_response: "capture_timeout",
  request_budget_exceeded: "capture_budget_exceeded",
  observation_aborted: "capture_observation_incomplete",
  observation_read_failed: "capture_observation_incomplete",
};

/**
 * Attaches the annotated browser facts only when the observation completed and the network baseline has its
 * checkpoint. Any other outcome keeps the network capture and publishes its closed capture cause: nothing is invented.
 */
async function withBrowserObservation(
  dependencies: PublicAuditV2BrowserProcessorDependencies,
  claim: PublicAuditProcessorClaimV2,
  signal: AbortSignal,
  measurement: PublicAuditV2NetworkMeasurement,
  onPhase: (event: PublicAuditV2BrowserPhaseEvent) => void,
): Promise<BrowserOutcome> {
  const attempt = await observeBrowser(dependencies, claim.targetUrl, signal, onPhase, claim.jobId);
  if ("diagnostic" in attempt) {
    return {
      capture: measurement.capture, progressCode: "failed", consentCode: "unavailable",
      captureCauseCode: "capture_observation_incomplete", diagnostic: attempt.diagnostic,
    };
  }
  const { observation } = attempt;
  if (observation.status !== "observed") {
    return {
      capture: measurement.capture, progressCode: "failed", consentCode: "unavailable",
      captureCauseCode: BROWSER_FAILURE_CAPTURE_CAUSE[observation.failureCode!],
      diagnostic: diagnoseBrowserFailure(observation.failureCode!, observation.navigationCauseCode),
    };
  }
  if (!networkAttempted(measurement.capture)) {
    return {
      capture: measurement.capture, progressCode: "partial", consentCode: "unavailable", captureCauseCode: "capture_observation_incomplete",
      diagnostic: diagnoseNetworkBaselineMissing(),
    };
  }
  const browser = annotateBrowserObservationWithRecognition(observation, claim.hostname, dependencies.catalog);
  // Solo con la bandera encendida: con ella apagada el informe no cambia aunque la observación trajera una lectura.
  const egressUnverified = observation.egressUnverified === true;
  // Sin las estadísticas del proxy la lectura del panel no consta completa: no se publica.
  const legitimateInterestOptions = dependencies.legitimateInterestOptions === true && !egressUnverified
    ? publishedLegitimateInterestFactOf(observation)
    : undefined;
  const liCapture = {
    ...(legitimateInterestOptions === undefined ? {} : { legitimateInterestOptions }),
    ...(dependencies.transparency === true && observation.transparency !== undefined
      ? { transparencyMeasurement: observation.transparency }
      : {}),
  };
  const unmeasured = dependencies.transparency === true && observation.transparencyUnmeasured !== undefined
    ? { transparencyUnmeasured: observation.transparencyUnmeasured } : {};
  // Lo visto entra en el informe; el diagnóstico y la causa de captura dicen que la carga no se pudo comprobar.
  const unverified = egressUnverified
    ? { captureCauseCode: "capture_observation_incomplete" as const, diagnostic: diagnoseEgressUnverified() } : undefined;
  const afterReject = observation.afterReject;
  // Sin las estadísticas del proxy no consta que fuera el tiempo lo que cortó la carga: no se publica la causa.
  const pageLoadCause = observation.loadTimedOut === true && !egressUnverified
    ? { pageLoadCauseCode: "page_load_incomplete" as const } : {};
  const reading = dependencies.afterReject === true
    ? consentChoiceReadingOf(afterReject, claim.hostname, dependencies.catalog) : null;
  const click = clickOf(afterReject);
  const choiceReading = {
    ...(reading === null ? {} : { choiceReading: reading }),
    ...(dependencies.afterReject !== true || click === undefined ? {} : { click }),
  };
  // Solo una lectura `applied` entra en el informe; cualquier otro estado deja la fase rejected sin alcanzar.
  if (afterReject?.status === "applied") {
    const browserAfterReject = {
      ...annotateAfterRejectWithRecognition(afterReject, claim.hostname, dependencies.catalog),
      observedAt: afterReject.observedAt,
    };
    return {
      capture: { ...measurement.capture, browser, browserAfterReject, ...liCapture }, progressCode: unverified ? "partial" : "completed",
      consentCode: unverified ? "partial" : "completed", lastObservedAt: afterReject.observedAt, rejectControlLocated: true, ...unverified, ...unmeasured,
      ...pageLoadCause,
      ...(unverified ? {} : choiceReading),
      ...(unverified || dependencies.afterReject !== true || afterReject.cookielessAttemptedProviders === undefined
        ? {} : { attemptedProviders: afterReject.cookielessAttemptedProviders,
          blockedProviders: afterReject.cookielessBlockedProviders ?? [] }),
    };
  }
  // Con `afterReject` pedido, un estado no aplicado (o la ausencia de lectura) queda diagnosticado. No cambia el informe.
  // CUB2: la rama aceptar y retirar no la ejecuta la canalización V2; se declara junto al estado del rechazo.
  const afterRejectDiagnostic = dependencies.afterReject === true
    ? withBranchDiagnostic(diagnoseAfterRejectNotApplied(afterReject))
    : undefined;
  return {
    capture: { ...measurement.capture, browser, ...liCapture }, progressCode: unverified ? "partial" : "completed", ...(unverified ? {} : choiceReading),
    consentCode: dependencies.afterReject === true ? "partial" : "unavailable",
    ...unmeasured,
    ...pageLoadCause,
    ...(dependencies.afterReject === true && afterReject?.status === "control_not_found" && observation.pageLoad === "complete"
      ? { rejectControlNotFound: true }
      : {}),
    ...(afterReject?.status === "control_ambiguous" || afterReject?.status === "click_not_applied" ? { rejectControlLocated: true } : {}),
    ...(afterRejectDiagnostic === undefined ? {} : { diagnostic: afterRejectDiagnostic }),
    ...(unverified === undefined ? {} : {
      captureCauseCode: unverified.captureCauseCode,
      diagnostic: withCodes(afterRejectDiagnostic, unverified.diagnostic),
    }),
  };
}

/** Suma los códigos de `added` al diagnóstico que ya hubiera. */
function withCodes(
  diagnostic: PublicAuditV2BrowserDiagnostic | undefined, added: PublicAuditV2BrowserDiagnostic,
): PublicAuditV2BrowserDiagnostic {
  return diagnostic === undefined ? added : { ...diagnostic, codes: [...new Set([...diagnostic.codes, ...added.codes])] };
}

/** Añade el código de la rama aceptar y retirar al diagnóstico del rechazo (CUB2). Sin diagnóstico de rechazo, no se añade nada. */
function withBranchDiagnostic(diagnostic: PublicAuditV2BrowserDiagnostic | undefined): PublicAuditV2BrowserDiagnostic | undefined {
  if (diagnostic === undefined) return undefined;
  const branch = diagnoseAcceptWithdrawNotAttempted().codes;
  return { ...diagnostic, codes: [...new Set([...diagnostic.codes, ...branch])] };
}

/**
 * Runs the observation and turns any throw into a closed diagnosis. The public capture cause does not change: every
 * transport or contract failure is still published as `capture_observation_incomplete`.
 */
async function observeBrowser(
  dependencies: PublicAuditV2BrowserProcessorDependencies,
  targetUrl: string,
  signal: AbortSignal,
  onPhase: (event: PublicAuditV2BrowserPhaseEvent) => void,
  jobId: string,
): Promise<BrowserObservationAttempt> {
  let observation: PublicAuditV2BrowserObservation;
  try {
    observation = await dependencies.observeBeforeChoice(targetUrl, signal, {
      jobId,
      afterReject: dependencies.afterReject === true,
      ...(dependencies.cookieless === true ? { cookieless: true } : {}),
      ...(dependencies.legitimateInterestOptions === true ? { legitimateInterestOptions: true } : {}),
      ...(dependencies.transparency === true ? { transparency: true } : {}),
      onPhase,
    });
  } catch (error) {
    // Un progreso fuera de orden es un error de programación: no se convierte en diagnóstico de la observación.
    if (error instanceof PublicAuditV2ProgressSequenceError) throw error;
    return { diagnostic: diagnoseBrowserObservationError(error) };
  }
  if (observation?.status !== "observed" && observation?.status !== "failed") {
    return { diagnostic: diagnoseUnexpectedObservation() };
  }
  return { observation };
}

/** Otra carga limpia con su propio clic; `undefined` si no se observó. */
async function observeAfterRejectAgain(
  dependencies: PublicAuditV2BrowserProcessorDependencies,
  claim: PublicAuditProcessorClaimV2,
  signal: AbortSignal,
): Promise<PublicAuditV2AfterReject | undefined> {
  const attempt = await observeBrowser(dependencies, claim.targetUrl, signal, () => undefined, claim.jobId);
  // Sin verificar la salida, la carga no confirma ni desmiente nada: cuenta como no leída, igual que en la primera.
  return "observation" in attempt && attempt.observation.status === "observed" &&
    attempt.observation.egressUnverified !== true ? attempt.observation.afterReject : undefined;
}

/**
 * La segunda carga no aporta evidencia propia al informe: si falla, se publica que no se leyó y no hay concordancia. El
 * fallo queda descrito en `secondLoad`.
 */
async function observeConsentChoice(
  claim: PublicAuditProcessorClaimV2,
  dependencies: PublicAuditV2BrowserProcessorDependencies,
  first: PublicAuditV2ConsentChoiceReading | undefined,
  policyStatesExclusion: boolean,
  loadAgain: () => Promise<PublicAuditV2AfterReject | undefined>,
) {
  if (first === undefined) return undefined;
  return repeatConsentChoice(first, loadAgain, claim.hostname, dependencies.catalog, policyStatesExclusion);
}

/**
 * Suma a la transmisión tras rechazar los proveedores que la primera carga solo vio por un intento bloqueado y que otra
 * carga con rechazo aplicado vuelve a ver, por intento o con respuesta. Sin esa concordancia no entran. Quedan marcados
 * como intento (`attempted`) los que ninguna de las dos cargas llegó a enviar.
 */
function withConfirmedAttempts(
  capture: PublicAuditBaselineCaptureInputV2,
  attempted: readonly string[],
  blocked: readonly string[],
  second: PublicAuditV2AfterReject | undefined,
): PublicAuditBaselineCaptureInputV2 {
  const first = capture.browserAfterReject;
  const measured = first?.identifierTransmission;
  if (first === undefined || measured?.status !== "measured" || second?.status !== "applied" ||
      second.cookielessIdentifier?.status !== "measured") return capture;
  const seenAgain = new Set([
    ...second.cookielessIdentifier.providers.map(({ providerId }) => providerId),
    ...(second.cookielessAttemptedProviders ?? []),
  ]);
  const confirmed = attempted.filter((providerId) => seenAgain.has(providerId));
  if (confirmed.length === 0) return capture;
  const sentAgain = new Set([
    ...second.cookielessIdentifier.providers.map(({ providerId }) => providerId),
    ...(second.cookielessAttemptedProviders ?? [])
      .filter((providerId) => !(second.cookielessBlockedProviders ?? []).includes(providerId)),
  ]);
  const providers = [...measured.providers, ...confirmed.map((providerId) => ({
    providerId, proof: "stored" as const,
    ...(blocked.includes(providerId) && !sentAgain.has(providerId) ? { attempted: true as const } : {}),
  }))]
    .sort((left, right) => (left.providerId < right.providerId ? -1 : 1));
  return {
    ...capture,
    browserAfterReject: {
      ...first, identifierTransmission: parsePublicAuditIdentifierTransmissionV1({ ...measured, providers }),
    },
  };
}

/** El botón pulsado en una carga: el rechazo aplicado o el sustituto aplicado. */
function clickOf(afterReject: PublicAuditV2AfterReject | undefined): PublicAuditV2ClickEvidence | undefined {
  if (afterReject === undefined) return undefined;
  if (afterReject.status === "applied") return afterReject.clicked;
  const outcome = afterReject.equivalentOption?.outcome;
  return outcome?.status === "applied" ? outcome.clicked : undefined;
}

function publishedConsentClickOf(click: PublicAuditV2ClickEvidence, load: 1 | 2): PublishedConsentClickV2 {
  const text = (click.label ?? "").replace(/[\p{Cc}<>]/gu, " ").replace(/\s+/gu, " ").trim()
    .slice(0, PUBLISHED_CONSENT_CLICK_TEXT_CHARS_V2).trim();
  return { load, text: text === "" ? null : text, mechanism: click.cmp ?? click.mechanism };
}

/** Mirrors the bundle rule: the checkpoint `initial` exists only when at least one network source answered. */
function networkAttempted(capture: PublicAuditBaselineCaptureInputV2): boolean {
  return [capture.dns, capture.tls, capture.http, capture.headers].some(({ state }) => state === "observed");
}
