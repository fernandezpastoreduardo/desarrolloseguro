import type { Frame, Page } from "playwright";
import { listCmpCatalogDomIds } from "./public-audit-v2-cmp-signature-catalog.js";
import { BrowserObservationError } from "./public-audit-v2-browser-state-readers.js";
import {
  DEFAULT_NOTICE_SNAPSHOT_LIMITS,
  type NoticeSnapshotLimits,
} from "./public-audit-v2-notice-snapshot-limits.js";
import {
  walkNoticeScope,
  type NoticeWalkInput,
  type NoticeWalkNode,
  type NoticeWalkResult,
  type NoticeWalkVocabulary,
} from "./public-audit-v2-notice-page-walk.js";
import type {
  PublicAuditV2NoticeNode,
  PublicAuditV2NoticeScope,
  PublicAuditV2NoticeSnapshot,
  PublicAuditV2NoticeTruncationReason,
} from "./public-audit-v2-notice-snapshot.js";
import { normalizeNoticeNodeLabels } from "./public-audit-v2-captured-text.js";
import {
  NOTICE_CONSENT_ATTRIBUTE_PATTERN,
  NOTICE_CONTROL_ROLES,
  NOTICE_CONTROL_TAGS,
  NOTICE_DIALOG_ROLES,
  NOTICE_GENERIC_CONTAINER_TAGS,
  NOTICE_REJECT_LABELS,
  normalizeNoticeLabel,
} from "./public-audit-v2-notice-vocabulary.js";

/**
 * Extractor del snapshot de aviso de consentimiento sobre la página ya cargada (V2, T2a). Solo lee el DOM renderizado:
 * no hace clic, no escribe en la página y no lee cookies ni almacenamiento. Produce el contrato que consume el
 * detector T1 (`detectPublicAuditV2Notice`).
 *
 * Ámbitos: el documento principal, los frames del mismo origen que el documento principal (con su shadow DOM abierto) y
 * un ámbito `frame_inaccessible` por cada frame de otro origen o que no se pueda leer. Un frame inaccesible nunca se
 * inspecciona: lo resolverá Luna visual en T1b.
 */

export type CaptureNoticeSnapshotInput = {
  page: Page;
  signal: AbortSignal;
  /** `true` si el evento `load` llegó dentro del presupuesto. Si no, la captura queda truncada por tiempo. */
  loadReached: boolean;
  /** Sobrescribe límites por defecto (pruebas). Sin valor, se usan `DEFAULT_NOTICE_SNAPSHOT_LIMITS`. */
  limits?: Partial<NoticeSnapshotLimits>;
};

/** Recuentos sin valores para diagnóstico interno. */
export type CaptureNoticeSnapshotCounts = {
  scopes: number;
  inaccessibleByOrigin: number;
  unreadableFrames: number;
  domElementsVisited: number;
  treeNodesEmitted: number;
};

export type CaptureNoticeSnapshotResult = {
  snapshot: PublicAuditV2NoticeSnapshot;
  counts: CaptureNoticeSnapshotCounts;
};

/** Captura el snapshot. Lanza `BrowserObservationError` si el documento principal no se puede leer. */
export async function captureNoticeSnapshot(input: CaptureNoticeSnapshotInput): Promise<CaptureNoticeSnapshotResult> {
  const limits: NoticeSnapshotLimits = { ...DEFAULT_NOTICE_SNAPSHOT_LIMITS, ...input.limits };
  throwIfAborted(input.signal);
  if (input.loadReached) await delay(limits.settleMs, input.signal);
  throwIfAborted(input.signal);

  const walkStarted = performance.now();
  const main = input.page.mainFrame();
  const mainOrigin = originOf(main.url());
  if (mainOrigin === null) throw new BrowserObservationError("observation_read_failed");
  const vocabulary = buildWalkVocabulary();
  const counts: CaptureNoticeSnapshotCounts = {
    scopes: 0,
    inaccessibleByOrigin: 0,
    unreadableFrames: 0,
    domElementsVisited: 0,
    treeNodesEmitted: 0,
  };
  let truncation: PublicAuditV2NoticeTruncationReason | null = input.loadReached ? null : "time";
  const scopes: PublicAuditV2NoticeScope[] = [];

  const walk = async (frame: Frame): Promise<NoticeWalkResult> => {
    const walkInput: NoticeWalkInput = {
      vocabulary,
      budgetMs: Math.max(0, limits.walkMs - (performance.now() - walkStarted)),
      treeNodesRemaining: Math.max(0, limits.treeNodes - counts.treeNodesEmitted),
      domElementsRemaining: Math.max(0, limits.domElements - counts.domElementsVisited),
      depth: limits.depth,
      labelRawChars: limits.labelRawChars,
    };
    const result = await frame.evaluate(walkNoticeScope, walkInput);
    counts.domElementsVisited += result.domElementsVisited;
    counts.treeNodesEmitted += result.treeNodesEmitted;
    return result;
  };

  // El documento principal es obligatorio: si no se puede leer, la observación falla (no hay snapshot parcial).
  let mainResult: NoticeWalkResult;
  try {
    mainResult = await walk(main);
  } catch {
    throw new BrowserObservationError("observation_read_failed");
  }
  counts.scopes += 1;
  scopes.push({ kind: "document", nodes: normalizeNoticeNodeLabels(withoutHiddenRejects(mainResult.nodes), limits.labelChars) });
  truncation ??= mainResult.truncation;
  const tcfApiPresent = await readTcfApiPresence(main);

  for (const frame of input.page.frames()) {
    if (frame === main) continue;
    throwIfAborted(input.signal);
    if (counts.scopes >= limits.scopes) {
      truncation ??= "budget";
      break;
    }
    counts.scopes += 1;
    const frameUrl = frame.url();
    const urlOrigin: string | null = frameUrl === "about:blank" || frameUrl === "about:srcdoc" ? mainOrigin : originOf(frameUrl);
    if (urlOrigin !== mainOrigin) {
      counts.inaccessibleByOrigin += 1;
      scopes.push({ kind: "frame_inaccessible" });
      continue;
    }
    // El origen real del frame se confirma dentro de él: un frame sandbox tiene origen opaco aunque su URL coincida.
    const frameOrigin = await frame.evaluate(() => location.origin).catch(() => null);
    if (frameOrigin !== mainOrigin) {
      counts.inaccessibleByOrigin += 1;
      scopes.push({ kind: "frame_inaccessible" });
      continue;
    }
    let frameResult: NoticeWalkResult;
    try {
      frameResult = await walk(frame);
    } catch {
      counts.unreadableFrames += 1;
      scopes.push({ kind: "frame_inaccessible" });
      continue;
    }
    truncation ??= frameResult.truncation;
    scopes.push({ kind: "frame", nodes: normalizeNoticeNodeLabels(withoutHiddenRejects(frameResult.nodes), limits.labelChars) });
  }

  return {
    snapshot: { truncation, tcfApiPresent, scopes },
    counts,
  };
}

