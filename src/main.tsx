import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import "./styles/theme.css";
import { applyAppearanceSettings, loadSettings } from "./utils/settings";
import { initThemeBeforePaint } from "./utils/theme";
import App from "./App";

const initialTheme = initThemeBeforePaint();
applyAppearanceSettings(loadSettings(), initialTheme.resolved);

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <App />
  </StrictMode>
);
