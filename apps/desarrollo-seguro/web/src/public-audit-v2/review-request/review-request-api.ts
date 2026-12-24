const ROUTE = "/api/desarrollo-seguro/v1/public-audit-v2/review-requests";

export type ReviewRequestBody = {
  hostname: string;
  reportReference: string;
  requestType: "factual_error" | "other_review";
  reason: string;
  contactEmail: string;
  evidence?: string;
};

export type ReviewRequestApi = {
  isEnabled(): Promise<boolean>;
  submit(body: ReviewRequestBody): Promise<boolean>;
};

export function createReviewRequestApi(fetchImpl: typeof fetch = (...args) => globalThis.fetch(...args)): ReviewRequestApi {
  return {
    // Cualquier respuesta distinta de la afirmativa (404 con la bandera apagada, red, HTML) deja el formulario oculto.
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
        return response.status === 202;
      } catch {
        return false;
      }
    },
  };
}

export const reviewRequestApi = createReviewRequestApi();
