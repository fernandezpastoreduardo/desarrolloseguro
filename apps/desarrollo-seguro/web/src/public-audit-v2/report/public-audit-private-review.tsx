import { useEffect, useState } from "react";
import type { PrivateReviewPublicV2 } from "@desarrolloseguro/core/private-review-public-v2";
import { PRIVATE_REVIEW_COPY } from "../copy/private-review-copy.js";
import "./public-audit-private-review.scss";

export type PrivateReviewSource = {
  reportId: string;
  /** `null`: el servidor no publica resumen para este informe. */
  load(reportId: string): Promise<PrivateReviewPublicV2 | null>;
};

const DAY = new Intl.DateTimeFormat("es-ES", { dateStyle: "long", timeZone: "UTC" });

/** Bloque aparte del informe: si no hay resumen o falla su lectura, no se muestra y el informe sigue igual. */
export function PublicAuditPrivateReview({ reportId, load }: PrivateReviewSource) {
  const [review, setReview] = useState<PrivateReviewPublicV2 | null>(null);

  useEffect(() => {
    let active = true;
    setReview(null);
    load(reportId).then(
      (loaded) => { if (active) setReview(loaded); },
      () => { /* El fallo queda en el log del servidor y en la red; aquí no hay nada que publicar. */ },
    );
    return () => { active = false; };
  }, [reportId, load]);

  if (review === null) return null;
  return (
    <section className="ds-audit-private-review" aria-labelledby="ds-audit-private-review-heading">
      <h2 id="ds-audit-private-review-heading">{PRIVATE_REVIEW_COPY.heading}</h2>
      <dl>
        <dt>{PRIVATE_REVIEW_COPY.dateLabel}</dt>
        <dd><time dateTime={review.reviewedOn}>{DAY.format(new Date(`${review.reviewedOn}T00:00:00.000Z`))}</time></dd>
        <dt>{PRIVATE_REVIEW_COPY.outcomeLabel}</dt>
        <dd>{PRIVATE_REVIEW_COPY.outcomes[review.outcome]}</dd>
      </dl>
      <p>{PRIVATE_REVIEW_COPY.attribution}</p>
    </section>
  );
}
