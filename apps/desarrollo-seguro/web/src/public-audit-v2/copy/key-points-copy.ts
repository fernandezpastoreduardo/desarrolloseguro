/**
 * Textos provisionales (lenguaje llano) del bloque «Lo más importante». Sin palabras de sanción ni «infracción», y sin llamar
 * jurídico a lo técnico. Pendientes de revisión del abogado: ver textos-a-comprobar-por-el-abogado.md.
 */
export type KeyPointText = { readonly title: string; readonly happens: string; readonly todo: string };

export const KEY_POINTS_COPY = {
  heading: "Lo más importante",
  intro: "Lo primero que conviene mirar, según el orden de la metodología.",
  happensLabel: "Qué pasa",
  notesHeading: "Sobre transparencia (información, no cambia la nota)",
  paidRejectTitle: "Alternativa de pago para rechazar en el primer paso",
  partnersTitle: "Número elevado de socios declarados",
  todoLabel: "Qué hacer",
  legalTag: "Hallazgo jurídico",
  technicalTag: "Hallazgo técnico",
  moreSentence: (count: number) => `Hay ${count} ${count === 1 ? "hecho más" : "hechos más"} acreditados con menos gravedad; están abajo, en «Otros hechos acreditados».`,
  nothing: {
    complete: "Sin hallazgos acreditados. En las comprobaciones realizadas no se ha acreditado un problema dentro del alcance de este informe. El resultado no garantiza que no existan otros problemas fuera de las comprobaciones efectuadas.",
    /** Observación completa, pero con partes sin evaluar o nota provisional: no se puede decir que no haya nada que corregir. */
    pending: "No hemos acreditado ningún problema en lo que se pudo comprobar, pero hay partes sin evaluar, así que este resultado está incompleto. Mira «Notas por partes» más abajo.",
    incomplete: "No hemos acreditado ningún problema, pero hay partes que no se pudieron comprobar. Mira «Qué pudimos comprobar y qué no» más abajo.",
  },
} as const;

/** Las cinco cabeceras que se agrupan en un solo punto: qué protege cada una. */
export const SECURITY_HEADER_COPY: Readonly<Record<string, string>> = {
  security_header_hsts_absent: "HSTS (indica al navegador que use la conexión cifrada mientras la política sea válida)",
  security_header_csp_absent: "política de contenido (limita qué puede cargar la página)",
  security_header_nosniff_absent: "nosniff (evita que el navegador confunda el tipo de los archivos)",
  security_header_frame_protection_absent: "protección frente a marcos (impide que otra web incruste esta)",
  security_header_referrer_policy_absent: "política de referencia (limita qué dirección se comparte al salir a otra web)",
};

export const SECURITY_HEADERS_POINT = {
  titleOne: "Falta una protección de seguridad en la web",
  titleMany: (count: number) => `Faltan ${count} protecciones de seguridad en la web`,
  happens: (names: readonly string[]) => `El servidor no envía al navegador: ${names.join("; ")}.`,
  todo: "Quien administre el servidor las añade en su configuración (son unas líneas de texto en nginx, Apache o el panel del hosting). No hace falta rehacer la web.",
  /** H2: la cabecera existe pero no protege; no se puede decir que falta ni que hay que añadirla. */
  insufficientTitleOne: "Una protección de seguridad de la web no es suficiente",
  insufficientTitleMany: (count: number) => `${count} protecciones de seguridad de la web no son suficientes`,
  insufficientTodo: "Quien administre el servidor revisa esas líneas en su configuración (nginx, Apache o el panel del hosting). No hace falta rehacer la web.",
  mixedTitle: (count: number) => `Hay ${count} protecciones de seguridad que revisar en la web`,
  mixedTodo: "Quien administre el servidor añade las que faltan y corrige las que no bastan en su configuración (nginx, Apache o el panel del hosting). No hace falta rehacer la web.",
} as const;

