import { lazy, Suspense, useEffect, useState } from "react";
import { reviewRequestApi, type ReviewRequestApi } from "./review-request-api.js";

// El formulario y sus textos van en su propio paquete: no se descarga mientras la bandera esté apagada.
const ReviewRequestForm = lazy(async () => ({ default: (await import("./review-request-form.js")).ReviewRequestForm }));

type Props = { reportId: string; hostname: string; api?: ReviewRequestApi };

/** Solo se muestra si el backend responde que la bandera está encendida (apagada por defecto). */
export function ReviewRequestGate({ reportId, hostname, api = reviewRequestApi }: Props) {
  const [enabled, setEnabled] = useState(false);
  useEffect(() => {
    let active = true;
    void api.isEnabled().then((value) => {
      if (active) setEnabled(value);
    });
    return () => { active = false; };
  }, [api]);

  if (!enabled) return null;
  return (
    <Suspense fallback={null}>
      <ReviewRequestForm key={reportId} reportId={reportId} hostname={hostname} api={api} />
    </Suspense>
  );
}
