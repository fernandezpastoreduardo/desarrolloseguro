/**
 * Contrato de entrada del detector negativo de aviso de consentimiento (V2, T1). Lo produce la captura (T2) sobre el
 * documento renderizado; el detector no toca el navegador. `labelText` y los atributos solo sirven para clasificar y
 * nunca se emiten en la salida del detector.
 */

export const PUBLIC_AUDIT_V2_NOTICE_TRUNCATION_REASONS = ["tree", "dom", "budget", "time"] as const;

export type PublicAuditV2NoticeTruncationReason = (typeof PUBLIC_AUDIT_V2_NOTICE_TRUNCATION_REASONS)[number];

export type PublicAuditV2NoticeNode = {
  tag: string;
  id?: string;
  classes?: readonly string[];
  role?: string;
  ariaModal?: boolean;
  /** Texto visible o nombre accesible; solo para clasificar. */
  labelText?: string;
  children?: readonly PublicAuditV2NoticeNode[];
  /** Contenido de un shadow root abierto del nodo. */
  shadowRoot?: readonly PublicAuditV2NoticeNode[];
};

export type PublicAuditV2NoticeScope =
  | { kind: "document"; nodes: readonly PublicAuditV2NoticeNode[] }
  | { kind: "frame"; nodes: readonly PublicAuditV2NoticeNode[] }
  | { kind: "frame_inaccessible" };

export type PublicAuditV2NoticeSnapshot = {
  /** Motivo de truncado de la captura, o `null` si el recorrido llegó completo. */
  truncation: PublicAuditV2NoticeTruncationReason | null;
  /** Presencia de la API `__tcfapi` en el documento principal. */
  tcfApiPresent: boolean;
  /** Exactamente un `document` más los `frame` y `frame_inaccessible` del documento. */
  scopes: readonly PublicAuditV2NoticeScope[];
};
