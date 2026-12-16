# Hallazgo legal de cookies de seguimiento antes de elegir (motor V2)

## Qué detecta

Cuando el navegador registra, antes de que el usuario elija nada en el aviso de cookies, una cookie o una clave de almacenamiento de un proveedor de analítica, publicidad, mapas de calor o redes sociales reconocido por el catálogo, el informe muestra un **incumplimiento legal acreditado** por proveedor.

El hallazgo se llama «Incumplimiento legal acreditado: cookies de seguimiento antes de elegir» y cita:

- la evidencia: las cookies o claves del proveedor en cada rama de la auditoría donde aparecieron antes de elegir;
- el precepto: artículo 22.2 de la Ley 34/2002 (LSSI), tipificado como infracción leve en el artículo 38.4.g;
- la multa legal prevista: hasta 30.000 € según el artículo 39 de la LSSI. Es un máximo legal, no una multa impuesta;
- la autoridad competente: la Agencia Española de Protección de Datos, según el artículo 43.1. Puede actuar de oficio o por denuncia; la denuncia no es necesaria.

## Qué no detecta

- Cookies técnicas o exentas, que no tienen reconocimiento de proveedor de seguimiento.
- Proveedores de la semilla sin clasificar. Solo cuentan los proveedores curados.
- Peticiones de red a terceros sin cookie propia antes de elegir. Se publican solo como hecho medido; el desarrollador decidió (2026-12-16) no tratarlas como infracción propia.
- Actividad después de rechazar el consentimiento: aún no se audita; está anotada como idea aplazada en `wanna-bes.md`.

## Cómo se verifica

Un hallazgo solo aparece si la evidencia lo demuestra y el validador lo recalcula desde las mediciones del navegador. Un hallazgo alterado en el informe no se acepta.

## Estado

Implementado en el núcleo y con pruebas, y conectado a la composición del informe V2 del worker. Solo puede aparecer cuando el informe incluye la observación del navegador antes de elegir. Esa observación todavía no está registrada en producción (ver [procesador determinista](public-audit-v2-deterministic-processor.md)), así que hoy ningún informe de producción contiene este hallazgo.
