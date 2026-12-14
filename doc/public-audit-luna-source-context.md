# Contexto documental para Luna

El worker puede combinar una proyección pública saneada con un único extracto
HTML obtenido previamente por el lector de fuentes registradas. El extracto se
acepta solo si su referencia, versión e identidad editorial coinciden con la
fuente catalogada y vinculada al mismo análisis. Los fallos de recuperación no
añaden texto al contexto.

El texto se conserva como `untrustedText` y se serializa como un valor JSON
separado; nunca se mezcla en instrucciones de sistema. Puede contener texto
adversarial y el ensamblador no intenta reconocerlo o borrarlo mediante
patrones. En este incremento no se envía al proveedor, persiste ni aparece en
logs o informes.

El hash identifica el HTML recibido, no certifica que sea auténtico, completo,
vigente o aplicable. Un extracto y su ficha de catálogo por sí solos tampoco
acreditan un incumplimiento legal. La atribución jurídica requiere evidencia
directa y fuentes aplicables verificadas.
