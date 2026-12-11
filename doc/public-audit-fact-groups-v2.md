# Grupos causales de auditoría pública v2

`parsePublicAuditFactGroupsV2` comprueba la estructura y las referencias de los
`PublicAuditFactGroupV2`: referencias únicas, findings existentes, evidencia
del informe y escala opcional con organizaciones atribuidas mediante evidencia.
Rechaza reglas fuera del catálogo activo que el constructor le proporciona.

Este parser no prueba que una regla causal relacione correctamente sus findings
ni autentica las atribuciones empresariales. El constructor C3 debe ejecutar el
validador de dominio registrado sobre el grupo, sus hallazgos y evidencia antes
de acreditar penalizaciones o calcular una nota. Una regla permitida por el
catálogo no constituye por sí misma prueba causal.

El parser exige que cada finding acreditado pertenezca a un grupo y permite que
findings candidatos queden sin agrupar. Los datos de escala deben presentarse
como pareja: `tracking_or_data_distribution` y una o más organizaciones, cada
una con referencias de evidencia existentes también en el grupo. La
comprobación de estructura nunca debe inferir la identidad de una organización
a partir de hostname o IP.
