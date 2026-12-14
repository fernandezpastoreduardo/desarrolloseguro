import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { DevelopmentSecurityApp } from "./app-root.js";

const ROOT_ELEMENT_ID = "root";
const rootElement = document.getElementById(ROOT_ELEMENT_ID);

if (!rootElement) throw new Error("web_root_element_missing");

createRoot(rootElement).render(
  <StrictMode>
    <DevelopmentSecurityApp />
  </StrictMode>,
);
