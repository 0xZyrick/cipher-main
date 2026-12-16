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

initializeVercelAnalytics();
void initializeFirebaseAnalytics();

ReactDOM.createRoot(document.getElementById("root")!).render(
  <React.StrictMode>
    <SessionProvider>
      <App />
    </SessionProvider>
  </React.StrictMode>,
);
