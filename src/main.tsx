import "./polyfill.ts";
import React from "react";
import ReactDOM from "react-dom/client";
import { App } from "./App.tsx";
import { SessionProvider } from "./chain/session.tsx";
import "./styles/global.css";
import "./styles/refresh.css";

ReactDOM.createRoot(document.getElementById("root")!).render(
  <React.StrictMode>
    <SessionProvider>
      <App />
    </SessionProvider>
  </React.StrictMode>,
);
