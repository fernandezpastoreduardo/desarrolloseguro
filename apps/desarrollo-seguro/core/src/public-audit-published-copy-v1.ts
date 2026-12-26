import {
  PUBLIC_AUDIT_OBSOLETE_TLS_VERSIONS_V1,
  PUBLIC_AUDIT_TLS_OBSOLETE_PROTOCOLS_FINDING_CODE_V1,
} from "./public-audit-tls-obsolete-protocols-v1.js";

export const PUBLIC_AUDIT_PUBLISHED_COPY_VERSION_V1 = "public-audit-published-copy-v1" as const;
export const PUBLIC_AUDIT_PUBLISHED_SUMMARY_CODES_V1 = [
  "audit_complete", "audit_incomplete", "audit_failed", "accredited_findings", "confirmed_legal_violation",
] as const;

export type PublicAuditPublishedCopyV1 = {
  policyVersion: typeof PUBLIC_AUDIT_PUBLISHED_COPY_VERSION_V1;
  title: string;
  description: string;
};

/** Condiciones fijas de la medición de hallazgos legales de navegador antes de elegir (descargo visible). */
export const PUBLIC_AUDIT_BROWSER_MEASUREMENT_CONDITIONS_V1 =
  "Observación pasiva en un navegador de perfil limpio, sin historial ni cookies previas. No se interactuó con el aviso de cookies." as const;

/**
 * Condiciones de medición de un hallazgo observado tras rechazar (dictamen 39, p.1): la frase aprobada sustituye a la que
 * niega haber tocado el aviso. El resto de las condiciones es el mismo.
 */
export const PUBLIC_AUDIT_AFTER_REJECT_MEASUREMENT_PREFIX_V1 =
  "Observación pasiva en un navegador de perfil limpio, sin historial ni cookies previas." as const;
export const PUBLIC_AUDIT_AFTER_REJECT_OBSERVED_TEXT_V1 =
  "Después de que el robot seleccionara «Rechazar», se observó el comportamiento indicado en este hallazgo durante el periodo de comprobación." as const;
/** Solo se usa con el nombre observado de la tecnología o del identificador; sin él no se rellena el marcador. */
export const PUBLIC_AUDIT_AFTER_REJECT_TECHNOLOGY_PLACEHOLDER_V1 = "[tecnología o identificador]";
export const PUBLIC_AUDIT_AFTER_REJECT_INSTALLATION_TEXT_V1 =
  "Después de seleccionar «Rechazar», se observó la instalación o transmisión de [tecnología o identificador] durante el periodo de comprobación." as const;
export const PUBLIC_AUDIT_AFTER_REJECT_UNCONFIRMED_PURPOSE_TEXT_V1 =
  "La observación describe el comportamiento detectado después del rechazo y no determina por sí sola la finalidad jurídica de la tecnología observada." as const;

/** Declaración individual aprobada de un hallazgo jurídico acreditado (dictamen 39, p.2). */
export const PUBLIC_AUDIT_ACCREDITED_FINDING_STATEMENT_V1 =
  "Se ha acreditado un hecho incompatible con el requisito indicado en este informe." as const;

/** Descargo visible de cada hallazgo legal de navegador: hecho medido, no resolución sancionadora. */
export const PUBLIC_AUDIT_LEGAL_FINDING_DISCLAIMER_V1 =
  "Es un hecho medido, no una resolución sancionadora. El precepto, la calificación y la autoridad indicados se aplican si el titular opera en España; si lo rige la normativa de otro país, pueden ser otros. La calificación definitiva corresponde a la Agencia Española de Protección de Datos (AEPD). El informe no evalúa la finalidad de la cookie ni las exenciones del artículo 22.2 de la LSSI." as const;

/**
 * Literal prudente aprobado (dictamen 39, p.2): sustituye a la calificación administrativa y a la gravedad sancionadora.
 */
export const PUBLIC_AUDIT_PRUDENT_QUALIFICATION_V1 =
  "La evidencia conservada permite describir un hecho concreto y relacionarlo con el requisito jurídico indicado. La calificación administrativa definitiva corresponde, en su caso, a la autoridad competente." as const;

