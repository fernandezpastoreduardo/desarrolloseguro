// Marca, antes del primer pintado, que el navegador puede abrir el menú móvil como diálogo modal.
// Se carga de forma síncrona en <head>: si la clase llegara con navigation.js (diferido), la
// cabecera móvil se pintaría primero desplegada y después se plegaría, desplazando la página (CLS).
// El comportamiento del menú sigue en navigation.js. IIFE para no declarar nombres globales.
(function markMobileNavigationCapability() {
  const supportsModalDialog = typeof HTMLDialogElement !== "undefined"
    && typeof HTMLDialogElement.prototype.showModal === "function";
  if (supportsModalDialog) document.documentElement.classList.add("has-mobile-navigation");
})();
