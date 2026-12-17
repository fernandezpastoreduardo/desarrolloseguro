import type { HedgehogWalkState } from "./hedgehog-walker.js";

// Escribe la pose directamente en el elemento del erizo. Se llama en cada fotograma sin pasar por React:
// re-renderizar el componente 60 veces por segundo competía con la página principal.
export function applyHedgehogPose(element: HTMLElement, state: HedgehogWalkState): void {
  element.style.transform = `translateX(${state.x.toFixed(1)}px)`;
  element.classList.toggle("is-left", state.direction < 0);
  element.classList.toggle("is-walking", state.walking);
}
