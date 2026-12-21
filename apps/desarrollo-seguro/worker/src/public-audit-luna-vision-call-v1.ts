import type {
  PublicAuditLunaVisionCaptureOutputV1,
  PublicAuditLunaVisionFailureCodeV1,
  PublicAuditLunaVisionInputV1,
  PublicAuditLunaVisionLoadV1,
} from "@desarrolloseguro/core";
import { buildPublicAuditLunaVisionRequestBodyV1 } from "./public-audit-luna-vision-request-v1.js";
import { readPublicAuditLunaVisionCapturesV1 } from "./public-audit-luna-vision-response-reader-v1.js";
import { PublicAuditLunaVisionCallFailureV1 } from "./public-audit-luna-vision-call-failure-v1.js";

const RESPONSES_URL = "https://api.openai.com/v1/responses";

export type PublicAuditLunaVisionCallDependenciesV1 = {
  apiKey: string;
  fetchImpl?: typeof fetch;
};

export type PublicAuditLunaVisionCallRequestV1 = {
  input: PublicAuditLunaVisionInputV1;
  load: PublicAuditLunaVisionLoadV1;
  timeoutMs: number;
};

export type PublicAuditLunaVisionCallOutcomeV1 =
  | { status: "classified"; captures: PublicAuditLunaVisionCaptureOutputV1[] }
  | { status: "failed"; failureCode: PublicAuditLunaVisionFailureCodeV1 };

/**
 * Un intento de llamada a Luna visual para una carga. Ejecuta el POST con `redirect: "error"`, la clave solo en
 * `Authorization` y un límite de `timeoutMs` que se aplica también si el `fetch` inyectado ignora la cancelación.
 * Devuelve el resultado clasificado o el código de fallo; nunca lanza por fallos de proveedor o de red.
 */
export async function requestPublicAuditLunaVisionLoadV1(
  dependencies: PublicAuditLunaVisionCallDependenciesV1,
  request: PublicAuditLunaVisionCallRequestV1,
): Promise<PublicAuditLunaVisionCallOutcomeV1> {
  const fetchImpl = dependencies.fetchImpl ?? fetch;
  const controller = new AbortController();
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<never>((_, reject) => {
    timer = setTimeout(() => {
      reject(new PublicAuditLunaVisionCallFailureV1("model_timeout"));
      controller.abort();
    }, request.timeoutMs);
  });

  try {
    const captures = await Promise.race([
      performAttempt(fetchImpl, dependencies.apiKey, request, controller.signal),
      timeout,
    ]);
    return { status: "classified", captures };
  } catch (error) {
    return { status: "failed", failureCode: failureCodeOf(error) };
  } finally {
    clearTimeout(timer);
  }
}

async function performAttempt(
  fetchImpl: typeof fetch,
  apiKey: string,
  request: PublicAuditLunaVisionCallRequestV1,
  signal: AbortSignal,
): Promise<PublicAuditLunaVisionCaptureOutputV1[]> {
  const response = await fetchImpl(RESPONSES_URL, {
    method: "POST",
    redirect: "error",
    headers: {
      authorization: `Bearer ${apiKey}`,
      "content-type": "application/json",
    },
    body: buildPublicAuditLunaVisionRequestBodyV1(request.input),
    signal,
  }).catch(() => {
    throw new PublicAuditLunaVisionCallFailureV1("model_unavailable");
  });

  if (!response.ok) {
    void response.body?.cancel().catch(() => undefined);
    throw new PublicAuditLunaVisionCallFailureV1("model_unavailable");
  }
  return readPublicAuditLunaVisionCapturesV1(response, request.load);
}

function failureCodeOf(error: unknown): PublicAuditLunaVisionFailureCodeV1 {
  if (error instanceof PublicAuditLunaVisionCallFailureV1) return error.failureCode;
  return "model_unavailable";
}
