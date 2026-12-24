import { useEffect, useRef, useState } from "react";
import { submitAnalysisRequest, type PublicAuditV2RequestApi } from "../public-audit-v2-admission-submit.js";

/**
 * Pide de nuevo el análisis de un dominio y navega al trabajo admitido. Solo admite un envío a la vez y sigue
 * «pendiente» tras admitirlo, hasta que la navegación cambia de página.
 */
export function useRetryAnalysis(api: PublicAuditV2RequestApi, hostname: string, navigate: (href: string) => void) {
  const inFlight = useRef(false);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const release = (): void => {
    inFlight.current = false;
    setPending(false);
  };

  // Al volver atrás, el navegador puede restaurar la página tal como quedó: se libera el botón.
  useEffect(() => {
    const onPageShow = (event: PageTransitionEvent): void => { if (event.persisted) release(); };
    window.addEventListener("pageshow", onPageShow);
    return () => window.removeEventListener("pageshow", onPageShow);
  }, []);

  async function retry(): Promise<void> {
    if (inFlight.current) return;
    inFlight.current = true;
    setPending(true);
    setError(null);
    const result = await submitAnalysisRequest(api, hostname);
    if (result.ok) {
      navigate(result.href);
      return;
    }
    setError(result.message);
    release();
  }

  return { pending, error, retry };
}
