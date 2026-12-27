// El procesador AudioWorklet debe servirse como archivo aparte y coincidir con la versión instalada.
import { copyFileSync } from "node:fs";
const raiz = new URL("../", import.meta.url);
copyFileSync(new URL("node_modules/spessasynth_lib/dist/spessasynth_processor.min.js", raiz), new URL("public/spessasynth_processor.min.js", raiz));
