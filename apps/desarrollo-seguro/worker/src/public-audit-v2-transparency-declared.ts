/**
 * Datos que la web declara recabar, ella o sus socios y terceros, si se acepta (spec public-audit-v2-transparency.md).
 * Función pura sobre el texto del aviso y de su panel: una frase cuenta solo si nombra datos, dice que se recogen o se
 * tratan y quién lo hace (la web en primera persona o sus socios, proveedores, colaboradores o terceros), sin negarlo.
 * Salen códigos de catálogos cerrados: ningún texto del sitio ni nombre de empresa.
 */
import {
  PUBLIC_AUDIT_TRANSPARENCY_DECLARED_DATA_CODES_V1,
  PUBLIC_AUDIT_TRANSPARENCY_DECLARED_RECIPIENTS_V1,
  PUBLIC_AUDIT_TRANSPARENCY_DECLARED_SOURCES_V1,
  type PublicAuditTransparencyDeclaredDataCodeV1,
  type PublicAuditTransparencyDeclaredDataItemV1,
  type PublicAuditTransparencyDeclaredDataV1,
  type PublicAuditTransparencyDeclaredRecipientV1,
  type PublicAuditTransparencyDeclaredSourceV1,
} from "@desarrolloseguro/core";
import type { PublicAuditV2DeclaredPanel } from "./public-audit-v2-transparency-declared-page.js";

export type PublicAuditV2DeclaredTexts = Record<PublicAuditTransparencyDeclaredSourceV1, readonly string[]>;

const TERMS: Readonly<Record<PublicAuditTransparencyDeclaredDataCodeV1, RegExp>> = {
  precise_location: /(geolocalizaci[óo]n|localizaci[óo]n|ubicaci[óo]n)( geogr[áa]fica)? precisa|precise (geo)?location/iu,
  location: /(datos de (geo)?localizaci[óo]n|datos de ubicaci[óo]n|geolocalizaci[óo]n|(su|tu) ubicaci[óo]n)(?!( geogr[áa]fica)? precisa)|location data/iu,
  browsing_data: /(datos|h[áa]bitos|historial) de navegaci[óo]n|(su|tu) navegaci[óo]n|(sus?|tus?) visitas? (en|a|al) (este|esta|el|la|sitio|web|nuestr)|p[áa]ginas (que )?visitad?a?s|browsing (data|history|behaviou?r)/iu,
  ip_address: /direcci(ón|ones|on) (de )?IP(?![\p{L}])|(?<![\p{L}])IP address(es)?/iu,
  cookie_identifiers: /identificador(es)? (de (las )?|((únicos|unicos) )?en (las )?)cookies|cookie identifiers?/iu,
  unique_identifiers: /identificadores [úu]nicos(?! en (las )?cookies)|unique identifiers?/iu,
  device_identifiers: /identificador(es)? (de|del|de su|de tu) ?dispositivos?|device identifiers?/iu,
  device_characteristics: /caracter[íi]sticas (de|del|de su|de tu|de los) ?dispositivos?|device characteristics/iu,
  devices_used: /dispositivos? (que )?(utiliza|utilizad[oa]s|utilice|usa|use|usad[oa]s|emplea)|tipos? de dispositivos?|types? of device|devices? you use/iu,
  interactions: /(datos de interacci[óo]n|(?<![\p{L}])interacciones(?![\p{L}])|(?<![\p{L}])interacci[óo]n (con|en) |interaction data|your interactions)/iu,
  profile_data: /datos de perfil|perfil(es)? de (navegaci[óo]n|usuario)|user profiles?/iu,
  // «Nuestro correo» es el de la web, no un dato que recabe.
  email: /(?<!(nuestro|our) )(correo electr[óo]nico|(?<![\p{L}])e-?mail(?![\p{L}]))/iu,
  phone: /(?<!(nuestro|our) )((n[úu]mero de )?tel[ée]fono|phone number)/iu,
  name: /nombre y apellidos|first and last name/iu,
  registration_data: /datos de registro|registration data/iu,
  personal_data: /datos personales|datos de car[áa]cter personal|personal data/iu,
};

