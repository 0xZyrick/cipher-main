import "./polyfill.ts";
import React from "react";
import ReactDOM from "react-dom/client";
import { App } from "./App.tsx";
import { initializeFirebaseAnalytics, initializeVercelAnalytics } from "./analytics/index.ts";
import { SessionProvider } from "./chain/session.tsx";
import "./styles/global.css";
import "./styles/refresh.css";
import "./styles/scene.css";
import "./styles/table.css";
import "./styles/command.css";
import "./styles/final.css";
import "./styles/hub.css";

document.addEventListener("contextmenu", (event) => event.preventDefault(), true);
document.addEventListener("dragstart", (event) => {
  if (event.target instanceof HTMLImageElement) event.preventDefault();
}, true);
document.addEventListener("keydown", (event) => {
  const key = event.key.toLowerCase();
  const devtoolsShortcut =
    event.key === "F12" ||
    (event.ctrlKey && event.shiftKey && ["i", "j", "c"].includes(key)) ||
    (event.metaKey && event.altKey && ["i", "j", "c"].includes(key));
  const pageShortcut = (event.ctrlKey || event.metaKey) && ["s", "u"].includes(key);
  if (devtoolsShortcut || pageShortcut) {
    event.preventDefault();
    event.stopPropagation();
  }
}, true);

initializeVercelAnalytics();
void initializeFirebaseAnalytics();

ReactDOM.createRoot(document.getElementById("root")!).render(
  <React.StrictMode>
    <SessionProvider>
      <App />
    </SessionProvider>
  </React.StrictMode>,
);
