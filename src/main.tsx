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
import "./styles/clash.css";
import "./styles/v9.css";
import "./styles/fix10.css";
import "./styles/fix11.css";
import "./styles/battle10.css";
import "./styles/duel.css";
import "./styles/mobile-home.css";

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

const renderApp = () => ReactDOM.createRoot(document.getElementById("root")!).render(
  <React.StrictMode>
    <SessionProvider>
      <App />
    </SessionProvider>
  </React.StrictMode>,
);

if ("serviceWorker" in navigator) {
  void navigator.serviceWorker.register("/service-worker.js")
    .then(() => navigator.serviceWorker.ready)
    .catch((error: unknown) => console.error("Image caching could not be enabled", error))
    .finally(renderApp);
} else {
  renderApp();
}
