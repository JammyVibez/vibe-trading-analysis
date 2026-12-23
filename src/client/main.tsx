import React from "react";
import ReactDOM from "react-dom/client";
import { registerSW } from "virtual:pwa-register";
import { App } from "./App";
import "../index.css";

// Register service worker so app shell loads from cache even on weak/flaky mobile networks
if (typeof window !== "undefined") {
  try {
    registerSW({
      immediate: true,
      onRegisterError() {
        // Non-fatal: app still works without SW
      },
    });
  } catch {
    // Ignore environments where SW registration is restricted
  }
}

ReactDOM.createRoot(document.getElementById("root")!).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>
);
