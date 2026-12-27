import "@fontsource-variable/instrument-sans";
import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { App } from "./App.tsx";
import { Interprete } from "./audio/Interprete.ts";
import { MotorNativo, hayMotorNativo } from "./audio/MotorNativo.ts";
import "./estilos.css";

// SpessaSynth se carga solo en el navegador; la app Android no lo necesita.
const motor = hayMotorNativo ? new MotorNativo() : new (await import("./audio/MotorWeb.ts")).MotorWeb();
const interprete = new Interprete(motor);
createRoot(document.getElementById("raiz")!).render(<StrictMode><App motor={motor} interprete={interprete} /></StrictMode>);
document.addEventListener("contextmenu", (e) => { if ((e.target as Element).closest(".poligono")) e.preventDefault(); });
// Dentro de la app Android los archivos ya son locales.
if (import.meta.env.PROD && !hayMotorNativo && "serviceWorker" in navigator) void navigator.serviceWorker.register("sw.js").catch(() => {});
