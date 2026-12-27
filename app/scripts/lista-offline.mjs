// Escribe en sw.js la lista de archivos de esta versión y una clave que cambia con su contenido.
import { createHash } from "node:crypto";
import { readFileSync, readdirSync, writeFileSync } from "node:fs";
const dist = new URL("../dist/", import.meta.url);
const archivos = readdirSync(dist, { recursive: true, withFileTypes: true }).filter((f) => f.isFile())
  .map((f) => `${f.parentPath}/${f.name}`.replaceAll("\\", "/").split("/dist/").at(-1).replace(/^\/+/, "")).filter((f) => f !== "sw.js").sort();
const h = createHash("sha256");
for (const f of archivos) h.update(f).update(readFileSync(new URL(f, dist)));
const sw = new URL("sw.js", dist);
writeFileSync(sw, readFileSync(sw, "utf8").replace("__VERSION__", h.digest("hex").slice(0, 12)).replace("[/* ARCHIVOS */]", JSON.stringify(["./", ...archivos])));
