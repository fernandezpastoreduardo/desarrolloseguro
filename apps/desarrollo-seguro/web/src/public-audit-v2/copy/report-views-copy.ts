/** Vistas del informe (RS-11 y RS-12, provisionales). */
export const REPORT_VIEWS_COPY = {
  listTitle: "Ver con detalle",
  titles: {
    cookies: "Cookies y aviso",
    conexiones: "Con quién se conecta",
  },
  intros: {
    cookies: "Aquí ves, paso a paso, qué se guardó en un navegador limpio al entrar en esta web, qué encontramos sobre su aviso de cookies y qué observamos tras rechazar, cuando pudimos probarlo. Nunca publicamos los valores de las cookies.",
    conexiones: "Aquí ves con qué dominios de terceros se conectó el navegador al visitar esta web y cuáles corresponden a un servicio que reconocemos. No sabemos qué hizo cada empresa con esas conexiones ni deducimos quién es por el nombre.",
  },
  steps: {
    enter: "Al entrar, sin tocar nada",
    notice: (seconds: string) => `A los ${seconds} segundos apareció el aviso`,
  },
} as const;
