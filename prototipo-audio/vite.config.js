import { defineConfig } from "vite";
import basicSsl from "@vitejs/plugin-basic-ssl";

// "npm run dev" sirve en localhost sin certificado; "npm run dev:red" usa HTTPS
// autofirmado, porque AudioWorklet y el micrófono exigen un contexto seguro.
const headers = {
  "Cross-Origin-Opener-Policy": "same-origin",
  "Cross-Origin-Embedder-Policy": "require-corp",
};
export default defineConfig(({ mode }) => ({
  base: "./",
  plugins: mode === "red" ? [basicSsl()] : [],
  worker: { format: "es" },
  // hibrido.html es la interfaz de la app Android; index.html, el prototipo web.
  build: { rollupOptions: { input: ["index.html", "hibrido.html"] } },
  server: { headers },
  preview: { headers },
}));
