const ROUTE = "/api/desarrollo-seguro/v1/public-audit-v2/review-requests";

export type ReviewRequestBody = {
  hostname: string;
  reportReference: string;
  requestType: "factual_error" | "other_review";
  reason: string;
  contactEmail: string;
  evidence?: string;
};

// received: 202. rejected: el servidor rechazó los datos (400). limited: límite de envíos (429). failed: red, HTML o cualquier otra respuesta.
export type SubmitOutcome = "received" | "rejected" | "limited" | "failed";

export type ReviewRequestApi = {
  isEnabled(): Promise<boolean>;
  submit(body: ReviewRequestBody): Promise<SubmitOutcome>;
};

export function outcomeOfStatus(status: number): SubmitOutcome {
  if (status === 202) return "received";
  if (status === 400) return "rejected";
  if (status === 429) return "limited";
  return "failed";
}

export function createReviewRequestApi(fetchImpl: typeof fetch = (...args) => globalThis.fetch(...args)): ReviewRequestApi {
  return {
    // Con la bandera apagada el backend responde 200 {enabled:false}. Cualquier respuesta distinta de la afirmativa (404 de una API antigua, red, HTML) deja el formulario oculto.
    async isEnabled() {
      try {
        const response = await fetchImpl(`${ROUTE}/availability`, { method: "GET", headers: { Accept: "application/json" }, credentials: "omit", cache: "no-store" });
        if (response.status !== 200) return false;
        const body: unknown = await response.json();
        return typeof body === "object" && body !== null && (body as { enabled?: unknown }).enabled === true;
      } catch {
        return false;
      }
    },
    async submit(body) {
      try {
        const response = await fetchImpl(ROUTE, {
          method: "POST",
          headers: { "Content-Type": "application/json", Accept: "application/json" },
          credentials: "omit",
          cache: "no-store",
          body: JSON.stringify(body),
        });
        return outcomeOfStatus(response.status);
      } catch {
        return "failed";
      }
    },
  };
}

export const reviewRequestApi = createReviewRequestApi();
