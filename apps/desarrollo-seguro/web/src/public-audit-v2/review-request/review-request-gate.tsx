import { lazy, Suspense, useEffect, useState } from "react";
import { PUBLISHED_REVIEW_REQUEST_COPY, type ReviewRequestCopy } from "../copy/review-request-copy.js";
import { reviewRequestApi, type ReviewRequestApi } from "./review-request-api.js";

// El formulario va en su propio paquete: no se descarga mientras no se pueda mostrar.
const ReviewRequestForm = lazy(async () => ({ default: (await import("./review-request-form.js")).ReviewRequestForm }));

type Props = { reportId: string; hostname: string; api?: ReviewRequestApi; copy?: ReviewRequestCopy | null };

/** Doble condición: textos aprobados completos y backend encendido. Sin la primera ni siquiera se consulta. */
export function ReviewRequestGate({ reportId, hostname, api = reviewRequestApi, copy = PUBLISHED_REVIEW_REQUEST_COPY }: Props) {
  const [enabled, setEnabled] = useState(false);
  useEffect(() => {
    if (copy === null) return undefined;
    let active = true;
    void api.isEnabled().then((value) => {
      if (active) setEnabled(value);
    });
    return () => { active = false; };
  }, [api, copy]);

  if (copy === null || !enabled) return null;
  return (
    <Suspense fallback={null}>
      <ReviewRequestForm key={reportId} reportId={reportId} hostname={hostname} api={api} copy={copy} />
    </Suspense>
  );
}
