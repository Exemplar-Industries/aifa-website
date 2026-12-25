import { createRoot, hydrateRoot } from "react-dom/client";
import App from "./App";
import { preloadRoute } from "./routes";
import "./index.css";

const rootEl = document.getElementById("root");
if (!rootEl) {
  throw new Error("Missing root element");
}

void preloadRoute(window.location.pathname)
  .catch(() => undefined)
  .then(() => {
    if (rootEl.childNodes.length > 0) {
      hydrateRoot(rootEl, <App />);
    } else {
      createRoot(rootEl).render(<App />);
    }
  });
