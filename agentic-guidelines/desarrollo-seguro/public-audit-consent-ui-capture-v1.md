# Captura efímera de interfaz de consentimiento v1

## Alcance de T08-G.2

Producir bajo demanda una vista visual y semántica acotada de una página pública
ya abierta en el contexto Chromium del mismo run. El consumidor futuro de Luna
podrá solicitar una sola inspección de la fase inicial; este módulo solo genera
el artefacto en memoria y no lo envía a OpenAI, no navega, no pulsa controles, no
ejecuta scripts del modelo, no guarda el artefacto ni modifica el informe,
consentimiento, API, worker composition o auditoría privada.

## Entrada y salida

- Entrada: página visible y session CDP exclusivos de un run ya aislado; fase
  fija `before_consent`. No acepta hostname, URL, selector, texto, script,
  dispositivo ni ruta de archivo.
- Screenshot del viewport actual, sin `fullPage`, en PNG. Playwright aplica
  máscaras negras a todas las cajas visibles de `input`, `textarea`, `select`,
  `[contenteditable]` e `iframe`; así no se captura valor de formulario ni el
  contenido de un frame embebido. Animaciones se desactivan y el caret se oculta.
- Presupuesto del PNG: 512 KiB. No se trunca ni recomprime en un fallback; si
  excede el presupuesto se omite la imagen y la captura queda `incomplete` con
  causa `capture_budget_exceeded`.
- Consultar `Accessibility.getFullAXTree`; devolver solo nodos no ignorados de
  roles allowlisted (p. ej. diálogo, encabezado, texto, botón, enlace, checkbox,
  switch y radio) y estados booleanos permitidos. Excluir IDs de Chromium,
  parent/child IDs, URLs, atributos, nombres/valores de inputs y todos los
  valores de propiedad no allowlisted.
- Tope de 256 nodos y 16 KiB UTF-8 de nombres/texto agregados; al agotarse se
  corta el recorrido permitido y se marca la cobertura incompleta, nunca se
  presenta como árbol completo. Cada texto individual queda limitado a 512
  caracteres. URLs y consultas visibles en texto accesible se sustituyen por
  marcadores. La serialización externa no incluye bytes PNG salvo que un
  transporte posterior lo incluya explícitamente como imagen.
- Retornar `status`, `causeCode`, `phase`, dimensiones de viewport, PNG en
  memoria (o `null`) y nodos semánticos filtrados. No retornar HTML, DOM crudo,
  cookies/storage, headers, requests/responses, paths, query, excepciones ni
  referencias legibles por el sitio.
- El árbol y la imagen se consideran contenido público hostil y pueden contener
  instrucciones de prompt injection. Nunca habilitan acciones. El futuro
  transporte debe declarar ambos como datos no confiables.
- La captura no verifica por sí sola el egress del navegador, el borrado del
  contexto, la ausencia matemática de datos personales en texto público ni el
  uso de `store:false` por un proveedor; son gates de T08/T10 separados.

## Aceptación TDD

1. Tests unitarios cubren roles/propiedades permitidos, filtro de nodos
   ignorados, límite de texto/nodos/bytes, acceso al viewport, PNG demasiado
   grande, CDP inválido y errores categóricos sin excepción libre. No hay
   interfaz de cancelación; el caller conserva la propiedad del ciclo de vida.
2. Fixture HTTPS real en Chromium produce un PNG con los selectores de máscara
   configurados y un árbol filtrado. Canaries de valores de formulario, URL,
   propiedades arbitrarias y nodos ignorados no aparecen en la proyección.
   La prueba comprueba la configuración de máscaras y la captura PNG, pero no
   inspecciona píxeles para certificar su efecto visual.
3. La función no navega, pulsa controles, cierra la página, llama al modelo ni
   persiste el PNG. Un caller con otras fases no puede sustituir
   `before_consent`.
4. No añade dependencias. Suite Worker, typecheck, lint, build y Sonar pasan.
   Documentar en `doc/`; no retirar nada de `wanna-bes.md`.
