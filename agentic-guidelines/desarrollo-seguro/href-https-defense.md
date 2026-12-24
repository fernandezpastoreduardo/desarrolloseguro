# Defensa de enlaces construidos con datos del informe

Hallazgo S3 de la revisión de seguridad. Estado: implementado en la rama `fix/web-href-defense`.

## Alcance

Aplica a `apps/desarrollo-seguro/web` (incluida la vista pública V2 del informe y el portal de escaneo público). No cubre `/app/` ni la auditoría privada.

## Regla

1. Cualquier `href` cuyo valor proceda de datos del informe o de una respuesta de la API pasa por `httpsUrlOrUndefined` (`src/public-navigation/public-links.ts`).
2. Solo se enlaza una URL absoluta con esquema `https:`. Se rechazan `javascript:`, `data:`, `http:`, cadenas vacías o solo con espacios, relativas, mal formadas y valores ausentes.
3. Si la URL no supera el filtro, se muestra el texto sin enlace. No se muestra un `<a>` sin `href`.
4. Los enlaces externos de la web usan el componente `ExternalLink` (`src/safe-url/safe-external-link.tsx`), que aplica el filtro y añade `target="_blank"` y `rel="noopener noreferrer"`.
5. Los `href` internos construidos con identificadores codificados (`URLSearchParams`, rutas fijas como `?report=`) no son URLs de terceros y quedan fuera de esta regla.

6. Ubicación del helper y chunks. `httpsUrlOrUndefined` vive en `public-links.ts`, módulo que ya importa el shell V2 (vía `public-navigation.tsx`) y por tanto pertenece al paquete de entrada. Los paquetes diferidos (informe y portal) lo importan de ahí. No se crea un módulo `safe-url` aparte que solo usen paquetes diferidos: Rollup lo emitiría como chunk propio (`https-url-*.js`, 141 B) y añadiría una petición a la cadena crítica del informe (`v2-report` móvil bajó de 97 a 96 en el laboratorio y a 94-95 en CI). No se duplica el helper en cada paquete.
7. Política de build (`apps/desarrollo-seguro/web/scripts/check-app-chunks.mjs`, ejecutada por `pnpm build` tras `vite build`): falla si algún `.js` de `dist/assets` pesa menos de 1 KiB y contiene el literal `"https:"`. Su spec (`check-app-chunks.spec.mjs`) va en `pnpm test`.

## Criterios de aceptación

- Pruebas unitarias de `httpsUrlOrUndefined` con `javascript:`, `data:`, `http:`, cadena vacía, solo espacios, ruta relativa, URL mal formada y valores ausentes.
- Pruebas de `ExternalLink`: con `https` renderiza un enlace seguro; con los mismos casos no renderiza ningún `<a>`.
- Las fuentes de la vista V2 (`sources-model`) usan el mismo helper.
- Ningún chunk `https-url-*.js` (ni chunk menor de 1 KiB con el helper) en `dist/assets`; la política de build lo comprueba.
- Ningún `href` externo de `public-scan-portal` ni de `public-audit-v2` se asigna directamente desde datos del informe.
