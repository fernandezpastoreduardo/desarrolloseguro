/**
 * Vector de prueba de `ds-canonical-json-v1`, compartido por la prueba de TypeScript y la de PostgreSQL.
 * Claves fuera de ASCII a propósito: U+E000 va antes que U+1F600 por punto de código (en UTF-16 iría después).
 */
export const CANONICAL_VECTOR = {
  source: String.raw`{"b":[1.50,-0.0,1e21,0.05,true,false,null],"a":{"ñ":"línea\n\t\"\\\u0001","\uE000":1,"😀":2},"A":""}`,
  canonical: `{"A":"","a":{"ñ":${String.raw`"línea\n\t\"\\\u0001"`},"\uE000":1,"😀":2},` +
    `"b":[1.5,0,1000000000000000000000,0.05,true,false,null]}`,
  sha256: "d6d72874e1ad8b7bb76c09c1bf406e58e4db50fb36afcd80e6063937db6c0f28",
} as const;
