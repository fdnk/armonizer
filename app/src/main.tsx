import "@fontsource-variable/gabarito";
import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { App } from "./App.tsx";
import { hayMotorNativo } from "./audio/MotorNativo.ts";
import "./estilos.css";

createRoot(document.getElementById("raiz")!).render(<StrictMode><App /></StrictMode>);
document.addEventListener("contextmenu", (e) => { if ((e.target as Element).closest(".poligono")) e.preventDefault(); });
// Dentro de la app Android los archivos ya son locales.
if (import.meta.env.PROD && !hayMotorNativo && "serviceWorker" in navigator) void navigator.serviceWorker.register("sw.js").catch(() => {});
