/** Textos provisionales (textos-a-comprobar-por-el-abogado.md, DM-1 a DM-3): por qué una parte consta «No evaluada». */
export const DIMENSION_MISSING_COPY = {
  names: { privacy: "Privacidad", legal: "Cumplimiento legal", performance: "Rendimiento" },
  /** Comprobación (por identificador de control) que no se pudo hacer. */
  checks: {
    P1: "los identificadores enviados antes de elegir",
    P2: "los identificadores tras rechazar",
    P3: "los identificadores acreditados tras rechazar",
    P4: "las peticiones a rastreadores tras rechazar",
    L1: "el almacenamiento no exento antes de elegir",
    L2: "el almacenamiento tras rechazar",
    L3: "las cookies no exentas sin aviso",
    L4: "la forma de rechazar en el primer paso",
    R1: "la nota de rendimiento",
  } as Readonly<Record<string, string>>,
  paidReject: "Para rechazar en el primer paso hay que pagar, y no compramos nada para comprobarlo: no se pudo comprobar",
  generic: "No se pudo comprobar",
  sentence: (name: string, what: string) => `${name}: ${what}.`,
} as const;
