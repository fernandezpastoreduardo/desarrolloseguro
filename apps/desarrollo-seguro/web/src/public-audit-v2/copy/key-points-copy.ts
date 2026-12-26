/**
 * Textos provisionales (lenguaje llano) del bloque «Lo que debes saber» y frases llanas de los hallazgos. Sin palabras de sanción
 * ni «infracción», y sin llamar jurídico a lo técnico. Pendientes de revisión del abogado: ver textos-a-comprobar-por-el-abogado.md.
 * R12: el informe se dirige a quien visita y no lleva «Qué hacer» para el titular; solo quedan las dos frases del dictamen 43 §12.
 */
export type KeyPointText = { readonly title: string; readonly happens?: string; readonly todo?: string };

/** Frase aprobada entera, con su «Qué hacer» (dictamen 43 §12). */
export type ApprovedKeyPointText = Required<KeyPointText>;

export const KEY_POINTS_COPY = {
  /** RS-3. */
  heading: "Lo que debes saber",
  happensLabel: "Qué pasa",
  paidRejectTitle: "Alternativa de pago para rechazar en el primer paso",
  partnersTitle: "Número elevado de socios declarados",
  todoLabel: "Qué hacer",
  technicalTag: "Hallazgo técnico",
  moreSentence: (count: number) => `Hay ${count} ${count === 1 ? "hecho más" : "hechos más"} acreditados con menos gravedad; están abajo, en «Otros hechos acreditados».`,
  /** RS-5: `attempted` cuando alguna petición no llegó a completarse. */
  thirdParty: (count: number, attempted: boolean) =>
    `Antes de elegir, el navegador de prueba ${attempted ? "intentó hacer" : "hizo"} ${count} ${count === 1 ? "petición" : "peticiones"} a terceros.`,
  /** RS-6: `rest` es `false` cuando todas las peticiones tienen proveedor de catálogo. */
  identifiedProviders: (count: number, names: readonly string[], categories: readonly string[], rest: boolean) =>
    `Identificamos el proveedor de ${count}: ${names.join(", ")} (${categories.join(", ")}).${rest ? " Del resto no indicamos proveedor ni finalidad." : ""}`,
  /** RS-7. */
  slowContent: (seconds: string) => `En un móvil de prueba, lo principal de la página tardó ${seconds} segundos en verse.`,
  nothing: {
    complete: "Sin hallazgos acreditados. En las comprobaciones realizadas no se ha acreditado un problema dentro del alcance de este informe. El resultado no garantiza que no existan otros problemas fuera de las comprobaciones efectuadas.",
    /** Observación completa, pero con partes sin evaluar o nota provisional: no se puede decir que no haya nada que corregir. */
    pending: "No hemos acreditado ningún problema en lo que se pudo comprobar, pero hay partes sin evaluar, así que este resultado está incompleto. Mira «Notas por partes» más abajo.",
    incomplete: "No hemos acreditado ningún problema, pero hay partes que no se pudieron comprobar. Mira «Qué pudimos comprobar y qué no» más abajo.",
  },
} as const;

/** Las cinco cabeceras que se agrupan en un solo punto. */
export const SECURITY_HEADER_CODES: readonly string[] = [
  "security_header_hsts_absent",
  "security_header_csp_absent",
  "security_header_nosniff_absent",
  "security_header_frame_protection_absent",
  "security_header_referrer_policy_absent",
];

export const SECURITY_HEADERS_POINT = {
  titleOne: "Falta una protección de seguridad en la web",
  titleMany: (count: number) => `Faltan ${count} protecciones de seguridad en la web`,
  /** H2: la cabecera existe pero no protege; no se puede decir que falta. */
  insufficientTitleOne: "Una protección de seguridad de la web no es suficiente",
  insufficientTitleMany: (count: number) => `${count} protecciones de seguridad de la web no son suficientes`,
  mixedTitle: (count: number) => `Hay ${count} protecciones de seguridad que revisar en la web`,
} as const;

/** Resto de hechos acreditados con frase propia en llano. Un código sin entrada usa el título del catálogo. */
export const KEY_POINT_BY_FINDING_CODE: Readonly<Record<string, KeyPointText>> = {
  tls_certificate_expired: { title: "El certificado de la conexión cifrada está caducado" },
  tls_certificate_self_signed: { title: "El certificado no lo emitió una entidad de confianza" },
  tls_certificate_hostname_mismatch: { title: "El certificado es de otro nombre de web" },
  tls_certificate_not_verifiable: { title: "No se pudo comprobar el certificado de la conexión cifrada" },
  tls_obsolete_protocols_accepted: { title: "El servidor acepta versiones antiguas de cifrado" },
  https_redirect_missing: { title: "La web sirve contenido sin cifrar" },
  dns_no_public_address: { title: "No se pudo confirmar la accesibilidad pública de la web" },
  http_server_error: { title: "La portada da error del servidor" },
  absent: { title: "La web guarda seguimiento antes de que elijas" },
  unknown: { title: "La web guarda seguimiento antes de que elijas" },
};

const TRACKING_BEFORE_CHOICE_VISIBLE: ApprovedKeyPointText = {
  title: "La web guarda seguimiento antes de que elijas",
  happens: "Durante la carga observada, antes de que se realizara una elección en el aviso de cookies, se detectó almacenamiento de tecnologías de seguimiento, como analítica o publicidad.",
  todo: "Configurar el aviso para que esas tecnologías no se carguen antes de una elección válida.",
};

/** Textos provisionales (lista del abogado, SA-1 a SA-3): el seguimiento previo según lo observado sobre el aviso. */
export const TRACKING_BEFORE_CHOICE_BY_NOTICE = {
  visible: TRACKING_BEFORE_CHOICE_VISIBLE,
  absent: { title: "La web guarda seguimiento antes de que elijas" },
  unknown: { title: "La web guarda seguimiento antes de que elijas" },
} as const satisfies Readonly<Record<"visible" | "absent" | "unknown", KeyPointText>>;

/** Persistencia tras «Rechazar»: el hallazgo solo acredita presencia (dictamen 52). `noun`: «cookies» solo si todo lo son. */
export const PERSISTS_AFTER_REJECT = (noun: "cookies" | "tecnologías"): ApprovedKeyPointText => ({
  title: `Las ${noun} de seguimiento siguen después de rechazar`,
  happens: `Después de seleccionar «Rechazar», se observaron ${noun} de seguimiento en el navegador. Esta observación no permite determinar por sí sola si se instalaron o transmitieron nuevas ${noun} después del rechazo.`,
  todo: "Revisar que el rechazo bloquee esas tecnologías y que no se carguen antes de la elección.",
});

/** Textos provisionales (lista del abogado, GA-1 a GA-3): transmisión acreditada solo si la petición se completó. */
export const IDENTIFIER_AFTER_REJECT = (recipients: readonly string[], attempted: boolean): ApprovedKeyPointText => {
  const to = recipients.length === 0 ? "un proveedor de seguimiento" : recipients.join(" y ");
  return attempted
    ? {
      title: "La web intenta seguir enviando un identificador después de rechazar",
      happens: `Después de seleccionar «Rechazar», la página intentó transmitir a ${to} un identificador ya guardado en el navegador. El análisis bloqueó el envío antes de su entrega.`,
      todo: "Revisar que el rechazo detenga esos envíos.",
    }
    : {
      title: "Se sigue enviando un identificador después de rechazar",
      happens: `Después de seleccionar «Rechazar», se acreditó la transmisión a ${to} de un identificador ya guardado en el navegador.`,
      todo: "Revisar que el rechazo detenga esos envíos.",
    };
};
