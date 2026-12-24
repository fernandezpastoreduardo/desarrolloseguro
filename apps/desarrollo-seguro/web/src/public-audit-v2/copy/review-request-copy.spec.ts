import { describe, expect, it } from "vitest";
import {
  APPROVED_REVIEW_REQUEST_COPY,
  PENDING_REVIEW_REQUEST_TEXTS,
  PUBLISHED_REVIEW_REQUEST_COPY,
  publishReviewRequestCopy,
} from "./review-request-copy.js";

const COMPLETE = {
  heading: null,
  rightsChannel: "canal@example.com",
  submit: "Prueba: enviar",
  factualErrorOption: "Prueba: error",
  otherReviewOption: "Prueba: otra",
  sendFailed: "Prueba: fallo",
};

describe("review request copy", () => {
  it("keeps the approved labels, notice and acknowledgement literal (dictámenes 38 y 39)", () => {
    expect(APPROVED_REVIEW_REQUEST_COPY).toMatchObject({
      hostnameLabel: "Dominio o informe afectado",
      reasonLabel: "Motivo de la solicitud",
      typeLabel: "Tipo de solicitud",
      emailLabel: "Correo de contacto",
      evidenceLabel: "Evidencia adicional, opcional",
      notice: "Las solicitudes serán revisadas conforme a la información disponible y a los criterios de DesarrolloSeguro. Se comunicará el resultado de la revisión cuando se haya podido valorar la solicitud. La presentación de una solicitud no implica la retirada o modificación automática del informe.",
      acknowledgement: "Hemos recibido tu solicitud de revisión. La analizaremos y te comunicaremos el resultado cuando finalice la comprobación. Si la solicitud se refiere a derechos de protección de datos, se aplicarán los plazos previstos por la normativa aplicable.",
    });
  });

  it("publishes nothing while any required text is pending", () => {
    expect(PUBLISHED_REVIEW_REQUEST_COPY).toBeNull();
    expect(publishReviewRequestCopy(PENDING_REVIEW_REQUEST_TEXTS)).toBeNull();
    for (const key of ["rightsChannel", "submit", "factualErrorOption", "otherReviewOption", "sendFailed"] as const) {
      expect(publishReviewRequestCopy({ ...COMPLETE, [key]: null }), key).toBeNull();
    }
  });

  it("builds the policy with the confirmed rights channel once every text exists", () => {
    const copy = publishReviewRequestCopy(COMPLETE);
    expect(copy?.policy).toContain("DesarrolloSeguro tratará los datos facilitados en este formulario");
    expect(copy?.policy).toContain("Los datos se conservarán durante 12 meses desde el cierre de la solicitud");
    expect(copy?.policy.endsWith("mediante canal@example.com.")).toBe(true);
    expect(copy?.policy).not.toContain("[");
  });
});
