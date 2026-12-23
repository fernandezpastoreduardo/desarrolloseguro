/**
 * Límites de la captura del snapshot de aviso de consentimiento (V2, T2a). Son constantes con nombre: superar cualquiera
 * de ellos produce `truncation` en el snapshot, y el detector (T1) no acredita ausencia con truncado.
 */

/** Ventana fija tras el evento `load` antes de recorrer el documento (E2 de la spec no-notice-cookies). */
export const NOTICE_SNAPSHOT_SETTLE_MS = 5_000;

/** Tiempo máximo del recorrido del documento principal y de sus frames accesibles, sin contar la ventana de 5 s. */
export const MAX_NOTICE_WALK_MS = 10_000;

/** Nodos emitidos en el snapshot, sumando todos los ámbitos (`truncation: "tree"`). */
export const MAX_NOTICE_TREE_NODES = 2_000;

/** Elementos DOM visitados, sumando todos los ámbitos incluido el shadow DOM abierto (`truncation: "dom"`). */
export const MAX_NOTICE_DOM_ELEMENTS = 50_000;

/** Profundidad máxima del recorrido; superarla cuenta como truncado por DOM (`truncation: "dom"`). */
export const MAX_NOTICE_DEPTH = 64;

/** Ámbitos inspeccionados: documento principal más frames accesibles (`truncation: "budget"`). */
export const MAX_NOTICE_SCOPES = 32;

/** Caracteres de la etiqueta visible o nombre accesible de un control, ya normalizados. Solo para clasificar. */
export const MAX_NOTICE_LABEL_CHARS = 64;

/** Caracteres leídos del DOM antes de normalizar (saltos de línea y sangrías incluidos). Nunca se publican. */
export const MAX_NOTICE_LABEL_RAW_CHARS = 512;

export type NoticeSnapshotLimits = {
  settleMs: number;
  walkMs: number;
  treeNodes: number;
  domElements: number;
  depth: number;
  scopes: number;
  labelChars: number;
  labelRawChars: number;
};

export const DEFAULT_NOTICE_SNAPSHOT_LIMITS: NoticeSnapshotLimits = {
  settleMs: NOTICE_SNAPSHOT_SETTLE_MS,
  walkMs: MAX_NOTICE_WALK_MS,
  treeNodes: MAX_NOTICE_TREE_NODES,
  domElements: MAX_NOTICE_DOM_ELEMENTS,
  depth: MAX_NOTICE_DEPTH,
  scopes: MAX_NOTICE_SCOPES,
  labelChars: MAX_NOTICE_LABEL_CHARS,
  labelRawChars: MAX_NOTICE_LABEL_RAW_CHARS,
};
