import "./i18n"; 
import React from "react";
import ReactDOM from "react-dom/client";
import { GoogleOAuthProvider } from "@react-oauth/google";
import App from "./App";
import "./index.css";
import { ThemeProvider } from "./context/ThemeContext";

const GOOGLE_CLIENT_ID = import.meta.env.VITE_GOOGLE_CLIENT_ID;

if (!GOOGLE_CLIENT_ID) {
  console.error(
    "[GoogleOAuth] VITE_GOOGLE_CLIENT_ID is missing. " +
    "Add it to frontend/.env and restart `npm run dev`."
  );
}

const rootElement = document.getElementById("root");

if (!rootElement) {
  throw new Error("Root element #root not found in index.html");
}

ReactDOM.createRoot(rootElement).render(
  <React.StrictMode>
  <ThemeProvider>
  <GoogleOAuthProvider clientId={GOOGLE_CLIENT_ID ?? ""}>
    <App />
  </GoogleOAuthProvider>
</ThemeProvider>
  </React.StrictMode>
);