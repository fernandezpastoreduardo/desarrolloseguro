/**
 * Listas generadas de «solo X» (reglas de la central, 2026-12-25): solo/únicamente + (nada, artículo, «cookies» o ambos) +
 * adjetivo, con sus traducciones a ca, gl, eu, en, fr y pt. Solo coincide el nombre completo.
 * - «Solo lo necesario» (necesarias, esenciales, imprescindibles): rechazo global.
 * - «Solo técnicas» y «solo funcionales»: no afirman qué queda excluido; son opción equivalente, nunca rechazo.
 */
const combine = (...parts: ReadonlyArray<ReadonlyArray<string>>): string[] =>
  parts.reduce<string[]>((done, options) => done.flatMap((head) => options.map((next) => `${head} ${next}`.trim())), [""]);

type Adjectives = Record<"es" | "ca" | "gl" | "eu" | "en" | "fr" | "pt", ReadonlyArray<string>>;

function onlyNames(adjectives: Adjectives): string[] {
  // Euskera: el orden cambia y el artículo va en el sufijo; el adjetivo ya trae las dos formas.
  const only = ["soilik", "bakarrik"];
  return [
    ...combine(["Solo", "Únicamente"], ["", "las", "cookies", "las cookies"], adjectives.es),
    ...combine(["Només", "Únicament", "Solament"], ["", "les", "cookies", "galetes", "les cookies", "les galetes"], adjectives.ca),
    ...combine(["Só", "Unicamente"], ["", "as", "cookies", "as cookies"], adjectives.gl),
    ...combine(adjectives.eu, only), ...combine(only, adjectives.eu),
    ...combine(["Only"], ["", "the"], adjectives.en, ["", "cookies"]),
    ...combine(adjectives.en, ["", "cookies"], ["only"]),
    ...combine(["Uniquement", "Seulement"], ["", "les", "cookies", "les cookies"], adjectives.fr),
    ...combine(["Cookies"], adjectives.fr, ["uniquement"]),
    ...combine(["Só", "Apenas", "Somente", "Unicamente"], ["", "os", "cookies", "os cookies"], adjectives.pt),
  ];
}

export const ONLY_NECESSARY_NAMES: ReadonlyArray<string> = onlyNames({
  es: ["necesarias", "esenciales", "imprescindibles"],
  ca: ["necessàries", "essencials", "imprescindibles"],
  gl: ["necesarias", "esenciais", "imprescindibles"],
  eu: ["beharrezkoak", "funtsezkoak", "ezinbestekoak", "beharrezko cookieak", "funtsezko cookieak", "ezinbesteko cookieak"],
  en: ["necessary", "essential", "indispensable"],
  fr: ["nécessaires", "essentiels", "essentielles", "indispensables"],
  pt: ["necessários", "essenciais", "imprescindíveis", "indispensáveis"],
});

export const ONLY_TECHNICAL_NAMES: ReadonlyArray<string> = onlyNames({
  es: ["técnicas"], ca: ["tècniques"], gl: ["técnicas"], eu: ["teknikoak", "cookie teknikoak"], en: ["technical"],
  fr: ["techniques"], pt: ["técnicos"],
});

export const ONLY_FUNCTIONAL_NAMES: ReadonlyArray<string> = onlyNames({
  es: ["funcionales"], ca: ["funcionals"], gl: ["funcionais"], eu: ["funtzionalak", "cookie funtzionalak"], en: ["functional"],
  fr: ["fonctionnels", "fonctionnelles"], pt: ["funcionais"],
});

/**
 * «Aceptar necesarias», «Permitir esenciales», «Aceptar funcionales»: un aceptar acotado no afirma que rechace; es un
 * sustituto que se pulsa (L4 y REJ2). Solo coincide el nombre completo y sin «solo».
 */
function limitedAcceptNames(adjectives: ReadonlyArray<string>, catalan: ReadonlyArray<string> = []): string[] {
  return [
    ...combine(["Aceptar", "Permitir", "Usar"], ["", "las", "cookies", "las cookies"], adjectives),
    ...combine(["Acceptar", "Permetre"], ["", "les", "galetes", "les galetes", "cookies"], catalan),
  ];
}

export const ACCEPT_NECESSARY_NAMES: ReadonlyArray<string> = [
  ...limitedAcceptNames(["necesarias", "esenciales", "imprescindibles"], ["necessàries", "essencials"]),
  ...combine(["Accept", "Allow", "Use"], ["necessary", "essential", "required"], ["", "cookies"]),
];
export const ACCEPT_TECHNICAL_NAMES: ReadonlyArray<string> = [
  ...limitedAcceptNames(["técnicas"], ["tècniques"]),
  ...combine(["Accept", "Allow", "Use"], ["technical"], ["", "cookies"]),
];
export const ACCEPT_FUNCTIONAL_NAMES: ReadonlyArray<string> = [
  ...limitedAcceptNames(["funcionales"], ["funcionals"]),
  ...combine(["Accept", "Allow", "Use"], ["functional"], ["", "cookies"]),
];