/** El artículo se cita como requisito, nunca como infracción cometida. */
const LSSI_REQUIREMENT_CITATION_V1 = "Requisito indicado: artículo 22.2 de la LSSI.";

/**
 * Bloque jurídico común de los hallazgos legales acreditados (aplicable si resulta la legislación española). Los informes
 * guardan códigos, no textos: también los anteriores se presentan con este bloque.
 */
export const PUBLIC_AUDIT_LEGAL_CONSEQUENCE_BLOCK_V1 =
  `${PUBLIC_AUDIT_PRUDENT_QUALIFICATION_V1} La severidad asignada por Desarrollo Seguro es un criterio interno del informe. La aplicación de este bloque requiere que resulte aplicable la legislación española. La mera accesibilidad de una web desde España no resulta suficiente para determinarlo.`;

/**
 * Descripción jurídica literal del hallazgo de ausencia de aviso (dictamen #10, 2026-12-21, sección 4;
 * `legal-dictamen-no-notice-cookies.md`). Un párrafo por elemento; la descripción publicada los une con una línea en
 * blanco y la presentación los separa de nuevo. Los párrafos de calificación y sanción del dictamen #10 se sustituyen
 * por el literal prudente (dictamen 39, p.2). No se reescriben ni se parafrasean. El descargo específico es texto del web, no de este catálogo.
 */
export const NO_NOTICE_LEGAL_DESCRIPTION_V1: readonly string[] = Object.freeze([
  "Durante la primera carga de la página analizada, en un navegador sin cookies ni preferencias de consentimiento previamente almacenadas, se ha acreditado la instalación de cookies no exentas de la obligación de obtener el consentimiento del usuario.",
  "Asimismo, durante el periodo de observación no se ha identificado un mecanismo visible que permita al usuario manifestar su consentimiento antes de dicha instalación.",
  "La instalación de estas cookies sin consentimiento previo resulta incompatible con las obligaciones establecidas en el artículo 22.2 de la Ley 34/2002, de servicios de la sociedad de la información y de comercio electrónico (LSSI).",
  PUBLIC_AUDIT_PRUDENT_QUALIFICATION_V1,
]);

const SUMMARY_COPY: Record<(typeof PUBLIC_AUDIT_PUBLISHED_SUMMARY_CODES_V1)[number], Omit<PublicAuditPublishedCopyV1, "policyVersion">> = {
  audit_complete: {
    title: "Auditoría completada",
    description: "Se completaron las observaciones esenciales incluidas en esta auditoría.",
  },
  audit_incomplete: {
    title: "Auditoría incompleta",
    description: "Algunas observaciones esenciales no pudieron completarse. Consulta la etapa y la causa indicadas.",
  },
  audit_failed: {
    title: "Auditoría fallida",
    description: "La auditoría se detuvo antes de producir un resultado completo.",
  },
  accredited_findings: {
    title: "Hallazgos acreditados",
    description: "El informe incluye hechos respaldados por la evidencia publicada.",
  },
  confirmed_legal_violation: {
    title: "Hallazgo jurídico acreditado",
    description: PUBLIC_AUDIT_ACCREDITED_FINDING_STATEMENT_V1,
  },
};

/** Marcador de la dirección examinada en los textos aprobados (dictamen n.º 22). */
export const PUBLIC_AUDIT_EXAMINED_ADDRESS_PLACEHOLDER_V1 = "[dirección examinada]";

/** Título aprobado del hallazgo técnico de certificado TLS no válido (dictamen 24 §1.4). */
export const PUBLIC_AUDIT_TLS_CERTIFICATE_TITLE_V1 = "El certificado TLS del sitio no es válido para la conexión observada" as const;

/**
 * Literal aprobado para un error de validación TLS observado una sola vez y no reproducido (dictamen 24 §1.4). No tiene
 * productor propio todavía: queda disponible para el estado «no concluyente» cuando la observación no lo reproduzca.
 */
