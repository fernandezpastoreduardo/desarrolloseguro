/** Agrupación de «Con quién se conecta» (RS-20, provisional). Cuenta dominios observados; no dice qué recibió nadie. */
export const CONNECTION_GROUPS_COPY = {
  total: (count: number) => count === 1
    ? "El navegador se conectó con 1 dominio de terceros."
    : `El navegador se conectó con ${count} dominios de terceros.`,
  listLabel: "Dominios por servicio reconocido",
  unattributed: "Servicio no identificado en nuestro catálogo",
  domains: (count: number) => count === 1 ? "1 dominio" : `${count} dominios`,
  detail: (count: number) => `Dominio a dominio (${count})`,
} as const;
