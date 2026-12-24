import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { APPROVED_REVIEW_REQUEST_COPY, PROVISIONAL_REVIEW_REQUEST_COPY } from "./review-request-copy.js";

// Vitest se ejecuta desde apps/desarrollo-seguro/web.
const REPOSITORY_ROOT = resolve(process.cwd(), "../../..");
const repositoryFile = (path: string): string => readFileSync(resolve(REPOSITORY_ROOT, path), "utf8");
const POLICY = "DesarrolloSeguro tratará los datos facilitados en este formulario, como el dominio, el correo de contacto y el motivo de la solicitud, para gestionar, revisar y responder a solicitudes de corrección, retirada o aclaración de informes, así como para documentar las decisiones adoptadas y defender posibles reclamaciones. La base jurídica será el interés legítimo de gestionar la integridad de los informes y, cuando la solicitud constituya el ejercicio de derechos de protección de datos, el cumplimiento de las obligaciones previstas en el RGPD. Los datos se conservarán durante 12 meses desde el cierre de la solicitud, salvo que exista una reclamación, investigación o deber legal que justifique una conservación adicional. Podrán acceder a ellos los proveedores que presten servicios de correo, almacenamiento o soporte bajo instrucciones de DesarrolloSeguro. Puedes ejercer tus derechos de acceso, rectificación, supresión, oposición, limitación y los demás reconocidos por la normativa aplicable mediante contacto@desarrolloseguro.org.";

describe("review request copy", () => {
  it("keeps the approved labels, notice, acknowledgement and policy literal (dictámenes 38 y 39)", () => {
    expect(APPROVED_REVIEW_REQUEST_COPY).toEqual({
      hostnameLabel: "Dominio o informe afectado",
      typeLabel: "Tipo de solicitud",
      reasonLabel: "Motivo de la solicitud",
      emailLabel: "Correo de contacto",
      evidenceLabel: "Evidencia adicional, opcional",
      notice: "Las solicitudes serán revisadas conforme a la información disponible y a los criterios de DesarrolloSeguro. Se comunicará el resultado de la revisión cuando se haya podido valorar la solicitud. La presentación de una solicitud no implica la retirada o modificación automática del informe.",
      acknowledgement: "Hemos recibido tu solicitud de revisión. La analizaremos y te comunicaremos el resultado cuando finalice la comprobación. Si la solicitud se refiere a derechos de protección de datos, se aplicarán los plazos previstos por la normativa aplicable.",
      policy: POLICY,
    });
  });

  it("lists every provisional text, literally and without a visible marker, for the lawyer", () => {
    const lawyerList = repositoryFile("agentic-guidelines/desarrollo-seguro/textos-a-comprobar-por-el-abogado.md");
    expect(Object.keys(PROVISIONAL_REVIEW_REQUEST_COPY).sort()).toEqual(["factualErrorOption", "heading", "otherReviewOption", "sendFailed", "submit"]);
    for (const [key, value] of Object.entries(PROVISIONAL_REVIEW_REQUEST_COPY)) {
      expect(value, key).not.toMatch(/provisional|pendiente|borrador|de prueba|[[\]]/iu);
      expect(lawyerList, key).toContain(`| ${value} |`);
    }
  });

  it("keeps the backend flag, which is what holds these texts back, off by default in production", () => {
    expect(repositoryFile("compose.production.yaml")).toContain("DS_PUBLIC_REVIEW_REQUEST_ENABLED: ${DS_PUBLIC_REVIEW_REQUEST_ENABLED:-false}");
  });
});
