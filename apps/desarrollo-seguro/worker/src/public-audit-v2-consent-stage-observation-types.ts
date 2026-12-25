/**
 * Entradas del adaptador de observación a la etapa de consentimiento (T2a de `public-audit-v2-mvp-integration.md`).
 * Son la observación real que produce el procesador de navegador V2 para cada carga previa a elegir, más el estado de la
 * política de cookies. El adaptador no abre navegadores ni lee páginas: solo reduce estos datos a `ConsentStageInput`.
 */
import type { PublicAuditV2BrowserObservation } from "./public-audit-v2-browser-observation-types.js";
import type { PublicAuditV2ConsentControlNode } from "./public-audit-v2-consent-control-candidates.js";
import type { PublicAuditV2Viewport } from "./public-audit-v2-consent-reject-visibility.js";
import type { UnrecognizedKeyDeclaration } from "./public-audit-v2-consent-stage-types.js";
import type { PublicAuditV2NoticeSnapshot } from "./public-audit-v2-notice-snapshot.js";

/** Referencia mínima a una cookie o clave de almacenamiento: solo lo necesario para reconocerla. Nunca sale del adaptador. */
export type ConsentStageKeyRef = {
  readonly name: string;
  readonly domain: string;
};

/**
 * Observación de una carga previa a elegir (D1 a D4, D8 y D9 de la spec de consentimiento).
 * - `browser`: observación de la portada (cookies, almacenamiento y estado de carga).
 * - `snapshot`: captura del documento de la carga; de ella sale el motivo de truncado. Ausente si no se capturó.
 * - `storageReadComplete`: marca de completitud de la lectura de almacenamiento (D4). Ausente equivale a no completa.
 * - `controlNodes`: nodos del DOM renderizado que puede clasificar el detector de controles (D8).
 * - `ambiguousCorroborated`: corroboración contextual de los controles `ambiguous` de esta carga (dictamen #13, 2.a).
 */
export type ConsentStageLoadObservation = {
  readonly browser: PublicAuditV2BrowserObservation;
  readonly snapshot: PublicAuditV2NoticeSnapshot | undefined;
  readonly cleanProfile: boolean;
  readonly passiveObservation: boolean;
  readonly storageReadComplete?: boolean;
  readonly controlNodes: ReadonlyArray<PublicAuditV2ConsentControlNode>;
  readonly viewport: PublicAuditV2Viewport | null;
  readonly ambiguousCorroborated: boolean;
};

/**
 * Estado de la política de cookies con lo necesario para declarar las cookies no reconocidas (dictamen #12, D10).
 * `read` es el único estado que aporta declaraciones: `declarationOf` devuelve la declaración de cada cookie o clave no
 * reconocida según la política leída. Con cualquier otro estado, todas se tratan como no declaradas (sección 9, Q6).
 */
export type ConsentStageCookiePolicyObservation =
  | { readonly state: "disabled" | "located_unread" | "not_located" }
  | {
      readonly state: "read";
      readonly declarationOf: (key: ConsentStageKeyRef) => UnrecognizedKeyDeclaration;
      /** Finalidad técnica o de preferencias que declara el sitio, para atribuirla. Ausente = no se leyó ninguna. */
      readonly statedPurposeOf?: (key: ConsentStageKeyRef) => "technical" | "preferences" | null;
    };

/**
 * Observación completa de la etapa: las dos cargas previas a elegir, en orden de ejecución, y la política de cookies.
 * La observación posterior al rechazo no forma parte de la entrada: la etapa describe lo que hay antes de elegir (D1, D4).
 */
export type ConsentStageObservation = {
  readonly loads: readonly [ConsentStageLoadObservation, ConsentStageLoadObservation];
  readonly cookiePolicy: ConsentStageCookiePolicyObservation;
};
