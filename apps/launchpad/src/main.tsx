import React from "react";
import { createRoot } from "react-dom/client";
import { AuthProvider } from "../../web/src/context/AuthContext.jsx";
import App from "./App";
import "./app.css";

const rootElement = document.getElementById("root");

if (!rootElement) {
  throw new Error("Launchpad root element is missing.");
}

createRoot(rootElement).render(
  <React.StrictMode>
    <AuthProvider>
      <App />
    </AuthProvider>
  </React.StrictMode>,
);