const RECIPIENTS: Readonly<Record<PublicAuditTransparencyDeclaredRecipientV1, RegExp>> = {
  partners: /(?<![\p{L}])(socios|partners)(?![\p{L}])/iu,
  providers: /(?<![\p{L}])(proveedores|vendors)(?![\p{L}])/iu,
  third_parties: /(?<![\p{L}])(terceros|terceras|third[- ]part(y|ies))(?![\p{L}])/iu,
  collaborators: /(?<![\p{L}])colaboradores(?![\p{L}])/iu,
};
/** «Cookies de terceros», «enlaces de terceros»: califican a la cosa, no dicen quién recaba. */
const QUALIFIES_A_THING = /(cookies?|tecnolog[íi]as|enlaces|p[áa]ginas|sitios( web)?|webs?|servicios|contenidos?|aplicaciones)( propi[oa]s)?( y)?( \/)?( o)? (de )?(los )?terceros|third[- ]party (cookies?|sites?|websites?|links?|services?|content)/giu;

/** Formas que dicen que algo se recoge o se trata. */
const PROCESSING = /(?<![\p{L}])((almacen|trat|recab|recopil|utiliz|us|proces|analiz|emple|registr|comunic)(amos|an|ar|ará|arán|aremos|emos|en|ando)|(acced|ced)(emos|en|er|erá|erán|iendo)|reco(g|j)(emos|en|er|erá|erán|emos|an|iendo)|compart(imos|en|ir|irá|irán|iendo)|(obten|obtien|recib)(emos|imos|en|er|ir)|tratamiento|recogida|store|stores|access|collect|collects|process|processes|share|shares|use|uses)(?![\p{L}])/iu;
/** La propia web como quien recoge. */
const FIRST_PERSON = /(?<![\p{L}])((almacen|trat|recab|recopil|utiliz|us|proces|analiz|emple|registr|comunic)(amos|aremos)|(acced|ced|recog|obten)(emos|eremos)|(compart|recib)(imos|iremos)|podemos|nosotros|we)(?![\p{L}])/iu;

