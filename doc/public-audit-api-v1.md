# Contrato del API público de auditoría v1

El núcleo valida los mensajes del futuro API dedicado en
`public-audit-api-v1.ts`. Las solicitudes exigen autorización expresa y una
URL HTTP(S) sin credenciales ni fragmentos; el controlador deberá validar que
su hostname corresponde al dominio de la ruta. El cliente no puede escoger
perfil u opciones de captura.

Las respuestas de admisión llevan el dominio normalizado, UUID de trabajo y
estado `queued` o `running`. La consulta del trabajo limita su progreso al
contrato versionado existente y exige UUID de informe cuando termina. El
historial es por dominio, acepta hasta doce resultados, requiere fechas UTC
canónicas y orden descendente, y solo contiene resumen de estado y nota
numérica opcional. Los parsers rechazan campos desconocidos para impedir que
datos brutos o secretos se incorporen accidentalmente.

Este incremento define y valida los mensajes de admisión, estado e historial.
La respuesta final usará el contrato compuesto
`PublicAuditPublishedReportV1`, definido por separado para incluir cronología,
fuentes resolubles y evidencias públicas saneadas. Todavía no registra rutas,
admite trabajos, escribe en PostgreSQL ni presenta un informe en el portal. La
integración debe conservar aislado el API legacy y mantener la retención
vigente: máximo doce resultados en historial, purga pública de inactividad a
30 días y purga general a 90 días. La auditoría privada y la certificación
siguen fuera de este perfil.

Prueba del contrato:

```sh
pnpm --filter @desarrolloseguro/core exec vitest run src/public-audit-api-v1.spec.ts
```