export const PUBLIC_AUDIT_TLS_NOT_REPRODUCIBLE_TEXT_V1 =
  "Se observó un error de validación TLS durante el análisis, pero no pudo reproducirse de forma suficiente para confirmarlo como una deficiencia persistente." as const;

/** Descripción aprobada del hallazgo; el motivo técnico se fija por código y la dirección se completa como `https://host/`. */
function tlsCertificateDescriptionV1(technicalReason: string): string {
  return `Durante el análisis, la conexión HTTPS a ${PUBLIC_AUDIT_EXAMINED_ADDRESS_PLACEHOLDER_V1} no pudo validarse correctamente: ${technicalReason}. El resultado describe la conexión observada por la herramienta y no determina por sí solo la existencia de una infracción legal.`;
}

const FINDING_COPY: Readonly<Record<string, Omit<PublicAuditPublishedCopyV1, "policyVersion">>> = {
  analytics_before_choice: {
    title: "Actividad analítica antes de la elección",
    description: "Se observó actividad clasificada como analítica antes de registrar la elección de consentimiento.",
  },
  consent_rejection_persisted: {
    title: "Actividad tras rechazar el consentimiento",
    description: "Se observó actividad asociada después de registrar el rechazo de cookies opcionales.",
  },
  // Literales aprobados (dictamen 24 §1.4). El motivo técnico va fijado por código; la dirección se completa con `https://`.
  tls_certificate_expired: {
    title: PUBLIC_AUDIT_TLS_CERTIFICATE_TITLE_V1,
    description: tlsCertificateDescriptionV1("el certificado presentado había caducado"),
  },
  tls_certificate_self_signed: {
    title: PUBLIC_AUDIT_TLS_CERTIFICATE_TITLE_V1,
    description: tlsCertificateDescriptionV1("el certificado presentado está autofirmado y no lo emitió una autoridad de confianza"),
  },
  tls_certificate_hostname_mismatch: {
    title: PUBLIC_AUDIT_TLS_CERTIFICATE_TITLE_V1,
    description: tlsCertificateDescriptionV1("el certificado presentado no está emitido para el nombre examinado"),
  },
  tls_obsolete_protocols_accepted: {
    title: "El servidor acepta versiones obsoletas de TLS",
    description: "Durante el análisis se comprobó que el servidor acepta conexiones mediante versiones obsoletas de TLS ([versiones detectadas]), que no se recomiendan para proteger las comunicaciones actuales.",
  },
  // Texto aprobado (dictamen n.º 22, variante A). La dirección se sustituye en presentación con `fillPublicAuditExaminedAddressV1`.
  https_redirect_missing: {
    title: "El sitio sirve su contenido mediante HTTP sin cifrar",
    description: `Durante el análisis se comprobó que, al acceder a [dirección examinada] mediante HTTP, el servidor sirvió contenido sin redirigir la conexión a HTTPS. Este resultado describe el comportamiento del servidor ante una solicitud directa de la herramienta de análisis. El comportamiento de un navegador que aplique una política HSTS puede ser diferente.`,
  },
  tls_certificate_not_verifiable: {
    title: PUBLIC_AUDIT_TLS_CERTIFICATE_TITLE_V1,
    description: tlsCertificateDescriptionV1("el certificado presentado no pudo verificarse con una autoridad de confianza"),
  },
  dns_no_public_address: {
    title: "El dominio resuelve solo a direcciones no públicas",
    description: "El DNS del dominio responde únicamente con direcciones que no son accesibles desde internet, por lo que el sitio no puede alcanzarse desde fuera.",
  },
  http_server_error: {
    title: "La portada responde con error del servidor",
    description: "La portada del dominio respondió con un estado 5xx en dos peticiones independientes, lo que indica un fallo del servidor y no un problema puntual de un método.",
  },
  security_header_hsts_absent: {
    title: "Falta la cabecera HSTS",
    description: "La respuesta del sitio por HTTPS no incluye Strict-Transport-Security, que impide que el navegador vuelva a conectar sin cifrar.",
  },
  security_header_csp_absent: {
    title: "No se observó una política de seguridad de contenido aplicable",
    // Literal del dictamen C.bis. «Aplicable» incluye el caso de una cabecera que existe pero solo limita el uso en marcos.
    description: "Deficiencia técnica leve: no se observó una política CSP aplicable en la respuesta examinada.",
  },
  security_header_nosniff_absent: {
    title: "Falta la cabecera nosniff",
    description: "La respuesta del sitio no incluye X-Content-Type-Options: nosniff, que evita que el navegador reinterprete el tipo de los archivos.",
  },
  security_header_frame_protection_absent: {
    title: "Falta la protección frente a marcos",
    description: "La respuesta del sitio no impide que otras páginas la incrusten en un marco, lo que facilita ataques de superposición.",
  },
  security_header_referrer_policy_absent: {
    title: "Falta la política de referencia",
    description: "La respuesta del sitio no incluye Referrer-Policy, por lo que el navegador decide cuánta información de origen envía a otros sitios.",
  },
  tracking_storage_before_choice: {
    title: "Hallazgo jurídico acreditado: cookies de seguimiento antes de elegir",
    description: "Antes de cualquier elección de consentimiento, el navegador registró la instalación observada de cookies o almacenamiento de seguimiento de un proveedor de analítica, publicidad, mapas de calor o redes sociales. " + LSSI_REQUIREMENT_CITATION_V1 + " " + PUBLIC_AUDIT_LEGAL_CONSEQUENCE_BLOCK_V1,
  },
  tracking_storage_persists_after_reject: {
    title: "Hallazgo jurídico acreditado: almacenamiento de seguimiento sin consentimiento que persiste tras el rechazo",
    description: "Durante la navegación analizada se detectó la instalación de cookies o tecnologías de almacenamiento con una finalidad de seguimiento no exenta antes de obtener el consentimiento. Dicho almacenamiento continuaba presente después de rechazarlo. " + LSSI_REQUIREMENT_CITATION_V1 + " " + PUBLIC_AUDIT_LEGAL_CONSEQUENCE_BLOCK_V1,
  },
  tracking_storage_appears_after_reject: {
    title: "Hallazgo jurídico acreditado: instalación de almacenamiento de seguimiento sin consentimiento tras el rechazo",
    description: "Después de ejecutar el rechazo del consentimiento se acreditó la instalación de cookies o tecnologías de almacenamiento destinadas a una finalidad de seguimiento no exenta. " + LSSI_REQUIREMENT_CITATION_V1 + " " + PUBLIC_AUDIT_LEGAL_CONSEQUENCE_BLOCK_V1,
  },
  tracking_identifier_before_choice: {
    title: "Hallazgo jurídico acreditado: acceso a identificadores de seguimiento sin consentimiento",
    description: "Durante la navegación analizada, sin haberse otorgado consentimiento, se acreditó el acceso a información del equipo terminal y la transmisión de un identificador a un proveedor para una finalidad de seguimiento no exenta. " + LSSI_REQUIREMENT_CITATION_V1 + " " + PUBLIC_AUDIT_LEGAL_CONSEQUENCE_BLOCK_V1,
  },
  tracking_identifier_after_reject: {
    title: "Hallazgo jurídico acreditado: acceso a identificadores de seguimiento tras rechazar el consentimiento",
    description: "Después de rechazar el consentimiento, se acreditó el acceso a información del equipo terminal y la transmisión de un identificador a un proveedor para una finalidad de seguimiento no exenta. " + LSSI_REQUIREMENT_CITATION_V1 + " " + PUBLIC_AUDIT_LEGAL_CONSEQUENCE_BLOCK_V1,
  },
  tracking_identifier_candidate_repeated: {
    title: "Transmisión de un posible identificador de seguimiento sin consentimiento previo",
    description: "Durante la navegación analizada se observó la transmisión de un valor que se repite entre cargas y no se observó en un contexto limpio. La evidencia disponible no acredita suficientemente el mecanismo de acceso al equipo terminal o su finalidad no exenta. No se atribuye una infracción legal.",
  },
  tracking_request_after_reject: {
    title: "Peticiones a proveedores asociados a tecnologías de seguimiento tras rechazar el consentimiento",
    description: "Después de ejecutar el rechazo del consentimiento se observaron peticiones a dominios asociados a proveedores de analítica, publicidad o mapas de calor. La evidencia disponible no acredita por sí sola el almacenamiento o acceso no autorizado a información del equipo terminal. No se atribuye una infracción legal.",
  },
  tracking_request_attempt_after_reject: {
    title: "Intentos de conexión a proveedores asociados a tecnologías de seguimiento tras rechazar el consentimiento",
    description: "Después de ejecutar el rechazo del consentimiento se observó un intento de conexión a dominios asociados a proveedores de analítica, publicidad o mapas de calor. La petición no llegó a completarse, por lo que no se acredita transmisión alguna. La evidencia disponible no acredita por sí sola el almacenamiento o acceso no autorizado a información del equipo terminal. No se atribuye una infracción legal.",
  },
  tracking_identifier_request_after_reject: {
    title: "Peticiones con parámetros potencialmente identificativos tras rechazar el consentimiento",
    description: "Después de ejecutar el rechazo del consentimiento se observaron peticiones a proveedores asociados a tecnologías de seguimiento que incluían parámetros habitualmente utilizados para transportar identificadores. La presencia de dichos parámetros no acredita por sí sola la transmisión de identificadores personales ni la existencia de una infracción legal.",
  },
  no_notice_unexempt_cookies_before_choice: {
    title: "Instalación de cookies no exentas sin mecanismo visible de consentimiento",
    description: NO_NOTICE_LEGAL_DESCRIPTION_V1.join("\n\n"),
  },
  tracking_before_consent: {
    title: "Seguimiento antes de una elección",
    description: "Se observó actividad clasificada como seguimiento antes de registrar la elección de consentimiento. Es una señal no acreditada: no demuestra por sí sola una cookie ni un almacenamiento instalados, por lo que no se califica como infracción. Cuando el navegador demuestra esa instalación, se publica como hallazgo legal aparte.",
  },
};

