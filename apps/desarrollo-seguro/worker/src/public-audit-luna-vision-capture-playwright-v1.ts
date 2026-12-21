import type { LunaVisionCapturePortV1 } from "./public-audit-luna-vision-capture-port-v1.js";
import { LUNA_VISION_CAPTURE_VIEWPORT_V1 } from "./public-audit-luna-vision-capture-plan-v1.js";

/**
 * Adaptador de Chromium del puerto de captura de Luna. El viewport de escritorio 1350×940 se fija por emulación CDP y la
 * reducción a 1024 px la hace el navegador con `clip.scale` de `Page.captureScreenshot`; no hay dependencias de imagen
 * y el JPEG que devuelve Chromium no incluye bloque EXIF. Restaura la emulación al terminar.
 */
export const playwrightLunaVisionCapturePort: LunaVisionCapturePortV1 = {
  async waitForDomContentLoaded(page, timeoutMs) {
    await page.waitForLoadState("domcontentloaded", { timeout: timeoutMs });
  },

  async readLoadTiming(page) {
    return page.evaluate(() => {
      const navigation = performance.getEntriesByType("navigation")[0] as PerformanceNavigationTiming | undefined;
      const loadEventEnd = navigation?.loadEventEnd ?? 0;
      return { nowMs: performance.now(), loadEventEndMs: loadEventEnd > 0 ? loadEventEnd : null };
    });
  },

  delay(ms, signal) {
    return new Promise((resolve, reject) => {
      if (signal.aborted) {
        reject(new Error("aborted"));
        return;
      }
      const onAbort = (): void => {
        clearTimeout(timer);
        reject(new Error("aborted"));
      };
      const timer = setTimeout(() => {
        signal.removeEventListener("abort", onAbort);
        resolve();
      }, ms);
      signal.addEventListener("abort", onAbort, { once: true });
    });
  },

  async captureViewportJpeg(page, options) {
    const { width, height } = LUNA_VISION_CAPTURE_VIEWPORT_V1;
    const session = await page.context().newCDPSession(page);
    try {
      await session.send("Emulation.setDeviceMetricsOverride", { width, height, deviceScaleFactor: 1, mobile: false });
      // `clip.scale` escala la salida del navegador a la anchura pedida; el viewport CSS y el DPR no cambian.
      const { data } = await session.send("Page.captureScreenshot", {
        format: "jpeg",
        quality: options.quality,
        captureBeyondViewport: false,
        clip: { x: 0, y: 0, width, height, scale: options.outputWidthPx / width },
      });
      return new Uint8Array(Buffer.from(data, "base64"));
    } finally {
      await session.send("Emulation.clearDeviceMetricsOverride");
      await session.detach();
    }
  },
};
