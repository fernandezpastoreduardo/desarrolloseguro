# Control previo al despliegue en local

Levanta la pila de `compose.production.yaml` en el equipo, pide análisis desde la web y comprueba los informes y las
banderas. Sirve para ver antes del despliegue que una bandera no llega a un proceso o que un informe no se pinta.

```bash
bash scripts/predeploy-stack/run.sh --tree /ruta/del/arbol --out /ruta/de/salida
```

| Opción | Uso |
| --- | --- |
| `--tree` | Árbol del repositorio que se construye y se levanta. Puede ser otro worktree. |
| `--out` | Directorio de resultados. |
| `--domains "a b"` | Subconjunto de los siete dominios autorizados. Sin la opción, los siete. Repetir un dominio en la misma pila no lo vuelve a analizar: durante 10 minutos se reutiliza el informe (salidas `<dominio>-2`). Para repeticiones reales, pila limpia: otra ejecución. |
| `--keep-images` | No borra al terminar las imágenes `desarrolloseguro-*:predeploy-<sha>`. |

## Requisitos

Linux con Docker y Compose, `node`, `openssl` y salida a Internet. Solo se descargan las imágenes base y las
dependencias declaradas en los Dockerfiles. No hace falta `pnpm install` en el árbol.

## Resultado

Código 0 solo si no falla ninguna bandera y todos los informes quedan completos y pintados sin errores de página;
un informe incompleto es un fallo. En `--out`:

- `flags-static.txt` y `flags-runtime.txt`: qué banderas lee cada proceso y los fallos (`FALLO`) o ausencias
  justificadas (`EXCEPCION`).
- `<dominio>.png`, `.txt`, `.report.json` y `.result.json`: informe tal como lo ve la web.
- `build-*.log`, `up.log`, `compose.log`, `observed.jsonl` y las dos configuraciones de compose.

## Límites

No aplica el cortafuegos de salida del servidor, no hay proxy público delante y la transparencia de encargados queda
apagada, como en el compose. No sustituye a las puertas de CI ni a la verificación posterior al despliegue.
