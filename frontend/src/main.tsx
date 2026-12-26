import React from "react";
import ReactDOM from "react-dom/client";
import { App } from "./ui/App.js";
import "./ui/styles.css";
import "./ui/token.css";
import "./ui/new-ui.css";
import "./ui/jiangsu.css";
import "./ui/water.css";
import "./ui/a11y.css";

ReactDOM.createRoot(document.getElementById("root")!).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>
);

