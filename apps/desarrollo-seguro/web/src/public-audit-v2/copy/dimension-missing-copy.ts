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
    L4: "cómo rechazar en el primer paso",
    R1: "la nota de rendimiento",
  } as Readonly<Record<string, string>>,
  paidReject: "En el primer paso, el aviso mostraba una alternativa de pago para rechazar. No se realizó ningún pago y no se pudo comprobar el comportamiento posterior. No se pudo comprobar",
  /** Literal del dictamen 53, punto 12, junto a una Privacidad puntuada solo con lo anterior a la elección. */
  paidRejectUntested: "En el primer paso, el aviso mostraba una alternativa de pago para rechazar. No se realizó ningún pago y no se pudo comprobar el comportamiento posterior.",
  /** Provisional (PAGO-2): «pagar o aceptar» sin nada que restar antes de elegir. */
  paidRejectNoScore: "Sin nota. En el primer paso, el aviso mostraba una alternativa de pago para rechazar. No se realizó ningún pago y no se pudo probar el rechazo.",
  generic: "No se pudo comprobar",
  sentence: (name: string, what: string) => `${name}: ${what}.`,
  /** RS-2: la parte falta solo porque no se pudo probar qué ocurre tras rechazar. */
  onlyAfterReject: (name: string) => `Falta la parte de ${name}: no pudimos comprobar qué ocurre después de rechazar.`,
} as const;
