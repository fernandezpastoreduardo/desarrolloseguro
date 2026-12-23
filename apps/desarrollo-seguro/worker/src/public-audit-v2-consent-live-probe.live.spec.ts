/**
 * Sonda en vivo, opt-in, de la etapa de consentimiento de V2 (no corre en CI ni en `vitest run src` sin la variable).
 *
 * Activación: `DS_LIVE_V2_CONSENT_PROBE=1`. Opcional: `DS_LIVE_V2_CONSENT_PROBE_HOSTS` (lista separada por comas de URL
 * https; por defecto las dos de prueba autorizadas) y `DS_LIVE_V2_CONSENT_PROBE_OUT` (ruta de un JSON con el resumen).
 *
 * Recorrido por dominio, una carga cada vez, con el ejecutor de navegador de producción
 * (`runPublicAuditV2BrowserExecutor`), las banderas de producción (reject, cookieless, consent stage, lectura de política)
 * y un proxy de egreso local en loopback:
 *   1. observación principal con reject y cookieless;
 *   2. dos cargas de la etapa de consentimiento;
 *   3. lectura pasiva de la política de cookies (DNS público, sin navegador);
 *   4. decisión de la etapa con `decideConsentStageFromLoads`.
 * Cada etapa registra duración, estado y código de fallo cerrado. No registra URL de página, cookies ni contenido.
 * La etapa de red (medición de transporte) y el informe publicado no se ejecutan aquí: necesitan el coordinador de runtime.
 */
import { writeFileSync } from "node:fs";
import { randomUUID } from "node:crypto";
import { describe, expect, it } from "vitest";
import { createPrivacyEgressProxy } from "./privacy-egress-proxy.js";
import { runPublicAuditV2BrowserExecutor } from "./public-audit-v2-browser-executor-entrypoint.js";
import { DEFAULT_OBSERVATION_TIMEOUT_MS, observePublicAuditV2BeforeChoice } from "./public-audit-v2-browser-observation.js";
import { createPublicAuditV2RejectAfterObserve } from "./public-audit-v2-consent-reject-step.js";
import { MAX_OBSERVATION_RECEIVED_BYTES, MAX_OBSERVATION_REQUESTS } from "./public-audit-v2-browser-observation-types.js";
import type { PublicAuditV2BrowserObservation } from "./public-audit-v2-browser-observation-types.js";
import { consentStageLoadOf } from "./public-audit-v2-consent-stage-loads.js";
import { decideConsentStageFromLoads } from "./public-audit-v2-consent-stage-decision.js";
import { createCookiePolicyHttpsPort } from "./public-audit-v2-cookie-policy-https-port.js";
import { readPassiveCookiePolicy } from "./public-audit-v2-cookie-policy-passive-read.js";
import { createDefaultPublicAuditTrackerCatalogV2 } from "./public-audit-v2-tracker-recognition-annotator.js";

const LIVE = process.env.DS_LIVE_V2_CONSENT_PROBE === "1";
const DEFAULT_HOSTS = ["https://bigmat.es/", "https://desarrolloseguro.org/"];
const HOSTS = (process.env.DS_LIVE_V2_CONSENT_PROBE_HOSTS ?? DEFAULT_HOSTS.join(",")).split(",").map((value) => value.trim()).filter(Boolean);

type StageRecord = {
  stage: string;
  durationMs: number;
  status: string;
  failureCode?: string;
  progressLines: number;
};

type ExecutorOutcome = { observation?: PublicAuditV2BrowserObservation; failure?: string; progressLines: number };

