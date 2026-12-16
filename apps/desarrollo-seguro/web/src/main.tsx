import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { DevelopmentSecurityApp } from "./app-root.js";
import { initializeTheme } from "./theme-preference/theme-preference.js";
import { createBrowserThemeEnvironment } from "./theme-preference/use-theme-preference.js";
import "./app-theme.scss";

const ROOT_ELEMENT_ID = "root";
const rootElement = document.getElementById(ROOT_ELEMENT_ID);

if (!rootElement) throw new Error("web_root_element_missing");

// Idempotente con theme.js de la página: aplica el tema antes del primer render (sin parpadeo).
initializeTheme(createBrowserThemeEnvironment());

createRoot(rootElement).render(
  <StrictMode>
    <DevelopmentSecurityApp />
  </StrictMode>,
);
