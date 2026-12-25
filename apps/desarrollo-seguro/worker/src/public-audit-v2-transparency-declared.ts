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
const EXCLUDED = /(?<![\p{L}])(no|nunca|tampoco|ni|not|never|neither)(?![\p{L}])|rechaz|reject|suscri|subscri|solicit|borr[ae]|supri|derecho|oponer|retirar|delete|erase/iu;
/** Marca con la que las lecturas señalan un elemento de lista. */
export const PUBLIC_AUDIT_V2_LIST_ITEM_MARK = "• ";
const UNQUOTABLE = /@|https?:|www\./iu;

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
  return UNQUOTABLE.test(text) ? null : text;
}

export function readPublicAuditV2DeclaredData(texts: PublicAuditV2DeclaredTexts): PublicAuditTransparencyDeclaredDataV1 {
  const sourcesRead = PUBLIC_AUDIT_TRANSPARENCY_DECLARED_SOURCES_V1.filter((source) => texts[source].length > 0);
  const bySource = sourcesRead.map((source) => ({ source, statements: texts[source].flatMap(statements) }));
  const items = PUBLIC_AUDIT_TRANSPARENCY_DECLARED_DATA_CODES_V1.flatMap((code) => {
    const term = TERMS[code];
    const backing = bySource.flatMap(({ source, statements: all }) => {
      const statement = all.find((candidate) => term.test(candidate));
      return statement === undefined ? [] : [{ source, text: excerpt(statement, term) }];
    });
    if (backing.length === 0) return [];
    const quoted = backing.find((entry): entry is { source: PublicAuditTransparencyDeclaredSourceV1; text: string } =>
      entry.text !== null);
    return [{ code, sources: backing.map(({ source }) => source), quote: quoted ?? null }];
  });
  return { sourcesRead, items };
}
