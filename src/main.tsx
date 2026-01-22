import React from "react";
import ReactDOM from "react-dom/client";
import App from "./App";
import { TrayWindow } from "./screens/TrayWindow";
import "./index.css";

const isTrayWindow = window.location.pathname === "/tray";

ReactDOM.createRoot(document.getElementById("root") as HTMLElement).render(
  <React.StrictMode>
    {isTrayWindow ? <TrayWindow /> : <App />}
  </React.StrictMode>,
);
