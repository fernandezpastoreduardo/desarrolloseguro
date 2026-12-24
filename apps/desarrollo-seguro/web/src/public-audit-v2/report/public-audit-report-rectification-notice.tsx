import {
  RECTIFICATION_HEADING,
  RECTIFICATION_TEXT_AFTER_DATE,
  RECTIFICATION_TEXT_BEFORE_DATE,
} from "../copy/rectification-copy.js";
import type { PublicAuditV2Rectification } from "../public-audit-v2-rectification.js";
import { formatAuditDate } from "./public-audit-report-copy.js";

/** Aviso previo al veredicto. No usa encabezado: el único `h1` del informe sigue siendo el del veredicto. */
export function RectificationNotice({ rectification }: { rectification: PublicAuditV2Rectification }) {
  return (
    <div className="ds-audit-report__rectification" role="note">
      <p><strong>{RECTIFICATION_HEADING}</strong></p>
      <p>
        {RECTIFICATION_TEXT_BEFORE_DATE}
        <time dateTime={rectification.annotatedAt}>{formatAuditDate(rectification.annotatedAt)}</time>
        {RECTIFICATION_TEXT_AFTER_DATE}
      </p>
    </div>
  );
}
