import type { PrivateReviewPublicV2 } from "@desarrolloseguro/core/private-review-public-v2";
import { PRIVATE_REVIEW_COPY } from "../public-audit-v2/copy/private-review-copy.js";
import { PrivateReviewContent } from "../public-audit-v2/report/private-review-content.js";

/** Revisión interna en V1: solo el resultado global (spec public-audit-v2-private-review.md, «V1»). */
export function InternalAuditSummary({ result }: { result: PrivateReviewPublicV2 }) {
  return (
    <section className="ds-portal__internal-audit" aria-labelledby="internal-audit-heading">
      <h3 id="internal-audit-heading">{PRIVATE_REVIEW_COPY.heading}</h3>
      <PrivateReviewContent review={result} />
    </section>
  );
}
