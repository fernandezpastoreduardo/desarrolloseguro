# API público de auditoría v1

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

El controller HTTP y sus adaptadores PostgreSQL dedicados ya están compuestos
en `DevelopmentSecurityApiModule`, pero permanecen desactivados de forma
predeterminada. Para inspeccionar el cableado en un entorno de desarrollo se
puede arrancar el API con `DS_PUBLIC_AUDIT_V1_ENABLED=true`; solo entonces se
monta `/api/desarrollo-seguro/v1/public-audit`. El flag ausente o `false` deja
esas rutas fuera del módulo. Otro valor detiene el arranque con un error de
configuración estable.

La admisión usa la función `ds_enqueue_public_audit` y las lecturas usan los
stores dedicados de jobs e informes mediante el rol API existente. El estado
proyecta solo campos públicos allowlisted; el historial queda limitado a doce
resultados por hostname. Este cableado no registra ni inicia todavía el worker
público. Mantén el flag desactivado hasta que la composición Worker y el
recorrido completo hasta informe e interfaz pasen sus gates. Los informes
históricos, el scheduler, certificación y sello, la API legacy y la auditoría
privada conservan sus rutas y comportamiento.

La solicitud solo acepta la raíz HTTPS del hostname solicitado
(`https://<hostname>/`); rechaza paths, query y fragmento para que la API no
amplíe el objetivo de captura.

Los informes nuevos usan la retención pública vigente: purga por inactividad a
30 días y purga general a 90 días. El tráfico bruto no se guarda.

Prueba del contrato:

```sh
pnpm --filter @desarrolloseguro/core exec vitest run src/public-audit-api-v1.spec.ts
```
