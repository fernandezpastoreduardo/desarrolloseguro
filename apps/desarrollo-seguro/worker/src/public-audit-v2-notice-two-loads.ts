import {
  observePublicAuditV2BeforeChoice,
  type ObservePublicAuditV2BeforeChoiceOptions,
} from "./public-audit-v2-browser-observation.js";
import type { PublicAuditV2BrowserObservation } from "./public-audit-v2-browser-observation-types.js";
import type { PublicAuditV2NoticeSnapshot } from "./public-audit-v2-notice-snapshot.js";
import {
  compareNoticeLoads,
  notRunNoticeTwoLoads,
  type NoticeLoadReading,
  type NoticeTwoLoadsResult,
} from "./public-audit-v2-notice-two-loads-compare.js";
import { readNoticeLoad } from "./public-audit-v2-notice-two-loads-load-reading.js";

/**
 * Orquestador de dos cargas independientes para la ausencia de aviso (V2, T2b; spec `public-audit-v2-no-notice-cookies.md`,
 * sección 3, E3 a E5). Apagado por defecto: con `enabled` distinto de `true` no abre ningún navegador y devuelve
 * `not_run`. Con la opción encendida lanza dos observaciones, cada una con su navegador nuevo y sin estado compartido,
 * y compara sus lecturas. No interactúa con la página, no puntúa y no se conecta al informe.
 */

export type ObserveBeforeChoiceFn = (options: ObservePublicAuditV2BeforeChoiceOptions) => Promise<PublicAuditV2BrowserObservation>;

export type RunNoticeTwoLoadsInput = {
  /** Opción de activación. Ausente o `false` = no se ejecuta nada. */
  enabled?: boolean;
  targetUrl: string;
  /** Proxy de egreso obligatorio, igual que en la observación. */
  proxyUrl: string;
  signal: AbortSignal;
  /** Observación inyectable (pruebas). Por defecto, la observación real con Chromium. */
  observe?: ObserveBeforeChoiceFn;
};

export async function runPublicAuditV2NoticeTwoLoads(input: RunNoticeTwoLoadsInput): Promise<NoticeTwoLoadsResult> {
  if (input.enabled !== true) return notRunNoticeTwoLoads();
  const observe = input.observe ?? observePublicAuditV2BeforeChoice;
  // Las dos cargas no comparten navegador, contexto ni estado: pueden ejecutarse en paralelo.
  const [first, second] = await Promise.all([runOneLoad(input, observe), runOneLoad(input, observe)]);
  return compareNoticeLoads([first, second]);
}

async function runOneLoad(input: RunNoticeTwoLoadsInput, observe: ObserveBeforeChoiceFn): Promise<NoticeLoadReading> {
  let snapshot: PublicAuditV2NoticeSnapshot | undefined;
  const observation = await observe({
    targetUrl: input.targetUrl,
    proxyUrl: input.proxyUrl,
    signal: input.signal,
    noticeSnapshot: {
      onSnapshot: (captured) => {
        snapshot = captured;
      },
    },
  });
  return readNoticeLoad(observation, snapshot);
}
