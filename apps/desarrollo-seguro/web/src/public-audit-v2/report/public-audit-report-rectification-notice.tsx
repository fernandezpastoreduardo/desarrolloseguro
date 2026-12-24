import { resolvePublicAuditFindingCopyV1 } from "@desarrolloseguro/core/public-audit-published-copy-v1";
import {
  RECTIFICATION_ELEMENT,
  RECTIFICATION_HEADING,
  RECTIFICATION_TEXT,
  RECTIFICATION_UNDETERMINED_TEXT,
  rectificationElementText,
  SITE_CHANGE_TEXT,
} from "../copy/rectification-copy.js";
import type { PublicAuditV2Rectification } from "../public-audit-v2-rectification.js";

/**
 * Avisos previos al veredicto. No usan encabezado: el único `h1` del informe sigue siendo el del veredicto. El cambio
 * posterior del sitio va aparte y sin el rótulo de rectificación (dictamen 34, C2).
 */
export function RectificationNotice({ rectifications }: { rectifications: readonly PublicAuditV2Rectification[] }) {
  const marks = rectifications.filter(({ siteChange }) => !siteChange);
  return (
    <>
      {marks.length > 0 && (
        <div className="ds-audit-report__rectification" role="note">
          <p><strong>{RECTIFICATION_HEADING}</strong></p>
          {marks.map(({ reviewedAt, element }) => (
            <RectificationParagraph key={`${reviewedAt}:${JSON.stringify(element)}`} reviewedAt={reviewedAt} element={element} />
          ))}
        </div>
      )}
      {marks.length < rectifications.length && (
        <div className="ds-audit-report__rectification" role="note">
          <p>{SITE_CHANGE_TEXT}</p>
        </div>
      )}
    </>
  );
}

function RectificationParagraph({ reviewedAt, element }: Pick<PublicAuditV2Rectification, "reviewedAt" | "element">) {
  const reviewed = new Date(reviewedAt);
  return (
    <p>
      {RECTIFICATION_TEXT.beforeDate}
      <time dateTime={reviewedAt}>{DATE.format(reviewed)}</time>
      {RECTIFICATION_TEXT.beforeTime}
      {TIME.format(reviewed)}
      {RECTIFICATION_TEXT.afterTime}
      {element === null ? RECTIFICATION_UNDETERMINED_TEXT : rectificationElementText(describeElement(element))}
    </p>
  );
}

const DATE = new Intl.DateTimeFormat("es-ES", { dateStyle: "medium", timeZone: "UTC" });
const TIME = new Intl.DateTimeFormat("es-ES", { timeStyle: "short", timeZone: "UTC" });

function describeElement(element: NonNullable<PublicAuditV2Rectification["element"]>): string {
  if (element.kind === "score") return RECTIFICATION_ELEMENT.score;
  return RECTIFICATION_ELEMENT[element.kind](resolvePublicAuditFindingCopyV1(element.findingCode).title);
}