/**
 * Textos provisionales (lista del abogado, INT-1 y INT-2) cuando el análisis bloqueó el envío: solo se acredita el
 * intento. «Se acreditó la transmisión» queda para las peticiones completadas.
 */
const ATTEMPTED_DESCRIPTION: Readonly<Record<string, string>> = {
  tracking_identifier_after_reject: "Después de rechazar el consentimiento, se acreditó el acceso a información del equipo terminal y que la web intentó transmitir un identificador a un proveedor para una finalidad de seguimiento no exenta. El análisis bloqueó el envío antes de su entrega. " + LSSI_REQUIREMENT_CITATION_V1 + " " + PUBLIC_AUDIT_LEGAL_CONSEQUENCE_BLOCK_V1,
  tracking_identifier_request_after_reject: "Después de ejecutar el rechazo del consentimiento, la web intentó transmitir a proveedores asociados a tecnologías de seguimiento peticiones con parámetros habitualmente utilizados para transportar identificadores; el análisis bloqueó los envíos antes de su entrega. La presencia de dichos parámetros no acredita por sí sola la transmisión de identificadores personales ni la existencia de una infracción legal.",
};

/** True cuando todo lo que cita el hallazgo sobre el envío tras rechazar son intentos que no llegaron a salir. */
export function isPublicAuditAttemptedOnlyFindingV1(
  finding: { findingCode: string; evidenceRefs: readonly string[] },
  evidence: readonly { evidenceRef: string; type: string; outcome?: string; attempted?: true }[],
): boolean {
  const cited = evidence.filter(({ evidenceRef }) => finding.evidenceRefs.includes(evidenceRef));
  if (finding.findingCode === "tracking_identifier_after_reject") {
    const rows = cited.filter(({ type }) => type === "identifier_transmission");
    return rows.length > 0 && rows.every(({ attempted }) => attempted === true);
  }
  if (finding.findingCode === "tracking_identifier_request_after_reject") {
    const rows = cited.filter(({ type }) => type === "third_party_request");
    return rows.length > 0 && rows.every(({ outcome }) => outcome === "blocked");
  }
  return false;
}

