/*
 * Textos del formulario de revisión de un informe. Literales de los dictámenes 38, 39 y 40 (el 40 fija el título, el
 * botón, las dos opciones, el error y el acuse); el canal de derechos de la política lo confirmó el usuario.
 * La bandera DS_PUBLIC_REVIEW_REQUEST_ENABLED está apagada por defecto y sigue así hasta que el usuario configure SMTP.
 */
export const REVIEW_REQUEST_COPY = {
  heading: "Solicitar la revisión o retirada de un informe",
  hostnameLabel: "Dominio o informe afectado",
  typeLabel: "Tipo de solicitud",
  factualErrorOption: "Solicitar corrección por error factual",
  otherReviewOption: "Solicitar otra revisión",
  reasonLabel: "Motivo de la solicitud",
  emailLabel: "Correo de contacto",
  evidenceLabel: "Evidencia adicional, opcional",
  submit: "Enviar solicitud",
  // Rechazo del servidor (dictamen 41, literal recibido).
  serverRejected: "No se pudo enviar la solicitud porque el servidor rechazó el envío. Inténtalo de nuevo más tarde. Si el problema continúa, puedes escribir a contacto@desarrolloseguro.org.",
  // Límite de envíos (dictamen 41, literal recibido).
  sendLimited: "Se ha alcanzado el límite de solicitudes permitido. Inténtalo de nuevo más tarde. Si necesitas aportar información adicional, puedes escribir a contacto@desarrolloseguro.org.",
  // Error genérico: redacción llana, no literal del dictamen y sin marca de provisional.
  sendFailed: "No se pudo enviar la solicitud. Inténtalo de nuevo más tarde o escribe a contacto@desarrolloseguro.org.",
  notice: "Las solicitudes serán revisadas conforme a la información disponible y a los criterios de DesarrolloSeguro. Se comunicará el resultado de la revisión cuando se haya podido valorar la solicitud. La presentación de una solicitud no implica la retirada o modificación automática del informe.",
  acknowledgement: "Solicitud enviada. Se revisará conforme a la información recibida y se comunicará el resultado cuando finalice la comprobación. Si la solicitud constituye un ejercicio de derechos de protección de datos, se aplicarán los plazos previstos por la normativa aplicable.",
  policy: "DesarrolloSeguro tratará los datos facilitados en este formulario, como el dominio, el correo de contacto y el motivo de la solicitud, para gestionar, revisar y responder a solicitudes de corrección, retirada o aclaración de informes, así como para documentar las decisiones adoptadas y defender posibles reclamaciones. La base jurídica será el interés legítimo de gestionar la integridad de los informes y, cuando la solicitud constituya el ejercicio de derechos de protección de datos, el cumplimiento de las obligaciones previstas en el RGPD. Los datos se conservarán durante 12 meses desde el cierre de la solicitud, salvo que exista una reclamación, investigación o deber legal que justifique una conservación adicional. Podrán acceder a ellos los proveedores que presten servicios de correo, almacenamiento o soporte bajo instrucciones de DesarrolloSeguro. Puedes ejercer tus derechos de acceso, rectificación, supresión, oposición, limitación y los demás reconocidos por la normativa aplicable mediante contacto@desarrolloseguro.org.",
} as const;
