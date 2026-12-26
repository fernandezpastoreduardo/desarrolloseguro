# Revisión interna de Grumphya en los informes públicos (PRIV1)

Estado: implementada **con la bandera apagada**. No se enciende hasta que el desarrollador confirme que Grumphya
consiente publicar este resumen. Variante elegida: la que publica menos.

## Alcance

- Solo el **último** informe V2 publicado de `grumphya.com`. Ni informes anteriores, ni historial, listados o insignia,
  ni ningún otro dominio (`desarrolloseguro.org` incluido).
- Solo dos datos: **día** de la revisión y **resultado global**. Sin áreas, criterios, recuentos, puntuación, motivos,
  hora, diagnóstico, operaciones, rutas, versiones ni configuración.
- El informe V2 almacenado, su contrato, su nota y el historial no cambian: el resumen se lee aparte. Sin migraciones.
- No se toca la auditoría privada (`internal-audit-*`, `processor-auditor-*`), ni su persistencia. V1 aplica el mismo
  recorte al servir (ver «V1»). La barrera de [`public-audit-private-barrier.md`](public-audit-private-barrier.md) sigue vigente.

## Fuente

La proyección `internal-audit-public-v1` de la **última ejecución V1 terminada** de `grumphya.com` (dominio no dado de
baja). Nunca se recupera una proyección de una ejecución anterior.

## Contrato

`GET /api/desarrollo-seguro/v1/public-audit-v2/reports/:reportId/private-review`, con `Cache-Control: no-store` y el
límite de frecuencia de las lecturas V2.

```ts
type PrivateReviewPublicV2 = {
  policyVersion: "private-review-public-v2";
  reviewedOn: string; // YYYY-MM-DD (UTC)
  outcome: "sin_incidencias" | "con_aspectos_a_mejorar";
};
```

| Entrada | Respuesta |
|---|---|
| Proyección `complete` de cualquier antigüedad, sin ningún `fail` y con al menos un `pass` | `sin_incidencias` |
| Proyección `complete` de cualquier antigüedad, con algún `fail` | `con_aspectos_a_mejorar` |
| `review`, fechada en el futuro (más de 5 min), sin ningún `pass` ni `fail`, o ausente | 404 |
| El informe pedido no es el último V2 de `grumphya.com` | 404 |
| Error de lectura o proyección mal formada | 503 y aviso en el log del servidor, sin contenido |

No existe un valor «sin resultado»: sin resultado no se publica nada.

**Sin caducidad** (decisión del usuario, 2026-12-26; sustituye al límite previo de 24 h): el resumen se muestra por
antigua que sea la comprobación, siempre con su fecha. Sigue valiendo solo la última ejecución V1.

## Bandera

`DS_PUBLIC_AUDIT_V2_PRIVATE_REVIEW_ENABLED` (`true`/`false`; otro valor detiene el arranque). Ausente equivale a
`false`, también en `compose.production.yaml`. Apagada, o con la lectura V2 apagada, la ruta **no se registra**.

## Web

El portal V2 pide el resumen solo al mostrar un informe de `grumphya.com`. Con 404 o con cualquier fallo no muestra
nada y el informe se abre igual. El bloque va debajo del informe:

- título «Revisión interna de Grumphya»;
- «Fecha de la revisión» (día) y «Resultado» («Sin incidencias en lo revisado» / «Hay aspectos a mejorar»);
- aclaración, literal: «Resultado aportado por la empresa analizada. No constituye una verificación externa ni modifica la nota de este informe.»

Dictamen 53, punto 4 (decidido por el abogado, sustituye a la decisión previa sobre la atribución «aportados y firmados
por Grumphya»): se puede decir «Hay aspectos a mejorar» sin enumerarlos, con ese literal. Un incumplimiento propio,
acreditado por el análisis, se muestra aparte en el informe; este bloque no lo recoge ni lo sustituye.

Los textos están en [`textos-a-comprobar-por-el-abogado.md`](textos-a-comprobar-por-el-abogado.md).

## Criterios de aceptación

1. La respuesta tiene exactamente las tres claves; la web rechaza cualquier otra.
2. Uno o catorce `fail` producen la misma respuesta.
3. Otros dominios e informes que no son el último: 404, y la web ni siquiera pide el resumen de otros dominios.
4. Sin resultado: 404. La antigüedad no lo retira.
5. Con la bandera apagada la ruta no existe.
6. El informe guardado se sirve igual que antes.
7. Pruebas solo con datos sintéticos.

## V1: el mismo recorte (decisión del usuario, 2026-12-26)

Sustituye la presentación de 14 criterios y diagnóstico descrita en
[`public-internal-audit-summary.md`](public-internal-audit-summary.md) y
[`internal-audit-summary-presenter.md`](internal-audit-summary-presenter.md). No depende de la bandera de V2: V1 ya
publicaba este resumen y ahora publica menos.

- La respuesta pública (`reports/:id` y el estado del dominio) **no** lleva `internalAuditSummary`,
  `internalAuditDiagnostic` ni `internalAuditState`.
- Lleva `internalAuditResult`: `PrivateReviewPublicV2 | null`, con la misma reducción (sin caducidad) que V2. Solo el
  **último** informe de `grumphya.com` lo trae; en informes anteriores y en otros dominios es `null`.
- Un análisis en curso o fallido posterior no cambia el resultado publicado: se muestra con su fecha.
- La web V1 pinta el mismo bloque y los mismos textos que V2; con `null` no pinta nada.
- Los informes guardados no se modifican y siguen abriendo. El nombre nuevo del campo permite que una web antigua en
  caché los abra (ignora lo que no conoce y los campos antiguos son opcionales).

