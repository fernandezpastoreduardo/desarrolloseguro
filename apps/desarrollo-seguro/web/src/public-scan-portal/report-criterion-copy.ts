import type { CheckStatus } from "./public-scan-contract.js";

export const CRITERION_EXPLANATIONS: Record<string, string> = {
  "dns-integrity": "Comprobamos si el sitio tiene una dirección pública en Internet. Esto no confirma quién es su titular.",
  "transport-security": "Revisamos si la conexión cifra la información y si el certificado identifica este sitio.",
  "http-availability": "Comprobamos si la página principal responde y si termina en una conexión cifrada.",
  "security-headers": "Revisamos instrucciones que ayudan al navegador a proteger a quienes visitan el sitio.",
  "third-party-data-use": "Buscamos información pública sobre qué servicios externos participan y qué explican sobre el uso de datos.",
  "external-service-transparency": "Comparamos los servicios externos que se observaron con los que el sitio identifica y la finalidad que declara para cada uno.",
  "backend-processor-transparency": "Comparamos los servicios que el titular declara con su lista interna de sistemas activos. No podemos comprobar aquí si cada proveedor cumple lo declarado.",
  "initial-cookie-risk": "Revisamos los datos que la página guarda en el navegador al abrirla. Esta comprobación no cubre lo que ocurre después.",
  "preference-before-tracking": "Comprobamos las cookies observadas durante la primera visita, antes de elegir una opción.",
  "contextual-excess": "Comparamos las cookies y el almacenamiento observados después de aceptar con el catálogo de servicios y finalidades.",
  "choice-parity": "Comprobamos si las opciones para aceptar y rechazar se presentan con una visibilidad y un esfuerzo equivalentes.",
  "rejection-persistence": "Comprobamos qué cookies y solicitudes permanecen después de rechazar y recargar la página.",
  "vendor-controls": "Comprobamos si los controles individuales de proveedores detienen su actividad después de desactivarlos.",
  tracking: "Buscamos en el contenido inicial referencias a herramientas de seguimiento conocidas. Esto no confirma que se conecten o se ejecuten.",
  performance: "Medimos esta página con Lighthouse en móvil simulado y con una prueba propia en escritorio.",
};

export const CRITERION_FAIL_MEANINGS: Record<string, string> = {
  "dns-integrity": "No pudimos encontrar la dirección pública del sitio.",
  "transport-security": "La conexión o su certificado no superó una de las comprobaciones de protección.",
  "http-availability": "La página principal no respondió como se esperaba o no terminó en una conexión cifrada.",
  "security-headers": "Falta al menos una indicación que ayuda al navegador a proteger la visita.",
  "third-party-data-use": "Falta información pública necesaria sobre los servicios externos o el acceso a esa información fue denegado.",
  "external-service-transparency": "Se observó un servicio externo que no aparece explicado junto con su finalidad en la información pública.",
  "initial-cookie-risk": "El navegador encontró cookies cuyos nombres coinciden con reglas del catálogo local y una solicitud del mismo flujo.",
  "preference-before-tracking": "El navegador observó cookies no esenciales catalogadas antes de que se eligiera una opción.",
  "contextual-excess": "La comparación encontró cookies o almacenamiento catalogados que superan los límites de exceso definidos.",
  "choice-parity": "Las opciones para aceptar y rechazar no tuvieron visibilidad o esfuerzo equivalentes.",
  "rejection-persistence": "El navegador observó actividad catalogada después de rechazar o detectó que el rechazo no persistió tras recargar.",
  "vendor-controls": "Se observó actividad catalogada después de desactivar un control de proveedor.",
  tracking: "El navegador inició solicitudes a servicios de seguimiento conocidos; las solicitudes bloqueadas no acreditan transmisión de datos.",
  performance: "La primera respuesta tardó más de lo esperado en esta medición puntual.",
};

export function getCheckStatusLabel(status: string): string {
  if (status === "pass") return "Configuración observada: correcta para esta comprobación.";
  if (status === "fail") return "Problema detectado";
  if (status === "not_applicable") return "No evaluado";
  return "Sin datos";
}

export function getCriterionPriority(status: CheckStatus): number {
  if (status === "fail") return 0;
  if (status === "unknown") return 1;
  if (status === "pass") return 2;
  return 3;
}

