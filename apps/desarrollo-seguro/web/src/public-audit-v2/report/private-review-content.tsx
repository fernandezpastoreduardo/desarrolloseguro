import type { PrivateReviewPublicV2 } from "@desarrolloseguro/core/private-review-public-v2";
import { PRIVATE_REVIEW_COPY } from "../copy/private-review-copy.js";

const DAY = new Intl.DateTimeFormat("es-ES", { dateStyle: "long", timeZone: "UTC" });

/** Cuándo, resultado global y a quién se atribuye. Lo comparten V1 y V2. */
export function PrivateReviewContent({ review }: { review: PrivateReviewPublicV2 }) {
  return (
    <>
      <dl>
        <dt>{PRIVATE_REVIEW_COPY.dateLabel}</dt>
        <dd><time dateTime={review.reviewedOn}>{DAY.format(new Date(`${review.reviewedOn}T00:00:00.000Z`))}</time></dd>
        <dt>{PRIVATE_REVIEW_COPY.outcomeLabel}</dt>
        <dd>{PRIVATE_REVIEW_COPY.outcomes[review.outcome]}</dd>
      </dl>
      <p>{PRIVATE_REVIEW_COPY.attribution}</p>
    </>
  );
}