/** Resto de hechos acreditados con texto propio en llano. Un código sin entrada usa el título del catálogo y un «qué hacer» general. */
export const KEY_POINT_BY_FINDING_CODE: Readonly<Record<string, KeyPointText>> = {
  tracking_storage_before_choice: {
    title: "La web guarda seguimiento antes de que elijas",
    happens: "Durante la carga observada, antes de que se realizara una elección en el aviso de cookies, se detectó almacenamiento de tecnologías de seguimiento, como analítica o publicidad.",
    todo: "Configurar el aviso para que esas tecnologías no se carguen antes de una elección válida.",
  },
  tls_certificate_expired: {
    title: "El certificado de la conexión cifrada está caducado",
    happens: "Los navegadores avisan a quien visita de que la conexión no es segura.",
    todo: "Renovar el certificado (el hosting o el proveedor lo hace; muchos lo renuevan solos).",
  },
  tls_certificate_self_signed: {
    title: "El certificado no lo emitió una entidad de confianza",
    happens: "Los navegadores muestran un aviso de conexión no segura.",
    todo: "Instalar un certificado emitido por una entidad reconocida (por ejemplo, gratuito con Let's Encrypt).",
  },
  tls_certificate_hostname_mismatch: {
    title: "El certificado es de otro nombre de web",
    happens: "Los navegadores avisan de que la conexión no es segura porque el certificado no corresponde a esta dirección.",
    todo: "Pedir un certificado que incluya este nombre de dominio.",
  },
  tls_certificate_not_verifiable: {
    title: "No se pudo comprobar el certificado de la conexión cifrada",
    happens: "El certificado no pudo validarse con una entidad de confianza reconocida.",
    todo: "Revisar la instalación del certificado y su cadena completa.",
  },
  tls_obsolete_protocols_accepted: {
    title: "El servidor acepta versiones antiguas de cifrado",
    happens: "Permite conexiones con versiones de cifrado que ya no se recomiendan.",
    todo: "Desactivar esas versiones en el servidor y dejar solo las actuales.",
  },
  https_redirect_missing: {
    title: "La web sirve contenido sin cifrar",
    happens: "Quien entra con la dirección sin cifrar no es llevado a la versión cifrada.",
    todo: "Redirigir siempre de http a https en el servidor.",
  },
  dns_no_public_address: {
    title: "No se pudo confirmar la accesibilidad pública de la web",
    happens: "El nombre de la web apunta, en esta observación, a direcciones no accesibles desde Internet.",
    todo: "Revisar el registro DNS del dominio.",
  },
  http_server_error: {
    title: "La portada da error del servidor",
    happens: "La portada respondió con un error del servidor en dos peticiones seguidas.",
    todo: "Revisar los registros del servidor; la persona que lo administra puede ver la causa.",
  },
};

/** Textos provisionales (lista del abogado, SA-1 a SA-3): el seguimiento previo según lo observado sobre el aviso. */
export const TRACKING_BEFORE_CHOICE_BY_NOTICE = {
  visible: KEY_POINT_BY_FINDING_CODE.tracking_storage_before_choice!,
  absent: {
    title: "La web guarda seguimiento antes de que elijas",
    happens: "Al entrar, la web ya guardaba en el navegador tecnologías de seguimiento, como analítica o publicidad, y no mostró ningún aviso para elegir durante la observación.",
    todo: "No cargar nada de seguimiento hasta tener el consentimiento, y pedirlo con un aviso que permita aceptar y rechazar.",
  },
  unknown: {
    title: "La web guarda seguimiento antes de que elijas",
    happens: "Al entrar, antes de que realizaras ninguna elección, se observaron tecnologías de seguimiento en el navegador. El análisis no pudo determinar si había un aviso visible en ese momento.",
    todo: "No cargar nada de seguimiento hasta tener el consentimiento de la persona que visita la web.",
  },
} as const satisfies Readonly<Record<"visible" | "absent" | "unknown", KeyPointText>>;

/** Persistencia tras «Rechazar»: el hallazgo solo acredita presencia (dictamen 52). `noun`: «cookies» solo si todo lo son. */
export const PERSISTS_AFTER_REJECT = (noun: "cookies" | "tecnologías"): KeyPointText => ({
  title: `Las ${noun} de seguimiento siguen después de rechazar`,
  happens: `Después de seleccionar «Rechazar», se observaron ${noun} de seguimiento en el navegador. Esta observación no permite determinar por sí sola si se instalaron o transmitieron nuevas ${noun} después del rechazo.`,
  todo: "Revisar que el rechazo bloquee esas tecnologías y que no se carguen antes de la elección.",
});

export const FALLBACK_TODO = {
  legal: "Revisar con quien gestione la web cómo funcionan el aviso de cookies y las herramientas de seguimiento; el detalle está más abajo.",
  technical: "Consultar el detalle más abajo y trasladarlo a quien administre la web.",
} as const;

/** Textos provisionales (lista del abogado, GA-1 a GA-3): transmisión acreditada solo si la petición se completó. */
export const IDENTIFIER_AFTER_REJECT = (recipients: readonly string[], attempted: boolean): KeyPointText => {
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
