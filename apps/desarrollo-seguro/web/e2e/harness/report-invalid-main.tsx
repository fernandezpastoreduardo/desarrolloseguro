import { createRoot } from "react-dom/client";
import { PublicAuditReportView } from "../../src/public-audit-v2/report/public-audit-report.js";
import "../../src/app-theme.scss";

// Montaje aislado del aviso «No se puede mostrar este informe»: la lectura de la API ya descarta antes una
// respuesta mal formada. El tema lo decide la preferencia del navegador (colorScheme).
const preferLight = window.matchMedia("(prefers-color-scheme: light)").matches;
document.documentElement.setAttribute("data-theme", preferLight ? "light" : "dark");

const root = document.getElementById("root");
if (root === null) throw new Error("harness_root_missing");
createRoot(root).render(<PublicAuditReportView report={null} />);
