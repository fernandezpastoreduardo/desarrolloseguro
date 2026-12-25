import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { REVIEW_REQUEST_COPY } from "./review-request-copy.js";

// Vitest se ejecuta desde apps/desarrollo-seguro/web.
const REPOSITORY_ROOT = resolve(process.cwd(), "../../..");
const repositoryFile = (path: string): string => readFileSync(resolve(REPOSITORY_ROOT, path), "utf8");
const POLICY = "DesarrolloSeguro tratará los datos facilitados en este formulario, como el dominio, el correo de contacto y el motivo de la solicitud, para gestionar, revisar y responder a solicitudes de corrección, retirada o aclaración de informes, así como para documentar las decisiones adoptadas y defender posibles reclamaciones. La base jurídica será el interés legítimo de gestionar la integridad de los informes y, cuando la solicitud constituya el ejercicio de derechos de protección de datos, el cumplimiento de las obligaciones previstas en el RGPD. Los datos se conservarán durante 12 meses desde el cierre de la solicitud, salvo que exista una reclamación, investigación o deber legal que justifique una conservación adicional. Podrán acceder a ellos los proveedores que presten servicios de correo, almacenamiento o soporte bajo instrucciones de DesarrolloSeguro. Puedes ejercer tus derechos de acceso, rectificación, supresión, oposición, limitación y los demás reconocidos por la normativa aplicable mediante contacto@desarrolloseguro.org.";

describe("review request copy", () => {
  it("keeps the approved literals (dictámenes 38, 39 and 40)", () => {
    expect(REVIEW_REQUEST_COPY).toEqual({
      heading: "Solicitar la revisión o retirada de un informe",
      hostnameLabel: "Dominio o informe afectado",
      typeLabel: "Tipo de solicitud",
      factualErrorOption: "Solicitar corrección por error factual",
      otherReviewOption: "Solicitar otra revisión",
      reasonLabel: "Motivo de la solicitud",
      emailLabel: "Correo de contacto",
      evidenceLabel: "Evidencia adicional, opcional",
      submit: "Enviar solicitud",
      serverRejected: "No se pudo enviar la solicitud porque el servidor rechazó el envío. Inténtalo de nuevo más tarde. Si el problema continúa, puedes escribir a contacto@desarrolloseguro.org.",
      sendLimited: "Se ha alcanzado el límite de solicitudes permitido. Inténtalo de nuevo más tarde. Si necesitas aportar información adicional, puedes escribir a contacto@desarrolloseguro.org.",
      sendFailed: "No se pudo enviar la solicitud. Inténtalo de nuevo más tarde o escribe a contacto@desarrolloseguro.org.",
      notice: "Las solicitudes serán revisadas conforme a la información disponible y a los criterios de DesarrolloSeguro. Se comunicará el resultado de la revisión cuando se haya podido valorar la solicitud. La presentación de una solicitud no implica la retirada o modificación automática del informe.",
      acknowledgement: "Solicitud enviada. Se revisará conforme a la información recibida y se comunicará el resultado cuando finalice la comprobación. Si la solicitud constituye un ejercicio de derechos de protección de datos, se aplicarán los plazos previstos por la normativa aplicable.",
      policy: POLICY,
    });
  });

  it("no longer lists the form texts approved by dictamen 40 as provisional", () => {
    const lawyerList = repositoryFile("agentic-guidelines/desarrollo-seguro/textos-a-comprobar-por-el-abogado.md");
    for (const id of ["FR-20", "FR-21", "FR-22", "FR-23", "FR-24"]) {
      expect(lawyerList, id).not.toMatch(new RegExp(`^\\| ${id} \\|.*Provisional`, "mu"));
    }
  });

  it("keeps the backend flag, which is what holds these texts back, off by default in production", () => {
    expect(repositoryFile("compose.production.yaml")).toContain("DS_PUBLIC_REVIEW_REQUEST_ENABLED: ${DS_PUBLIC_REVIEW_REQUEST_ENABLED:-false}");
  });
});
