import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import App from "./App";
import { Stats } from "./components/Stats";
import "./styles.css";

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    {location.pathname.startsWith("/stats") ? <Stats /> : <App />}
  </StrictMode>,
);

if ("serviceWorker" in navigator && import.meta.env.PROD) {
  window.addEventListener("load", () => navigator.serviceWorker.register("/sw.js").catch(() => {}));
}
