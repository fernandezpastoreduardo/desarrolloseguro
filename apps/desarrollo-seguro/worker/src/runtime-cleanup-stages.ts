/**
 * Limpieza por etapas: los borrados de una etapa se lanzan a la vez (no dependen entre sí) y la siguiente etapa solo
 * empieza cuando todos han terminado. Un borrado que devuelve `false` o lanza una excepción cuenta como fallido, pero
 * nunca impide que se intenten los demás: ningún contenedor, red o volumen queda sin intentar por un fallo anterior.
 */
export type RuntimeCleanupStep = () => Promise<boolean>;

/** `true` si algún borrado de alguna etapa falló (devolvió `false` o lanzó). */
export async function runRuntimeCleanupStages(stages: readonly (readonly RuntimeCleanupStep[])[]): Promise<boolean> {
  let failed = false;
  for (const stage of stages) {
    const settled = await Promise.allSettled(stage.map((step) => step()));
    if (settled.some((result) => result.status === "rejected" || !result.value)) failed = true;
  }
  return failed;
}
