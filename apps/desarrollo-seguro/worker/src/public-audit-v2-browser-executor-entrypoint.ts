import { resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { createPublicAuditV2RejectAfterObserve } from "./public-audit-v2-consent-reject-step.js";
import {
  MAX_OBSERVATION_RECEIVED_BYTES,
  MAX_OBSERVATION_REQUESTS,
  type PublicAuditV2BrowserObservation,
} from "./public-audit-v2-browser-observation-types.js";
import {
  observePublicAuditV2BeforeChoice,
  type ObservePublicAuditV2BeforeChoiceOptions,
  type PublicAuditV2AfterObserve,
  type PublicAuditV2BrowserObservationDiagnostic,
} from "./public-audit-v2-browser-observation.js";
import { parseObservationProxyUrl } from "./public-audit-v2-browser-proxy.js";
import { createDefaultPublicAuditTrackerCatalogV2, type PublicAuditTrackerCatalogV2 } from "./public-audit-v2-tracker-recognition-annotator.js";
import {
  PUBLIC_AUDIT_V2_BROWSER_RUN_INPUT_MAX_BYTES,
  PublicAuditV2BrowserContractError,
  parsePublicAuditV2BrowserRunInputText,
  serializePublicAuditV2BrowserRunFailure,
  serializePublicAuditV2BrowserRunOutput,
  type PublicAuditV2BrowserRunFailureCode,
  type PublicAuditV2BrowserRunInput,
} from "./public-audit-v2-browser-run-contract.js";

/** Códigos de salida del entrypoint. Todo fallo también emite su línea de fallo en stdout. */
export const PUBLIC_AUDIT_V2_EXECUTOR_EXIT_CODES = {
  success: 0,
  runtimeFailed: 1,
  inputInvalid: 2,
  configInvalid: 3,
} as const;

export type PublicAuditV2BrowserExecutorDependencies = {
  /** Devuelve la primera línea de entrada, o el contenido acotado si no llega ningún salto de línea. */
  readInput(): Promise<string>;
  /** Escribe una línea completa (salida o fallo) en el canal de respuesta. */
  writeLine(line: string): void;
  /** Proxy fijado por el coordinador en `DS_PRIVACY_PROXY_URL`. Nunca lo envía el worker. */
  proxyUrl: string | undefined;
  observe(options: ObservePublicAuditV2BeforeChoiceOptions): Promise<PublicAuditV2BrowserObservation>;
  /**
   * Punto de cableado del paso posterior al rechazo. Solo se usa si la entrada pide `afterReject`. Si la entrada lo pide
   * y no hay fábrica, el ejecutor falla cerrado con `after_reject_unsupported` en lugar de omitir el bloque en silencio.
   */
  createAfterObserve?: (input: PublicAuditV2BrowserRunInput) => PublicAuditV2AfterObserve;
  /**
   * Catálogo para la medición sin cookies (C2a). Solo se usa si la entrada la pide; si falta, se crea el catálogo
   * por defecto. El ejecutor no decide la bandera: la frontera del coordinador ya la comprobó.
   */
  catalog?: PublicAuditTrackerCatalogV2;
};

/**
 * Ejecuta una observación V2 de entrada única: valida la entrada, comprueba la configuración y
 * escribe exactamente una línea (salida válida o fallo con códigos cerrados). Devuelve el código de salida.
 */
export async function runPublicAuditV2BrowserExecutor(deps: PublicAuditV2BrowserExecutorDependencies): Promise<number> {
  let text: string;
  try {
    text = await deps.readInput();
  } catch {
    return fail(deps, ["runtime_failed"], PUBLIC_AUDIT_V2_EXECUTOR_EXIT_CODES.runtimeFailed);
  }
  let input: PublicAuditV2BrowserRunInput;
  try {
    input = parsePublicAuditV2BrowserRunInputText(text);
  } catch (error) {
    return fail(deps, codesOf(error), PUBLIC_AUDIT_V2_EXECUTOR_EXIT_CODES.inputInvalid);
  }

  if (deps.proxyUrl === undefined || deps.proxyUrl === "") {
    return fail(deps, ["proxy_missing"], PUBLIC_AUDIT_V2_EXECUTOR_EXIT_CODES.configInvalid);
  }
  if (parseObservationProxyUrl(deps.proxyUrl) === null) {
    return fail(deps, ["proxy_invalid"], PUBLIC_AUDIT_V2_EXECUTOR_EXIT_CODES.configInvalid);
  }
  // La observación solo acepta el tiempo como presupuesto variable; las peticiones y los bytes usan
  // los máximos de V1. Un presupuesto menor no se aplicaría, así que se rechaza en lugar de ignorarse.
  if (input.budget.maxRequests !== MAX_OBSERVATION_REQUESTS || input.budget.maxReceivedBytes !== MAX_OBSERVATION_RECEIVED_BYTES) {
    return fail(deps, ["budget_unsupported"], PUBLIC_AUDIT_V2_EXECUTOR_EXIT_CODES.configInvalid);
  }

  let afterObserve: PublicAuditV2AfterObserve | undefined;
  if (input.afterReject === true) {
    afterObserve = deps.createAfterObserve?.(input);
    if (afterObserve === undefined) {
      return fail(deps, ["after_reject_unsupported"], PUBLIC_AUDIT_V2_EXECUTOR_EXIT_CODES.configInvalid);
    }
  }

  // La medición sin cookies no tiene fábrica de paso posterior: se pide por la entrada y usa el catálogo del ejecutor.
  const cookieless = input.cookieless === true
    ? { catalog: deps.catalog ?? createDefaultPublicAuditTrackerCatalogV2() }
    : undefined;

  // El diagnóstico interno de observe no se publica: viaja con la observación fallida como causa cerrada, y el
  // worker lo añade a su diagnóstico interno junto al código de fallo.
  const diagnostics: PublicAuditV2BrowserObservationDiagnostic[] = [];
  let observation: PublicAuditV2BrowserObservation;
  try {
    observation = await deps.observe({
      targetUrl: input.targetUrl,
      proxyUrl: deps.proxyUrl,
      timeoutMs: input.budget.timeoutMs,
      signal: new AbortController().signal,
      onDiagnostic: (diagnostic) => diagnostics.push(diagnostic),
      afterObserve,
      ...(cookieless === undefined ? {} : { cookieless }),
      legitimateInterestOptions: input.legitimateInterestOptions === true,
    });
  } catch {
    return fail(deps, ["runtime_failed"], PUBLIC_AUDIT_V2_EXECUTOR_EXIT_CODES.runtimeFailed);
  }
  observation = withNavigationCause(observation, diagnostics);

  let line: string;
  try {
    line = serializePublicAuditV2BrowserRunOutput(
      { protocolVersion: 1, requestId: input.requestId, observation },
      {
        requestId: input.requestId,
        targetUrl: input.targetUrl,
        afterReject: input.afterReject === true,
        cookieless: input.cookieless === true,
        legitimateInterestOptions: input.legitimateInterestOptions === true,
      },
    );
  } catch (error) {
    return fail(deps, codesOf(error), PUBLIC_AUDIT_V2_EXECUTOR_EXIT_CODES.runtimeFailed);
  }
  deps.writeLine(line);
  return PUBLIC_AUDIT_V2_EXECUTOR_EXIT_CODES.success;
}

/** Adjunta la causa interna de navegación a un fallo `failed`; el resto de observaciones no cambian. */
function withNavigationCause(
  observation: PublicAuditV2BrowserObservation,
  diagnostics: readonly PublicAuditV2BrowserObservationDiagnostic[],
): PublicAuditV2BrowserObservation {
  const causeCode = diagnostics.find((diagnostic) => diagnostic.causeCode !== null)?.causeCode ?? null;
  if (observation.status !== "failed" || causeCode === null) return observation;
  return { ...observation, navigationCauseCode: causeCode };
}

function fail(
  deps: PublicAuditV2BrowserExecutorDependencies,
  codes: readonly PublicAuditV2BrowserRunFailureCode[],
  exitCode: number,
): number {
  deps.writeLine(serializePublicAuditV2BrowserRunFailure(codes));
  return exitCode;
}

/** Traduce un error a códigos cerrados. Cualquier error no previsto se reporta como fallo de ejecución. */
function codesOf(error: unknown): PublicAuditV2BrowserRunFailureCode[] {
  if (error instanceof PublicAuditV2BrowserContractError && error.issues.length > 0) return [...error.issues];
  return ["runtime_failed"];
}

/** Lee hasta el primer salto de línea sin acumular más que el máximo de entrada más un fragmento. */
async function readFirstLine(stream: AsyncIterable<unknown>): Promise<string> {
  const chunks: Buffer[] = [];
  let bytes = 0;
  for await (const chunk of stream) {
    const buffer = Buffer.isBuffer(chunk) ? chunk : Buffer.from(String(chunk), "utf8");
    chunks.push(buffer);
    bytes += buffer.byteLength;
    const text = Buffer.concat(chunks).toString("utf8");
    const newline = text.indexOf("\n");
    if (newline >= 0) return text.slice(0, newline);
    if (bytes > PUBLIC_AUDIT_V2_BROWSER_RUN_INPUT_MAX_BYTES) return text;
  }
  return Buffer.concat(chunks).toString("utf8");
}

async function main(): Promise<number> {
  return runPublicAuditV2BrowserExecutor({
    readInput: () => readFirstLine(process.stdin),
    writeLine: (line) => {
      process.stdout.write(line);
    },
    proxyUrl: process.env.DS_PRIVACY_PROXY_URL,
    observe: observePublicAuditV2BeforeChoice,
    createAfterObserve: () => createPublicAuditV2RejectAfterObserve(),
  });
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main().then(
    (code) => {
      process.exitCode = code;
    },
    () => {
      process.stdout.write(serializePublicAuditV2BrowserRunFailure(["runtime_failed"]));
      process.exitCode = PUBLIC_AUDIT_V2_EXECUTOR_EXIT_CODES.runtimeFailed;
    },
  );
}
