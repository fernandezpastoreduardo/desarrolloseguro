/**
 * Lista generada de «solo lo necesario» (regla de la central, 2026-12-25): solo/únicamente + (nada, artículo, «cookies» o
 * ambos) + necesarias/esenciales/imprescindibles, con sus traducciones a ca, gl, eu, en, fr y pt. Solo coincide el nombre
 * completo. «Técnicas» y «funcionales» no están: no afirman qué queda excluido.
 */
const combine = (...parts: ReadonlyArray<ReadonlyArray<string>>): string[] =>
  parts.reduce<string[]>((done, options) => done.flatMap((head) => options.map((next) => `${head} ${next}`.trim())), [""]);

/** Euskera: el orden cambia y el artículo va en el sufijo. */
const basque = (): string[] => {
  const phrases = [
    "beharrezkoak", "funtsezkoak", "ezinbestekoak", "beharrezko cookieak", "funtsezko cookieak", "ezinbesteko cookieak",
  ];
  const only = ["soilik", "bakarrik"];
  return [...combine(phrases, only), ...combine(only, phrases)];
};

export const ONLY_NECESSARY_NAMES: ReadonlyArray<string> = [
  // es
  ...combine(["Solo", "Únicamente"], ["", "las", "cookies", "las cookies"], ["necesarias", "esenciales", "imprescindibles"]),
  // ca
  ...combine(["Només", "Únicament", "Solament"], ["", "les", "cookies", "galetes", "les cookies", "les galetes"],
    ["necessàries", "essencials", "imprescindibles"]),
  // gl
  ...combine(["Só", "Unicamente"], ["", "as", "cookies", "as cookies"], ["necesarias", "esenciais", "imprescindibles"]),
  // eu
  ...basque(),
  // en
  ...combine(["Only"], ["", "the"], ["necessary", "essential", "indispensable"], ["", "cookies"]),
  ...combine(["Necessary", "Essential", "Indispensable"], ["", "cookies"], ["only"]),
  // fr
  ...combine(["Uniquement", "Seulement"], ["", "les", "cookies", "les cookies"],
    ["nécessaires", "essentiels", "essentielles", "indispensables"]),
  ...combine(["Cookies"], ["nécessaires", "essentiels", "indispensables"], ["uniquement"]),
  // pt
  ...combine(["Só", "Apenas", "Somente", "Unicamente"], ["", "os", "cookies", "os cookies"],
    ["necessários", "essenciais", "imprescindíveis", "indispensáveis"]),
];
