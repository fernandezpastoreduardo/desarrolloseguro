/** Vistas del informe (RS-11 y RS-12, provisionales). */
export const REPORT_VIEWS_COPY = {
  listTitle: "Ver con detalle",
  titles: {
    cookies: "Cookies y aviso",
    conexiones: "Con quién se conecta",
  },
  steps: {
    enter: "Al entrar, sin tocar nada",
    notice: (seconds: string) => `A los ${seconds} segundos apareció el aviso`,
  },
} as const;
