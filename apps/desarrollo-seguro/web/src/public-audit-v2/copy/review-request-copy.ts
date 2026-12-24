/*
 * Textos del formulario de revisión de un informe. Solo literales aprobados (dictámenes 38 y 39). Los que faltan
 * están en PENDING_REVIEW_REQUEST_TEXTS como null: mientras falte uno obligatorio, el formulario no se muestra.
 * No redactar aquí textos sin aprobación.
 */
export const APPROVED_REVIEW_REQUEST_COPY = {
  hostnameLabel: "Dominio o informe afectado",
  typeLabel: "Tipo de solicitud",
  reasonLabel: "Motivo de la solicitud",
  emailLabel: "Correo de contacto",
  evidenceLabel: "Evidencia adicional, opcional",
  notice: "Las solicitudes serán revisadas conforme a la información disponible y a los criterios de DesarrolloSeguro. Se comunicará el resultado de la revisión cuando se haya podido valorar la solicitud. La presentación de una solicitud no implica la retirada o modificación automática del informe.",
  acknowledgement: "Hemos recibido tu solicitud de revisión. La analizaremos y te comunicaremos el resultado cuando finalice la comprobación. Si la solicitud se refiere a derechos de protección de datos, se aplicarán los plazos previstos por la normativa aplicable.",
} as const;

const approvedPolicy = (rightsChannel: string): string =>
  `DesarrolloSeguro tratará los datos facilitados en este formulario, como el dominio, el correo de contacto y el motivo de la solicitud, para gestionar, revisar y responder a solicitudes de corrección, retirada o aclaración de informes, así como para documentar las decisiones adoptadas y defender posibles reclamaciones. La base jurídica será el interés legítimo de gestionar la integridad de los informes y, cuando la solicitud constituya el ejercicio de derechos de protección de datos, el cumplimiento de las obligaciones previstas en el RGPD. Los datos se conservarán durante 12 meses desde el cierre de la solicitud, salvo que exista una reclamación, investigación o deber legal que justifique una conservación adicional. Podrán acceder a ellos los proveedores que presten servicios de correo, almacenamiento o soporte bajo instrucciones de DesarrolloSeguro. Puedes ejercer tus derechos de acceso, rectificación, supresión, oposición, limitación y los demás reconocidos por la normativa aplicable mediante ${rightsChannel}.`;

export type PendingReviewRequestTexts = {
  /** Título de la sección. No bloquea la publicación: sin él no se muestra ninguno. */
  heading: string | null;
  /** «[canal de derechos]» de la política: pendiente de confirmación del usuario. */
  rightsChannel: string | null;
  submit: string | null;
  factualErrorOption: string | null;
  otherReviewOption: string | null;
  sendFailed: string | null;
};

export const PENDING_REVIEW_REQUEST_TEXTS: PendingReviewRequestTexts = {
  heading: null,
  rightsChannel: null,
  submit: null,
  factualErrorOption: null,
  otherReviewOption: null,
  sendFailed: null,
};

export type ReviewRequestCopy = typeof APPROVED_REVIEW_REQUEST_COPY & {
  heading: string | null;
  policy: string;
  submit: string;
  factualErrorOption: string;
  otherReviewOption: string;
  sendFailed: string;
};

export function publishReviewRequestCopy(texts: PendingReviewRequestTexts): ReviewRequestCopy | null {
  const { heading, rightsChannel, submit, factualErrorOption, otherReviewOption, sendFailed } = texts;
  if (!rightsChannel || !submit || !factualErrorOption || !otherReviewOption || !sendFailed) return null;
  return {
    ...APPROVED_REVIEW_REQUEST_COPY,
    heading,
    policy: approvedPolicy(rightsChannel),
    submit,
    factualErrorOption,
    otherReviewOption,
    sendFailed,
  };
}

export const PUBLISHED_REVIEW_REQUEST_COPY = publishReviewRequestCopy(PENDING_REVIEW_REQUEST_TEXTS);
