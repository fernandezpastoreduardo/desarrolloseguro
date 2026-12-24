import { resolvePublicAuditFindingCopyV1 } from "@desarrolloseguro/core/public-audit-published-copy-v1";
import {
  RECTIFICATION_ELEMENT,
  RECTIFICATION_HEADING,
  RECTIFICATION_TEXT,
  RECTIFICATION_UNDETERMINED_TEXT,
  rectificationElementText,
} from "../copy/rectification-copy.js";
import type { PublicAuditV2Rectification } from "../public-audit-v2-rectification.js";

/** Aviso previo al veredicto. No usa encabezado: el único `h1` del informe sigue siendo el del veredicto. */
export function RectificationNotice({ rectifications }: { rectifications: readonly PublicAuditV2Rectification[] }) {
  return (
    <div className="ds-audit-report__rectification" role="note">
      <p><strong>{RECTIFICATION_HEADING}</strong></p>
      {rectifications.map(({ reviewedAt, element }) => {
        const reviewed = new Date(reviewedAt);
        return (
          <p key={`${reviewedAt}:${JSON.stringify(element)}`}>
            {RECTIFICATION_TEXT.beforeDate}
            <time dateTime={reviewedAt}>{DATE.format(reviewed)}</time>
            {RECTIFICATION_TEXT.beforeTime}
            {TIME.format(reviewed)}
            {RECTIFICATION_TEXT.afterTime}
            {element === null ? RECTIFICATION_UNDETERMINED_TEXT : rectificationElementText(describeElement(element))}
          </p>
        );
      })}
    </div>
  );
}

const DATE = new Intl.DateTimeFormat("es-ES", { dateStyle: "medium", timeZone: "UTC" });
const TIME = new Intl.DateTimeFormat("es-ES", { timeStyle: "short", timeZone: "UTC" });

function describeElement(element: NonNullable<PublicAuditV2Rectification["element"]>): string {
  if (element.kind === "score") return RECTIFICATION_ELEMENT.score;
  return RECTIFICATION_ELEMENT[element.kind](resolvePublicAuditFindingCopyV1(element.findingCode).title);
}