const UNKNOWN_FINDING_COPY: Omit<PublicAuditPublishedCopyV1, "policyVersion"> = {
  title: "Hallazgo sin descripción disponible",
  description: "Este código no tiene una descripción revisada en la versión actual del catálogo.",
};

/** Resolves allowlisted summary codes without exposing model-generated prose. */
export function resolvePublicAuditSummaryCopyV1(
  summaryCode: (typeof PUBLIC_AUDIT_PUBLISHED_SUMMARY_CODES_V1)[number],
): PublicAuditPublishedCopyV1 {
  return { policyVersion: PUBLIC_AUDIT_PUBLISHED_COPY_VERSION_V1, ...SUMMARY_COPY[summaryCode] };
}

/**
 * Quita del texto de un hallazgo el bloque jurídico común, que la presentación muestra una sola vez en la
 * sección legal. El dato publicado conserva el bloque íntegro; esta función solo separa la descripción propia.
 */
export function removePublicAuditLegalConsequenceBlockV1(description: string): string {
  const suffix = ` ${PUBLIC_AUDIT_LEGAL_CONSEQUENCE_BLOCK_V1}`;
  return description.endsWith(suffix) ? description.slice(0, -suffix.length) : description;
}

const TLS_VERSIONS_MARKER_V1 = "[versiones detectadas]";

