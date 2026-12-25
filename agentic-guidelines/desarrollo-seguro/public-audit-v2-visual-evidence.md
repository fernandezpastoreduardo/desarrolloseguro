# Evidencia visual de la primera capa (VISUAL)

Estado: implementado (nodo/VISUAL). Criterio jurídico: dictámenes 43, 44 §3 y 45, según el resumen de la sesión central (la copia literal llega con el lote 11). Prevalece sobre `public-audit-v2-single-score.md` §5 (norma 32: decidido por el abogado, sustituye a la decisión previa de topar 39 solo con la etapa de consentimiento).

Ponderación del interés legítimo: `public-audit-v2-visual-evidence-interest-assessment.md`.

## 1. Regla del tope 39

El tope `no_notice_non_exempt_cookies` (39) exige **ausencia acreditada en cada una de las dos cargas limpias**: sin aviso visible, sin controles de consentimiento y sin capas equivalentes, con evidencia visual y técnica conservada de cada carga. Se calcula con las entradas explícitas de `public-audit-v2-single-score.md` §5.1. Condiciones, todas:

1. L1 acreditado (tecnologías no exentas antes de elegir) y aviso visible al entrar `no` en las dos cargas concordantes.
2. `noticeVisualEvidencePerLoad`: la etapa de consentimiento no ha localizado controles (`consent_control_located`) y, por cada carga, no hay capa equivalente y están las dos imágenes recortadas, cifradas y listas para guardarse.

Si falta cualquiera: **ningún tope**. El hallazgo L1/L3 y sus restas no cambian. La evidencia es una entrada explícita del cálculo (`visualAbsenceEvidence`), no un efecto lateral.

## 2. Captura (ejecutor del navegador)

Solo en las cargas de la etapa de consentimiento, y solo si el worker la pide (`visualEvidence: true` en la entrada de la ejecución; el worker la pide únicamente con clave de cifrado disponible). En una carga se captura solo si la sonda leyó la página, **no vio aviso**, no marcó un elemento superpuesto sin clasificar (`unclassifiedOverlay`: elemento fijo o pegajoso, grande, fuera de cabecera, navegación y pie, con texto de cookies o privacidad y un control; podría ser un aviso no reconocido, y entonces no se afirma «sin aviso» ni se aplica el tope 39) y hay **al menos una cookie no exenta** reconocida por el catálogo (misma clasificación que la etapa).

- Recorte, nunca la página entera: `bottom` (franja inferior: todo el ancho, 30 % inferior de la ventana) y `center` (zona central: 20 %–80 % del ancho, 20 %–70 % del alto). Ventana de la carga: 1350×940.
- Los campos de formulario (`input`, `textarea`, `select`, `[contenteditable]`), también dentro de marcos y shadow DOM abierto, se tapan antes de capturar.
- JPEG; máximo 100 000 bytes por recorte (se reintenta con menor calidad). Si no cabe, no hay evidencia de esa carga.
- **Capa equivalente**: elemento visible fijo, pegajoso, `dialog`, `role=dialog|alertdialog` o `aria-modal` (también en shadow DOM abierto) que corta alguna de las dos zonas y es modal, ocupa al menos la mitad del ancho (con 40 px de alto) o el 10 % de la ventana.
- URL guardada: origen y ruta, sin consulta, fragmento ni credenciales.
- La captura no interactúa con la página. Un fallo de captura no falla la observación: esa carga queda sin evidencia.
- La imagen nunca va a registros, diagnósticos ni errores.

## 3. Cifrado y clave

- AES-256-GCM (`node:crypto`), IV aleatorio de 12 bytes por imagen, etiqueta de 16 bytes. Datos autenticados: referencia, run, número de carga, zona y SHA-256.
- Clave: fichero secreto `development_security_evidence_capture_key`, montado solo en el worker (`DS_EVIDENCE_CAPTURE_KEY_FILE`): 32 bytes en base64 estándar, una línea. Nunca en la base, en registros ni en el repositorio.
- Fichero ausente, vacío o con contenido inválido: función apagada (no se pide captura, no se guarda imagen, no hay tope 39) y el análisis sigue. Con contenido inválido el worker escribe el evento cerrado `public_audit_visual_evidence_key_invalid`.
- No hay rotación; si la clave se pierde, las imágenes guardadas quedan ilegibles y el informe conserva su hash.

## 4. Persistencia

Migración aditiva `105_public_audit_visual_evidence`:

- `ds_public_audit_visual_evidence`: `evidence_ref`, `run_id`, `report_id`, número de carga, zona, URL, fecha, SHA-256 de la imagen en claro, IV, etiqueta y texto cifrado. Sin clave foránea al informe: la retención de la imagen es propia (90 días) y no bloquea la purga de informes.
- `ds_public_audit_visual_evidence_access`: registro inmutable de cada acceso (referencia, persona, motivo, resultado, fecha).
- Los roles no leen ni escriben las tablas: solo funciones `SECURITY DEFINER`.
- Se guardan en la **misma transacción** que publica el informe, y solo cuando el tope 39 se aplica.
- Las copias de seguridad excluyen los datos de `public.ds_public_audit_visual_evidence` (`pg_dump --exclude-table-data`), no el registro de accesos. Sin claves ajenas hacia ni desde esa tabla: la base restaurada es consistente, el informe se abre igual y `read` responde `public_audit_visual_evidence_not_found`.
- El informe publicado lleva solo `visualEvidence.images[]` = `{ load, region, sha256 }`. La imagen no se publica ni la sirve ninguna API.

## 5. Acceso interno

Solo por la herramienta `public-audit-visual-evidence-access` del worker (sin ruta HTTP), siempre con `--actor <quién> --reason <por qué>`: `list --report <id>` (metadatos), `read --ref <uuid>` (JPEG descifrado por la salida estándar, nunca a un terminal) y `delete --ref <uuid>` (oposición; una conservación activa lo impide). Cada acceso queda registrado en una tabla inmutable, también si la referencia no existe, antes de entregar nada. El registro anota además el rol de base de datos; `actor` y `reason` son declarados por quien ejecuta.

## 6. Borrado y retención legal

La purga diaria existente (`retention-scheduler`) ejecuta `ds_purge_public_audit_visual_evidence` con corte de 90 días desde la captura. Una imagen con conservación activa (`ds_place_public_audit_evidence_hold_v1(run_id, evidence_ref)`, el mecanismo existente) no se borra hasta levantarla. El registro de accesos no contiene imagen y no se purga con ella.

## 7. Criterios de aceptación

1. Con etapa de ausencia y sin evidencia completa de las dos cargas, no hay ningún tope; con ella, 39.
2. No se captura con aviso visible, sin cookies no exentas, ni sin petición del worker.
3. Los campos de formulario aparecen tapados en el recorte.
4. Sin clave: informe publicado, sin filas de evidencia, sin tope.
5. La base no contiene la imagen ni la clave en claro; un cambio en los datos autenticados hace fallar el descifrado.
6. Cada lectura deja registro; el registro no admite `UPDATE` ni `DELETE`.
7. La purga borra a los 90 días y respeta una conservación activa.
8. El despliegue aborta al principio si el fichero del secreto no existe o sus permisos no son correctos (vacío vale).
