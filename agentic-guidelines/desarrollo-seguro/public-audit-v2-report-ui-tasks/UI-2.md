### UI-2 · Textos jurídicos y vocabulario bajo prueba

- **Objetivo:** blindar la spec §5 antes de rediseñar.
- **Archivos:**
  - nuevo `public-audit-v2/legal-texts/approved-legal-texts.ts`: solo reexporta constantes existentes de core y de `report/`, sin redactar nada; y su `approved-legal-texts.spec.ts`;
  - utilidad de prueba `public-audit-v2/test-support/published-vocabulary.ts` y su spec;
  - pruebas que renderizan la vista del informe con cada fixture V2 (`complete`, `incomplete`, `grave-cap`, `critical-cap`, `unknown-destination`, `browser-state`) y con la variante legal de `public-audit-report-legal-finding.spec.tsx`.
- **La utilidad falla si:**
  - el texto renderizado contiene «ilegal», «vende datos», «sanción impuesta», «susceptible de sanción» o «posible incumplimiento»;
  - aparece «€» fuera de `PUBLIC_AUDIT_LEGAL_CONSEQUENCE_BLOCK_V1`;
  - con consecuencias legales, el bloque común no aparece exactamente una vez.
- **Aceptación:** todas las pruebas pasan sobre el código actual. Si alguna falla, es un hallazgo: informa y no lo corrijas sin preguntar.