/**
 * Texto de las versiones acreditadas para el marcador del hallazgo TLS. Solo acepta valores de la lista cerrada:
 * sin ellos no se publica la descripción (norma 23: no se inventa un texto por defecto).
 */
function describeAcceptedTlsVersionsV1(acceptedVersions: readonly string[] | undefined): string {
  const allowed: readonly string[] = PUBLIC_AUDIT_OBSOLETE_TLS_VERSIONS_V1;
  if (!acceptedVersions || acceptedVersions.length === 0 || !acceptedVersions.every((version) => allowed.includes(version))) {
    throw new Error("public_audit_tls_versions_missing");
  }
  return acceptedVersions.join(" y ");
}

/**
 * Sustituye el marcador por la dirección que la herramienta examinó: `http://<host>/` (portada sin cifrar) por defecto,
 * o `https://<host>/` para los textos de certificado TLS. El host procede del informe ya validado; el texto sin marcador
 * no cambia.
 */
export function fillPublicAuditExaminedAddressV1(
  description: string,
  hostname: string,
  scheme: "http" | "https" = "http",
): string {
  return description.split(PUBLIC_AUDIT_EXAMINED_ADDRESS_PLACEHOLDER_V1).join(`${scheme}://${hostname}/`);
}

/** Esquema con el que la herramienta examinó el host para cada hallazgo (los de certificado TLS usan HTTPS). */
export function examinedAddressSchemeForFindingCodeV1(findingCode: string): "http" | "https" {
  return findingCode.startsWith("tls_certificate_") ? "https" : "http";
}

/**
 * Unknown finding codes receive fixed copy; their raw value is never returned to presentation. The obsolete TLS
 * finding needs its accepted versions to fill the description; its title does not depend on them.
 */
export function resolvePublicAuditFindingCopyV1(
  findingCode: string,
  acceptedVersions?: readonly string[],
  attemptedOnly?: boolean,
): PublicAuditPublishedCopyV1 {
  const base = FINDING_COPY[findingCode] ?? UNKNOWN_FINDING_COPY;
  const attempted = attemptedOnly === true ? ATTEMPTED_DESCRIPTION[findingCode] : undefined;
  const copy = attempted === undefined ? base : { title: base.title, description: attempted };
  if (findingCode !== PUBLIC_AUDIT_TLS_OBSOLETE_PROTOCOLS_FINDING_CODE_V1) {
    return { policyVersion: PUBLIC_AUDIT_PUBLISHED_COPY_VERSION_V1, ...copy };
  }
  return {
    policyVersion: PUBLIC_AUDIT_PUBLISHED_COPY_VERSION_V1,
    title: copy.title,
    description: copy.description.replace(TLS_VERSIONS_MARKER_V1, describeAcceptedTlsVersionsV1(acceptedVersions)),
  };
}