export function getCriterionOutcome(criterionId: string, status: string): string {
  if (status === "unknown") return "No se pudo completar esta comprobación. El resultado queda desconocido y no se atribuye al sitio.";
  if (status === "fail") return CRITERION_FAIL_MEANINGS[criterionId] ?? "Se ha acreditado un hecho incompatible con el requisito indicado en este informe.";
  const outcomes: Record<string, string> = {
    "dns-integrity": "El sitio respondió con direcciones públicas durante esta comprobación; esto no confirma quién lo controla.",
    "transport-security": "La conexión superó las comprobaciones de TLS incluidas en este informe.",
    "http-availability": "La portada respondió según lo esperado y usó una conexión segura en esta comprobación.",
    "security-headers": "Las protecciones comprobadas estaban presentes en la respuesta observada.",
    "third-party-data-use": "No se ha podido confirmar el uso que terceros hacen de los datos.",
    "external-service-transparency": "Comparamos las conexiones observadas con la información que publica el sitio sobre sus proveedores y para qué los utiliza.",
    "initial-cookie-risk": "No se encontraron cookies coincidentes con el catálogo local en la observación del navegador.",
    "preference-before-tracking": "No se encontraron cookies no esenciales catalogadas antes de elegir.",
    "contextual-excess": "No se encontraron indicios catalogados de exceso en las cookies observadas después de aceptar.",
    "choice-parity": "Las opciones de aceptar y rechazar presentaron visibilidad y esfuerzo equivalentes.",
    "rejection-persistence": "No se observó persistencia de actividad catalogada después de rechazar y recargar.",
    "vendor-controls": "No se observó actividad catalogada tras desactivar los controles de proveedores comprobados.",
    tracking: "No se observaron solicitudes iniciadas a rastreadores conocidos durante la visita inicial.",
    performance: "La respuesta inicial quedó dentro del umbral orientativo de esta comprobación; no representa la experiencia completa.",
  };
  return outcomes[criterionId] ?? "No se ha acreditado un incumplimiento en las comprobaciones realizadas.";
}

export function getCriterionDisplayLabel(criterionId: string, fallback: string, status?: string): string {
  if (status === "pass" && criterionId === "initial-cookie-risk") {
    return "Sin cookies no esenciales instaladas antes de que el usuario las consienta o las rechace.";
  }
  if (status === "pass" && criterionId === "tracking") {
    return "Sin rastreadores conocidos en la página";
  }
  const labels: Record<string, string> = {
    "dns-integrity": "El dominio tiene una dirección pública en Internet",
    "transport-security": "La web protege los datos que envía el usuario",
    "http-availability": "La web devuelve el contenido de forma segura",
    "security-headers": "La web cuenta con protección ante ataques desde el navegador",
    "third-party-data-use": "Uso de datos por servicios externos",
    "external-service-transparency": "Transparencia con los servicios externos usados por la página",
    "backend-processor-transparency": "Servicios externos declarados por el titular",
    "initial-cookie-risk": "Cookies potencialmente no esenciales",
    tracking: "Rastreadores conocidos en la página",
    performance: "Rapidez de la respuesta inicial",
  };
  return labels[criterionId] ?? fallback;
}

export function getControlLabel(controlId: string): string {
  const labels: Record<string, string> = {
    "DS-DNS-01": "Resolución del dominio",
    "DS-TLS-01": "Certificado de conexión segura",
    "DS-TLS-02": "Versiones de conexión segura",
    "DS-HTTP-01": "Respuesta de la página",
    "DS-HDR-01": "Protecciones del navegador",
    "DS-PRIV-04": "Información pública sobre servicios externos",
    "DS-PRIV-05": "Cookies de la primera respuesta",
    "DS-PRIV-06": "Referencias a rastreadores conocidos",
    "DS-QUAL-02": "Tiempo y tamaño de respuesta",
  };
  return labels[controlId] ?? controlId;
}

export function getCriterionControlIds(criterionId: string): readonly string[] {
  const controlIds: Record<string, readonly string[]> = {
    "dns-integrity": ["DS-DNS-01"],
    "transport-security": ["DS-TLS-01", "DS-TLS-02"],
    "http-availability": ["DS-HTTP-01"],
    "security-headers": ["DS-HDR-01"],
    "third-party-data-use": ["DS-PRIV-04"],
    "external-service-transparency": [],
    "backend-processor-transparency": [],
    "initial-cookie-risk": ["DS-PRIV-05"],
    tracking: ["DS-PRIV-06"],
    performance: ["DS-QUAL-02"],
  };
  return controlIds[criterionId] ?? [];
}
