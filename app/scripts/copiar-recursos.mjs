// Sonidos y procesador de audio: se copian para no guardar archivos binarios repetidos en el repositorio.
import { copyFileSync, mkdirSync } from "node:fs";
const raiz = new URL("../", import.meta.url), publico = new URL("public/", raiz), proto = new URL("../prototipo-audio/public/", raiz);
mkdirSync(new URL("bancos/generaluser/", publico), { recursive: true });
for (const f of ["piano.sf3", "organo.sf3", "pad.sf3", "lead.sf3", "LICENCIA.txt"]) copyFileSync(new URL(`bancos/generaluser/${f}`, proto), new URL(`bancos/generaluser/${f}`, publico));
copyFileSync(new URL("node_modules/spessasynth_lib/dist/spessasynth_processor.min.js", raiz), new URL("spessasynth_processor.min.js", publico));
copyFileSync(new URL("LICENCIA-spessasynth.txt", proto), new URL("LICENCIA-spessasynth.txt", publico));
