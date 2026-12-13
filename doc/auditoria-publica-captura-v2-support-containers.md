# Containers de soporte del LAB V2

El módulo `lab-executor-v2-support-container-plan.mjs` prepara argumentos
deterministas para crear la fixture HTTPS y el proxy local de V2. Consume el
plan de redes y sus direcciones estáticas ya validadas, el ID inmutable de la
imagen curada, la ruta de certificados y la identidad no root de fixture.

Fixture y proxy comparten el ID de imagen. El planner fija nombres y labels del
run, identidad, límites de memoria/CPU/PIDs, filesystem read-only, capacidades
vacías, logging desactivado, `/tmp` efímero y los dos entrypoints de Node
allowlisted. La fixture recibe solo el certificado hoja y la clave montados en
read-only y la IP asignada a su red interna. El proxy recibe la IP de fixture
para su red primaria y `DS_LAB_PROXY_HOST` con la IP de browser que el proceso
usará para escuchar.

El planner devuelve únicamente argv; no invoca Docker, no arranca servicios ni
conecta redes. El runner posterior debe adjuntar la red browser y alias al
proxy mediante el planner de red existente antes de iniciarlo, comprobar la
readiness y pasar las inspecciones contractuales. Estos argumentos no habilitan
el executor ni representan una captura LAB completa.

Validación local de este módulo: contrato dedicado de creación, validación de
entradas y opciones prohibidas. La suite LAB global y el lifecycle Docker se
validan en sus respectivos gates de integración.