/** Negarlo o dejar de hacerlo, rechazar, suscribirse y ejercer derechos. */
const DENIED = /(?<![\p{L}])(no|nunca|tampoco|ni|ning[uú]n\p{L}*|jam[aá]s|sin|not|never|neither|none|without)(?![\p{L}])|n['’]t(?![\p{L}])|(?<![\p{L}])dej\p{L}* de(?![\p{L}])|stop(s|ped)? (sharing|collecting)|rechaz|reject|suscri|subscri|solicit|borr[ae]|supri|derecho|oponer|retirar|delete|erase/iu;
/** Qué es una cookie en general no es lo que esta web recaba. */
const DEFINITION = /(?<![\p{L}])cookies? (es|son) |(?<![\p{L}])(a cookie is|cookies are)(?![\p{L}])|peque[ñn]os? (archivos?|ficheros?)|(archivos?|ficheros?) de texto/iu;
/** Cómo escribir a la web. */
const CONTACT = /escr[íi]b|cont[áa]ct|env[íi](e|a)nos|dirig(irse|ir[áa]|ase)|delegado de protecci[óo]n|contact us|write to/iu;
/** Socios de un club o asociación: son personas inscritas, no destinatarios de datos. */
const MEMBERSHIP = /(?<![\p{L}])(club|abonad[oa]s?|carn[ée]t?|asociaci[óo]n|cooperativa|hazte soci[oa]|[áa]rea de soci[oa]s|cuota de soci[oa]|soci[oa]s? (del|de la|de nuestr[oa]))(?![\p{L}])/iu;

/** Marca con la que las lecturas señalan un elemento de lista. */
export const PUBLIC_AUDIT_V2_LIST_ITEM_MARK = "• ";

type Statement = { text: string; recipients: PublicAuditTransparencyDeclaredRecipientV1[] };

/** `null` si la frase no atribuye a nadie que recoja o trate datos. */
function attributed(sentence: string): PublicAuditTransparencyDeclaredRecipientV1[] | null {
  if ([DENIED, DEFINITION, CONTACT, MEMBERSHIP].some((excluded) => excluded.test(sentence))) return null;
  const actors = sentence.replace(QUALIFIES_A_THING, "$1");
  if (!PROCESSING.test(actors)) return null;
  const recipients = PUBLIC_AUDIT_TRANSPARENCY_DECLARED_RECIPIENTS_V1.filter((code) => RECIPIENTS[code].test(actors));
  return recipients.length > 0 || FIRST_PERSON.test(actors) ? recipients : null;
}

/** Frases que declaran algo. La que termina en «:» alcanza a la línea siguiente y a los elementos de su lista. */
function statements(text: string): Statement[] {
  const found: Statement[] = [];
  let lead: Statement | null = null;
  let announced = false;
  for (const raw of text.split(/[\r\n]+/u)) {
    const line = raw.replace(/\s+/gu, " ").trim();
    if (line === "") continue;
    const item = line.startsWith(PUBLIC_AUDIT_V2_LIST_ITEM_MARK);
    const content = item ? line.slice(PUBLIC_AUDIT_V2_LIST_ITEM_MARK.length) : line;
    if ((item || announced) && lead !== null) {
      announced = false;
      if (!DENIED.test(content) && !DEFINITION.test(content)) found.push({ text: content, recipients: lead.recipients });
      continue;
    }
    lead = null;
    for (const sentence of content.split(/(?<=[.!?;])\s+/u)) {
      const recipients = attributed(sentence);
      if (recipients === null) continue;
      found.push({ text: sentence, recipients });
      if (sentence.endsWith(":")) lead = { text: sentence, recipients };
    }
    announced = lead !== null;
  }
  return found;
}

export function readPublicAuditV2DeclaredData(texts: PublicAuditV2DeclaredTexts): {
  sourcesRead: PublicAuditTransparencyDeclaredSourceV1[];
  items: PublicAuditTransparencyDeclaredDataItemV1[];
} {
  const sourcesRead = PUBLIC_AUDIT_TRANSPARENCY_DECLARED_SOURCES_V1.filter((source) => texts[source].length > 0);
  const bySource = sourcesRead.map((source) => ({ source, statements: texts[source].flatMap(statements) }));
  const items = PUBLIC_AUDIT_TRANSPARENCY_DECLARED_DATA_CODES_V1.flatMap((code) => {
    const backing = bySource.map(({ source, statements: all }) => ({ source, matching: all.filter(({ text }) => TERMS[code].test(text)) }))
      .filter(({ matching }) => matching.length > 0);
    if (backing.length === 0) return [];
    const named = new Set(backing.flatMap(({ matching }) => matching.flatMap(({ recipients }) => recipients)));
    return [{
      code,
      recipients: PUBLIC_AUDIT_TRANSPARENCY_DECLARED_RECIPIENTS_V1.filter((recipient) => named.has(recipient)),
      sources: backing.map(({ source }) => source),
    }];
  });
  return { sourcesRead, items };
}

export type PublicAuditV2DeclaredFacts = {
  /** El aviso tiene un control de aceptar reconocido. */
  accepts: boolean;
  /** Se vio un aviso de consentimiento. `null`: no se pudieron leer sus controles. */
  noticeShown: boolean | null;
  pageComplete: boolean;
  noticeText: string | null;
  noticeFailure: "time_limit" | "read_error" | null;
  /** `null`: no se llegó a intentar. */
  panel: PublicAuditV2DeclaredPanel | null;
};

/** El estado de la lista: qué se leyó, qué no y, sin nada legible, por qué. */
export function publicAuditV2DeclaredDataOf(facts: PublicAuditV2DeclaredFacts): PublicAuditTransparencyDeclaredDataV1 {
  const without = (status: "unreadable" | "not_applicable", reason: PublicAuditTransparencyDeclaredDataV1["reason"]) =>
    ({ status, reason, sourcesRead: [], sourcesNotRead: [], items: [] });
  const unread = () => without("unreadable", facts.noticeFailure ?? "notice_unread");
  if (facts.noticeShown === null) return unread();
  if (!facts.noticeShown) return facts.pageComplete ? without("not_applicable", "no_notice") : unread();
  if (!facts.accepts) return without("not_applicable", "no_accept_option");
  if (facts.noticeText === null) return unread();
  const panel = facts.panel ?? { status: "not_read" as const, reason: "time_limit" as const };
  const { sourcesRead, items } = readPublicAuditV2DeclaredData({
    notice: [facts.noticeText], panel: panel.status === "read" ? [panel.text] : [],
  });
  return {
    status: items.length > 0 ? "declared" : "none_recognized",
    reason: null,
    sourcesRead,
    sourcesNotRead: panel.status === "read" ? [] : [{ source: "panel", reason: panel.reason }],
    items,
  };
}
