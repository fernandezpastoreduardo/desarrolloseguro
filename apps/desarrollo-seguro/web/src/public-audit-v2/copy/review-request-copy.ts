/*
 * Textos del formulario de revisión de un informe.
 *
 * APPROVED: literales de los dictámenes 38 y 39; el canal de derechos de la política lo confirmó el usuario.
 * PROVISIONAL: redacción llana sin aprobación jurídica, anotada en textos-a-comprobar-por-el-abogado.md. Solo se ven
 * con la bandera DS_PUBLIC_REVIEW_REQUEST_ENABLED encendida, que está apagada por defecto y no se enciende hasta que
 * el abogado los apruebe o los sustituya.
 */
export const APPROVED_REVIEW_REQUEST_COPY = {
  hostnameLabel: "Dominio o informe afectado",
  typeLabel: "Tipo de solicitud",
  reasonLabel: "Motivo de la solicitud",
  emailLabel: "Correo de contacto",
  evidenceLabel: "Evidencia adicional, opcional",
  notice: "Las solicitudes serán revisadas conforme a la información disponible y a los criterios de DesarrolloSeguro. Se comunicará el resultado de la revisión cuando se haya podido valorar la solicitud. La presentación de una solicitud no implica la retirada o modificación automática del informe.",
  acknowledgement: "Hemos recibido tu solicitud de revisión. La analizaremos y te comunicaremos el resultado cuando finalice la comprobación. Si la solicitud se refiere a derechos de protección de datos, se aplicarán los plazos previstos por la normativa aplicable.",
  policy: "DesarrolloSeguro tratará los datos facilitados en este formulario, como el dominio, el correo de contacto y el motivo de la solicitud, para gestionar, revisar y responder a solicitudes de corrección, retirada o aclaración de informes, así como para documentar las decisiones adoptadas y defender posibles reclamaciones. La base jurídica será el interés legítimo de gestionar la integridad de los informes y, cuando la solicitud constituya el ejercicio de derechos de protección de datos, el cumplimiento de las obligaciones previstas en el RGPD. Los datos se conservarán durante 12 meses desde el cierre de la solicitud, salvo que exista una reclamación, investigación o deber legal que justifique una conservación adicional. Podrán acceder a ellos los proveedores que presten servicios de correo, almacenamiento o soporte bajo instrucciones de DesarrolloSeguro. Puedes ejercer tus derechos de acceso, rectificación, supresión, oposición, limitación y los demás reconocidos por la normativa aplicable mediante contacto@desarrolloseguro.org.",
} as const;

export const PROVISIONAL_REVIEW_REQUEST_COPY = {
  heading: "Pedir la revisión de este informe",
  submit: "Enviar solicitud",
  factualErrorOption: "Un dato del informe es erróneo",
  otherReviewOption: "Pido otra revisión del informe",
  sendFailed: "No se ha podido enviar la solicitud. Lo que has escrito sigue aquí. Inténtalo más tarde o escribe a contacto@desarrolloseguro.org.",
} as const;

export const REVIEW_REQUEST_COPY = { ...APPROVED_REVIEW_REQUEST_COPY, ...PROVISIONAL_REVIEW_REQUEST_COPY } as const;
