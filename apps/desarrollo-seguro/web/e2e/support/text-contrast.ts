import type { Locator } from "@playwright/test";

/** Contraste de cada texto del mensaje sobre su fondo real; el canvas compone capas y resuelve cualquier formato de color. */
export function textContrasts(message: Locator): Promise<{ text: string; ratio: number }[]> {
  return message.evaluate((root) => {
    const canvas = document.createElement("canvas");
    canvas.width = canvas.height = 1;
    const context = canvas.getContext("2d", { willReadFrequently: true })!;
    const paint = (color: string): void => {
      context.fillStyle = color;
      context.fillRect(0, 0, 1, 1);
    };
    const luminance = (): number => {
      const [r, g, b] = [...context.getImageData(0, 0, 1, 1).data.slice(0, 3)].map((channel) => {
        const c = channel / 255;
        return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
      });
      return 0.2126 * r! + 0.7152 * g! + 0.0722 * b!;
    };
    return [root, ...root.querySelectorAll("*")]
      .filter((element) => [...element.childNodes].some((node) => node.nodeType === Node.TEXT_NODE && node.textContent!.trim() !== ""))
      .map((element) => {
        const chain: Element[] = [];
        for (let node: Element | null = element; node !== null; node = node.parentElement) chain.unshift(node);
        paint("#ffffff");
        for (const node of chain) paint(getComputedStyle(node).backgroundColor);
        const background = luminance();
        paint(getComputedStyle(element).color);
        const [light, dark] = [luminance(), background].sort((a, b) => b - a);
        return { text: element.textContent!.trim().slice(0, 60), ratio: Math.round(((light! + 0.05) / (dark! + 0.05)) * 100) / 100 };
      });
  });
}

/** Contraste del borde del elemento con lo que tiene a cada lado: la página por fuera y su propio relleno por dentro. */
export function borderContrasts(box: Locator): Promise<{ width: number; outside: number; inside: number }> {
  return box.evaluate((element) => {
    const canvas = document.createElement("canvas");
    canvas.width = canvas.height = 1;
    const context = canvas.getContext("2d", { willReadFrequently: true })!;
    const paint = (color: string): void => {
      context.fillStyle = color;
      context.fillRect(0, 0, 1, 1);
    };
    const luminance = (): number => {
      const [r, g, b] = [...context.getImageData(0, 0, 1, 1).data.slice(0, 3)].map((channel) => {
        const c = channel / 255;
        return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
      });
      return 0.2126 * r! + 0.7152 * g! + 0.0722 * b!;
    };
    const ratio = (first: number, second: number): number =>
      Math.round(((Math.max(first, second) + 0.05) / (Math.min(first, second) + 0.05)) * 100) / 100;
    const ancestors: Element[] = [];
    for (let node = element.parentElement; node !== null; node = node.parentElement) ancestors.unshift(node);
    paint("#ffffff");
    for (const node of ancestors) paint(getComputedStyle(node).backgroundColor);
    const outside = luminance();
    const style = getComputedStyle(element);
    paint(style.backgroundColor);
    const inside = luminance();
    paint(style.borderTopColor);
    const border = luminance();
    const width = style.borderTopStyle === "none" ? 0 : parseFloat(style.borderTopWidth);
    return { width, outside: ratio(border, outside), inside: ratio(border, inside) };
  });
}