/**
 * Un rechazo que no se renderiza (p. ej. dentro de un panel cerrado) no se ofrece a quien visita: se conserva el nodo y se
 * retira su etiqueta, para que no cuente como «hay un control de rechazo».
 */
function withoutHiddenRejects(nodes: readonly NoticeWalkNode[]): PublicAuditV2NoticeNode[] {
  return nodes.map(({ notRendered, labelText, children, shadowRoot, ...node }) => ({
    ...node,
    ...(labelText === undefined || (notRendered === true && NOTICE_REJECT_LABELS.has(normalizeNoticeLabel(labelText)))
      ? {} : { labelText }),
    ...(children === undefined ? {} : { children: withoutHiddenRejects(children) }),
    ...(shadowRoot === undefined ? {} : { shadowRoot: withoutHiddenRejects(shadowRoot) }),
  }));
}

function buildWalkVocabulary(): NoticeWalkVocabulary {
  return {
    consentPattern: { source: NOTICE_CONSENT_ATTRIBUTE_PATTERN.source, flags: NOTICE_CONSENT_ATTRIBUTE_PATTERN.flags },
    dialogRoles: [...NOTICE_DIALOG_ROLES],
    genericContainerTags: [...NOTICE_GENERIC_CONTAINER_TAGS],
    controlTags: [...NOTICE_CONTROL_TAGS],
    controlRoles: [...NOTICE_CONTROL_ROLES],
    catalogDomIds: listCmpCatalogDomIds(),
  };
}

/** Presencia de la API TCF en el documento principal: solo se comprueba que exista la función, nunca su contenido. */
async function readTcfApiPresence(main: Frame): Promise<boolean> {
  return withDeadline(
    main.evaluate(() => typeof (globalThis as Record<string, unknown>).__tcfapi === "function"),
    SMALL_EVALUATE_DEADLINE_MS,
  );
}

/** Plazo de cada evaluación pequeña de la página: una página ocupada no bloquea la captura más allá de este límite. */
const SMALL_EVALUATE_DEADLINE_MS = 5_000;

/** Espera `work` como mucho `ms`; si vence, rechaza con el fallo de lectura de la observación (no supone ausencia). */
export function withDeadline<T>(work: Promise<T>, ms: number): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const deadline = new Promise<never>((_resolve, reject) => {
    timer = setTimeout(() => reject(new BrowserObservationError("observation_read_failed")), ms);
  });
  return Promise.race([work, deadline]).finally(() => clearTimeout(timer));
}

function originOf(url: string): string | null {
  try {
    const parsed = new URL(url);
    return parsed.protocol === "http:" || parsed.protocol === "https:" ? parsed.origin : null;
  } catch {
    return null;
  }
}

function throwIfAborted(signal: AbortSignal): void {
  if (signal.aborted) throw new BrowserObservationError("observation_aborted");
}

function delay(ms: number, signal: AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    if (signal.aborted) {
      reject(new BrowserObservationError("observation_aborted"));
      return;
    }
    const onAbort = (): void => {
      clearTimeout(timer);
      reject(new BrowserObservationError("observation_aborted"));
    };
    const timer = setTimeout(() => {
      signal.removeEventListener("abort", onAbort);
      resolve();
    }, ms);
    signal.addEventListener("abort", onAbort, { once: true });
  });
}
