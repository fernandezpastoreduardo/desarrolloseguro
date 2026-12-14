# Lote P4: políticas del contrato de respuesta pública

## Objetivo

Separar de `web/src/public-scan-portal/public-scan-contract.ts` el modelo del
contrato HTTP público y la validación de reportes. La fachada conserva las rutas
de importación actuales y `readPublicJson`; no se modifica ninguna decisión de
aceptación de respuestas, estado, puntuación, legalidad ni presentación.

## Alcance e invariantes

1. `public-scan-wire-model-policy.ts` contiene las constantes, tipos, helpers
   primitivos de hostname/UUID/ruta/strings/valores y `isAnalysisRequest`. No
   importa la política del informe. Mantiene query en rutas válidas, rechaza
   fragmentos, `//`, barras inversas y caracteres de control; mantiene los
   límites y estados actuales de admission.
2. `public-scan-report-policy.ts` contiene `isPublicReport`, `isDomainStatus`,
   `isPublicReportHistory` y las validaciones anidadas relacionadas. Depende del
   módulo wire y de los parsers publicados por Core; no duplica ni modifica
   parsers legales.
3. `public-scan-contract.ts` se conserva como fachada de reexport para que la UI,
   API, tipos y pruebas mantengan imports y límites idénticos. `readPublicJson`
   sigue aplicando los mismos media types y errores HTTP.
4. Se preserva el orden de validación porque el API traduce el primer `false` a
   un código público común. Se conservan `null` frente a `undefined`, límites,
   orden de arrays, campos opcionales, hostname, perfil, scanner, scope y gates.
5. Se mantienen los gates legales actuales: hallazgo acreditado exige evaluación
   global en cero; privacy ausente queda `not_available`; una cobertura
   incompleta queda en revisión; el promedio global solo aparece con ambas
   coberturas completas. Los controles de auditoría interna, processor disclosure,
   hostname resolution y versiones de scanner mantienen sus allowlists vigentes.
6. La separación no generaliza allowlists de Grumphya/desarrolloseguro ni cambia
   qué ámbitos (`domain-v5` y perfiles anteriores), checks únicos, verdict o
   combinaciones se aceptan. Los validadores que ya delegan en Core siguen
   delegando en Core.

## Criterios de aceptación

- Pruebas independientes para modelo wire y política de reportes, que cubran
  entradas válidas, límites y mutaciones inválidas de cada grupo de invariantes.
- Las pruebas existentes de la fachada y del cliente API siguen verificando el
  contrato integrado, la URL/query y la conversión segura de respuestas inválidas.
- Ejecutar pruebas de ambos módulos independientemente y luego suites Web/API;
  el recorrido E2E completo del lote se ejecuta una sola vez tras agrupar los
  refactors compatibles.
- Comparar las aceptaciones/rechazos del código anterior con el nuevo usando las
  fixtures de comportamiento, sin tests que inspeccionen texto fuente ni cambios
  oportunistas de semántica.
- Sin dependencias, cambios de informes, despliegue o alteración de servicios.
