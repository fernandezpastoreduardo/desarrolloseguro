import { createRoot } from "react-dom/client";
import { publishReviewRequestCopy } from "../../src/public-audit-v2/copy/review-request-copy.js";
import { ReviewRequestGate } from "../../src/public-audit-v2/review-request/review-request-gate.js";
import "../../src/app-theme.scss";

// Montaje aislado con textos de relleno para los que aún no están aprobados: el producto no los muestra.
const copy = publishReviewRequestCopy({
  heading: null,
  rightsChannel: "canal-de-prueba@example.com",
  submit: "Texto de prueba: enviar",
  factualErrorOption: "Texto de prueba: error",
  otherReviewOption: "Texto de prueba: otra",
  sendFailed: "Texto de prueba: no enviado",
});
const hostname = new URLSearchParams(location.search).get("host") ?? "example.org";

const preferLight = window.matchMedia("(prefers-color-scheme: light)").matches;
document.documentElement.setAttribute("data-theme", preferLight ? "light" : "dark");

const root = document.getElementById("root");
if (root === null) throw new Error("harness_root_missing");
createRoot(root).render(
  <main aria-label="Prueba aislada del formulario de revisión">
    <ReviewRequestGate reportId="123e4567-e89b-42d3-a456-426614174200" hostname={hostname} copy={copy} />
  </main>,
);
