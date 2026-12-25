/**
 * Metodología en vigor para el aviso «Rúbrica anterior». Es una constante de la propia versión de la web, no una bandera:
 * se cambia en el MISMO cambio que hace que el worker publique la rúbrica con Seguridad (mac/seguridad: `public-audit-rubric-v3`).
 * Un informe lleva escrita su `rubricVersion`; el aviso sale solo si esa versión no es la vigente.
 */
export const CURRENT_PUBLIC_AUDIT_RUBRIC_VERSION: string = "public-audit-rubric-v3";
