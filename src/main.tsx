import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import App from "./App";
import "./styles/fonts.css";
import "./styles/base.css";
import "./styles/sidebar.css";
import "./styles/overview.css";
import "./styles/pages.css";
import "./styles/compare.css";
import "./styles/method.css";
import "./styles/drawer.css";
import "./styles/map.css";

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <App />
  </StrictMode>
);
