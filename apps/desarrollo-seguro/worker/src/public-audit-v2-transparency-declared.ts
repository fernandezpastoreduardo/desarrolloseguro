/**
 * Datos que el propio sitio declara que se comparten si se pulsa «Aceptar» (spec public-audit-v2-transparency.md). Función
 * pura sobre textos del sitio: solo cuenta una frase que nombra datos y, además, a socios o terceros, sin negarlo. Salen
 * códigos de un catálogo cerrado y, por cada uno, un extracto literal acotado.
 */
import {
  PUBLIC_AUDIT_TRANSPARENCY_DECLARED_DATA_CODES_V1,
  PUBLIC_AUDIT_TRANSPARENCY_DECLARED_SOURCES_V1,
  PUBLIC_AUDIT_TRANSPARENCY_QUOTE_MAX_CHARS_V1,
  type PublicAuditTransparencyDeclaredDataCodeV1,
  type PublicAuditTransparencyDeclaredDataV1,
  type PublicAuditTransparencyDeclaredSourceV1,
} from "@desarrolloseguro/core";

export type PublicAuditV2DeclaredTexts = Record<PublicAuditTransparencyDeclaredSourceV1, readonly string[]>;

const TERMS: Readonly<Record<PublicAuditTransparencyDeclaredDataCodeV1, RegExp>> = {
  personal_data: /datos personales|datos de car[áa]cter personal|personal data/iu,
  ip_address: /direcci(ón|ones|on) (de )?IP\b|\bIP address(es)?\b/iu,
  cookie_identifiers: /identificador(es)? (de (las )?|((únicos|unicos) )?en (las )?)cookies|cookie identifiers?/iu,
  unique_identifiers: /identificadores [úu]nicos(?! en (las )?cookies)|unique identifiers?/iu,
  device_identifiers: /identificador(es)? (de|del|de su|de tu) ?dispositivos?|device identifiers?/iu,
  device_characteristics: /caracter[íi]sticas (de|del|de su|de tu|de los) ?dispositivos?|device characteristics/iu,
  precise_location: /(geolocalizaci[óo]n|localizaci[óo]n|ubicaci[óo]n)( geogr[áa]fica)? precisa|precise (geo)?location/iu,
  location: /(datos de (geo)?localizaci[óo]n|datos de ubicaci[óo]n|geolocalizaci[óo]n|(su|tu) ubicaci[óo]n)(?!( geogr[áa]fica)? precisa)|location data/iu,
  browsing_data: /(datos|h[áa]bitos|historial) de navegaci[óo]n|(su|tu) navegaci[óo]n|(su|tu) visita (en|a) (este|esta)|p[áa]ginas (que )?visitad?a?s|browsing (data|history|behaviou?r)/iu,
  profile_data: /datos de perfil|perfil(es)? de (navegaci[óo]n|usuario)|user profiles?/iu,
  email: /correo electr[óo]nico|\be-?mail\b/iu,
  phone: /(n[úu]mero de )?tel[ée]fono|phone number/iu,
  name: /nombre y apellidos|first and last name/iu,
  registration_data: /datos de registro|registration data/iu,
};
const PARTNERS = /\b(socios|partners|proveedores|vendors|terceros|terceras|colaboradores|third[- ]part(y|ies))\b/iu;
/** Negaciones, rechazo, suscripción y ejercicio de derechos: en esas frases no se atribuye nada. */
const EXCLUDED = /(?<![\p{L}])(no|nunca|tampoco|ni|ning[uú]n\p{L}*|jam[aá]s|sin|not|never|neither|none|without)(?![\p{L}])|n['’]t(?![\p{L}])|rechaz|reject|suscri|subscri|solicit|borr[ae]|supri|derecho|oponer|retirar|delete|erase/iu;
/** Marca con la que las lecturas señalan un elemento de lista. */
export const PUBLIC_AUDIT_V2_LIST_ITEM_MARK = "• ";
/** Correo, enlace, dominio, o ejemplos de quiénes son los socios. */
const UNQUOTABLE = /@|https?:|www\.|[\p{L}\p{N}]\.\p{L}{2,}|(socios|partners|proveedores|vendors|terceros|colaboradores|empresas)\s*(\(|(como|tales como|entre (ellos|ellas|otros|los que)|incluid[oa]s?|incluyendo|such as|including|like)(?![\p{L}]))/iu;
/**
 * Únicas palabras con mayúscula que se admiten en una cita. Cualquier otra puede ser el nombre de una empresa, también al
 * empezar la frase: ante la duda no se cita. Ninguna entrada puede ser el nombre de una empresa.
 */
const CAPITALIZED_WORDS: ReadonlySet<string> = new Set((
  "a aceptar accept al algunas algunos almacenamos almacenar acceder además al asimismo así by cada como compartimos con " +
  "consentimiento contenido cookie cookies crear cuando data datos de del desarrollar device dirección direcciones " +
  "dispositivo dispositivos el en entre esta estas este estos gdpr haciendo id identificador identificadores ids if in " +
  "información ip la las le les lo los mediante medir mejorar nosotros nuestra nuestras nuestro nuestros o on our para " +
  "partners podemos política por privacidad proveedores publicidad pulsando recogemos rgpd se según seleccionar si sitio " +
  "socios su sus también tanto tcf terceros the their this tratamos tu tus un una unas unos usamos usar use utilizamos " +
  "utilizar vendors we web with y you your"
).split(" "));

/** `true` si la frase puede contener el nombre propio de una empresa (decisión 31: no se publican nombres de socios). */
function mayNameSomeone(statement: string): boolean {
  if (UNQUOTABLE.test(statement)) return true;
  return (statement.match(/[\p{L}\p{N}]+/gu) ?? []).some((word) =>
    /\p{Lu}/u.test(word) ? !CAPITALIZED_WORDS.has(word.toLowerCase()) : /\p{L}/u.test(word) && /\p{N}/u.test(word));
}

/** Frases que declaran algo sobre socios. Los elementos de una lista heredan la frase que la anuncia. */
function statements(text: string): string[] {
  const found: string[] = [];
  let lead: string | null = null;
  for (const raw of text.split(/[\r\n]+/u)) {
    // eslint-disable-next-line no-control-regex
    const line = raw.replace(/[\u0000-\u001f\u007f<>\s]+/gu, " ").trim();
    if (line === "") continue;
    const item = line.startsWith(PUBLIC_AUDIT_V2_LIST_ITEM_MARK);
    const content = item ? line.slice(PUBLIC_AUDIT_V2_LIST_ITEM_MARK.length) : line;
    if (item && lead !== null) {
      if (!EXCLUDED.test(content)) found.push(`${lead} … ${content}`);
      continue;
    }
    lead = null;
    for (const sentence of content.split(/(?<=[.!?;])\s+/u)) {
      if (!PARTNERS.test(sentence) || EXCLUDED.test(sentence)) continue;
      found.push(sentence);
      if (sentence.endsWith(":")) lead = sentence;
    }
  }
  return found;
}

/** Ventana acotada alrededor del dato, cortada entre palabras. */
function excerpt(statement: string, term: RegExp): string | null {
  const max = PUBLIC_AUDIT_TRANSPARENCY_QUOTE_MAX_CHARS_V1;
  let text = statement;
  if (statement.length > max) {
    const at = term.exec(statement)!.index;
    const start = Math.max(0, Math.min(at - max / 3, statement.length - max));
    const window = statement.slice(start, start + max - 4);
    const from = start === 0 ? 0 : window.indexOf(" ") + 1;
    const to = start + window.length >= statement.length ? window.length : window.lastIndexOf(" ");
    text = `${start === 0 ? "" : "… "}${window.slice(from, to)}${to === window.length ? "" : " …"}`;
  }
  return text;
}

export function readPublicAuditV2DeclaredData(texts: PublicAuditV2DeclaredTexts): PublicAuditTransparencyDeclaredDataV1 {
  const sourcesRead = PUBLIC_AUDIT_TRANSPARENCY_DECLARED_SOURCES_V1.filter((source) => texts[source].length > 0);
  const bySource = sourcesRead.map((source) => ({ source, statements: texts[source].flatMap(statements) }));
  const items = PUBLIC_AUDIT_TRANSPARENCY_DECLARED_DATA_CODES_V1.flatMap((code) => {
    const term = TERMS[code];
    const backing = bySource.flatMap(({ source, statements: all }) => {
      const matching = all.filter((candidate) => term.test(candidate));
      // Se mira la frase entera, no solo el extracto: la primera de la fuente que no pueda nombrar a nadie.
      const quotable = matching.find((candidate) => !mayNameSomeone(candidate));
      return matching.length === 0 ? [] : [{ source, text: quotable === undefined ? null : excerpt(quotable, term) }];
    });
    if (backing.length === 0) return [];
    const quoted = backing.find((entry): entry is { source: PublicAuditTransparencyDeclaredSourceV1; text: string } =>
      entry.text !== null);
    return [{ code, sources: backing.map(({ source }) => source), quote: quoted ?? null }];
  });
  return { sourcesRead, items };
}
