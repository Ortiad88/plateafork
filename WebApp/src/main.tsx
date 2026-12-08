import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import "@fontsource-variable/geist";
import "@fontsource-variable/geist-mono";
import "./styles/tokens.css";
import "./styles/bundle.css";
import "./styles/app.css";
import "./styles/cinema.css";
import "./styles/glass-livetv.css";
import "./styles/glass-playlists.css";
import "./styles/glass-account.css";
import "./styles/glass-admin.css";
import "./styles/streaming.css";
import { applyTheme } from "./lib/theme";
import { initPwa } from "./lib/pwa";
import App from "./App";

applyTheme();
initPwa();
createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