async function runExecutor(
  proxyUrl: string,
  targetUrl: string,
  flags: { afterReject: boolean; cookieless: boolean; consentStage: boolean },
): Promise<ExecutorOutcome> {
  const requestId = randomUUID();
  const input = {
    protocolVersion: 1,
    requestId,
    targetUrl,
    budget: { timeoutMs: DEFAULT_OBSERVATION_TIMEOUT_MS, maxRequests: MAX_OBSERVATION_REQUESTS, maxReceivedBytes: MAX_OBSERVATION_RECEIVED_BYTES },
    ...(flags.afterReject ? { afterReject: true } : {}),
    ...(flags.cookieless ? { cookieless: true } : {}),
    ...(flags.consentStage ? { consentStage: true } : {}),
  };
  let line = "";
  let progressLines = 0;
  await runPublicAuditV2BrowserExecutor({
    readInput: async () => JSON.stringify(input),
    writeLine: (text) => { line = text; },
    writeProgressLine: () => { progressLines += 1; },
    proxyUrl,
    observe: observePublicAuditV2BeforeChoice,
    createAfterObserve: () => createPublicAuditV2RejectAfterObserve(),
    measurePerformance: async () => { throw new Error("performance_not_probed"); },
  });
  const parsed = JSON.parse(line.trim()) as { observation?: PublicAuditV2BrowserObservation; failure?: { codes: string[] } };
  if (parsed.observation === undefined) return { failure: (parsed.failure?.codes ?? ["unknown_output"]).join(","), progressLines };
  return { observation: parsed.observation, progressLines };
}

describe.skipIf(!LIVE)("V2 consent stage live probe (opt-in)", () => {
  for (const targetUrl of HOSTS) {
    it(`measures each stage on ${new URL(targetUrl).hostname}`, async () => {
      const proxy = createPrivacyEgressProxy({ host: "127.0.0.1", port: 0, maxReceivedBytes: MAX_OBSERVATION_RECEIVED_BYTES });
      const address = await proxy.listen();
      const proxyUrl = `http://127.0.0.1:${address.port}`;
      const stages: StageRecord[] = [];
      try {
        const measure = async <T>(stage: string, work: () => Promise<T>, describeResult: (value: T) => { status: string; failureCode?: string; progressLines: number }) => {
          const startedAt = performance.now();
          const value = await work();
          const described = describeResult(value);
          stages.push({ stage, durationMs: Math.round(performance.now() - startedAt), ...described });
          return value;
        };
        const describeExecutor = (outcome: ExecutorOutcome) => ({
          status: outcome.observation?.status ?? "executor_failed",
          failureCode: outcome.observation?.status === "failed" ? (outcome.observation.failureCode ?? undefined) : outcome.failure,
          progressLines: outcome.progressLines,
        });

        const main = await measure("main_observation_reject_cookieless",
          () => runExecutor(proxyUrl, targetUrl, { afterReject: true, cookieless: true, consentStage: false }), describeExecutor);
        const loads: ExecutorOutcome[] = [];
        for (const index of [1, 2]) {
          loads.push(await measure(`consent_load_${index}`,
            () => runExecutor(proxyUrl, targetUrl, { afterReject: false, cookieless: false, consentStage: true }), describeExecutor));
        }
        const loadObservations = loads.map((outcome) => outcome.observation).filter((value): value is PublicAuditV2BrowserObservation => value !== undefined);
        const catalog = createDefaultPublicAuditTrackerCatalogV2();
        const http = createCookiePolicyHttpsPort();
        const decision = loadObservations.length === 2
          ? await measure("consent_decision_with_policy_read", () => decideConsentStageFromLoads({
            loads: [consentStageLoadOf(loadObservations[0]!), consentStageLoadOf(loadObservations[1]!)],
            siteHostname: new URL(targetUrl).hostname,
            readCookiePolicy: (input) => readPassiveCookiePolicy(input, { http }, { enabled: true }),
            recognizer: catalog.classifier,
          }), (value) => ({ status: value.code, progressLines: 0 }))
          : undefined;

        const summary = {
          host: new URL(targetUrl).hostname,
          mainStatus: main.observation?.status ?? main.failure,
          consentLoadStatuses: loads.map((outcome) => outcome.observation?.status ?? outcome.failure),
          decisionCode: decision?.code ?? null,
          consentStatus: decision?.consentStage.status ?? null,
          stages,
          totalMs: stages.reduce((sum, stage) => sum + stage.durationMs, 0),
        };
        const out = process.env.DS_LIVE_V2_CONSENT_PROBE_OUT;
        if (out !== undefined) writeFileSync(out, JSON.stringify(summary, null, 2));
        process.stdout.write(`LIVE_PROBE ${JSON.stringify(summary)}\n`);
        expect(stages.length).toBeGreaterThan(0);
      } finally {
        await proxy.close();
      }
    }, 40 * 60_000);
  }
});
