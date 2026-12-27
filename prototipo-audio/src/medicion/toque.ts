import { medirGolpeANota } from "./latencia";

/** Prueba de latencia al tocar. No depende del motor: solo necesita cómo hacer sonar y callar un Do6. */
export interface PruebaToque {
  /** Contexto que graba el micrófono; puede no ser el que produce el sonido. */
  contexto: AudioContext;
  /** Nodo "sonda" conectado al micrófono. */
  nodo: AudioWorkletNode;
  zona: HTMLElement; golpe: HTMLElement; fin: HTMLElement; onda: HTMLCanvasElement;
  tocar(): void;
  soltar(): void;
}
const HZ = 1046.5;
const mediana = (v: number[]) => [...v].sort((a, b) => a - b)[Math.floor(v.length / 2)] ?? NaN;

function dibujarOnda(cv: HTMLCanvasElement, x: Float32Array, sr: number, marcas: { t: number; color: string; texto: string }[]): void {
  const g = cv.getContext("2d")!;
  const { width: W, height: H } = cv;
  g.clearRect(0, 0, W, H);
  g.strokeStyle = "#a8b1be"; g.beginPath();
  const max = x.reduce((a, b) => Math.max(a, Math.abs(b)), 1e-6), paso = x.length / W;
  for (let i = 0; i < W; i++) {
    let p = 0;
    for (let k = Math.floor(i * paso); k < (i + 1) * paso && k < x.length; k++) p = Math.max(p, Math.abs(x[k]!));
    const h = (p / max) * (H / 2 - 16); g.moveTo(i, H / 2 - h); g.lineTo(i, H / 2 + h + 1);
  }
  g.stroke(); g.font = "14px system-ui";
  marcas.forEach(({ t, color, texto }, i) => {
    const px = (t * sr) / paso; g.fillStyle = color; g.fillRect(px, 0, 2, H); g.fillText(texto, px + 5, i ? H - 4 : 13);
  });
}

/** Mide hasta que la persona toca «Terminar» y devuelve el resumen para el informe. */
export async function medirToque(p: PruebaToque): Promise<string> {
  const v: number[] = [], desdeToque: number[] = [], original = p.golpe.textContent;
  let descartes = 0, trabajando = false, terminado = false, toqueCtx = 0;
  let cortar: (() => void) | null = null;
  p.zona.hidden = false;
  p.zona.scrollIntoView({ block: "center" });
  const alTocar = (e: PointerEvent) => {
    e.preventDefault();
    if (trabajando) return;
    toqueCtx = p.contexto.currentTime;
    p.tocar();
    trabajando = true;
    cortar?.();
  };
  p.golpe.addEventListener("pointerdown", alTocar);
  p.fin.onclick = () => { terminado = true; cortar?.(); };
  try {
    while (!terminado) {
      // Se graba en tandas continuas: así el golpe queda registrado antes de que la pantalla avise.
      const { datos, inicio } = await new Promise<{ datos: Float32Array; inicio: number }>((ok) => {
        const previo = p.nodo.port.onmessage;
        p.nodo.port.onmessage = (e) => { if (e.data.tipo === "captura") { p.nodo.port.onmessage = previo; ok(e.data); } };
        p.nodo.port.postMessage("capturar");
        cortar = () => setTimeout(() => p.nodo.port.postMessage("fin"), 1000);
      });
      p.soltar();
      if (terminado) break;
      const sr = p.contexto.sampleRate, desde = Math.max(0, Math.round((toqueCtx - inicio - 0.5) * sr));
      const x = datos.subarray(desde), toqueS = toqueCtx - inicio - desde / sr;
      const r = medirGolpeANota(x, sr, HZ, toqueS);
      if (r) { v.push(r.ms); desdeToque.push((r.notaS - toqueS) * 1000); p.golpe.textContent = `${r.ms.toFixed(0)} ms (${v.length} lecturas)`; }
      else { descartes++; p.golpe.textContent = "No se distinguió; golpeá más fuerte"; }
      dibujarOnda(p.onda, x, sr, r ? [{ t: r.golpeS, color: "#f2b84b", texto: "golpe" }, { t: r.notaS, color: "#7fd6a0", texto: "nota" }] : []);
      await new Promise((r) => setTimeout(r, 150));
      trabajando = false;
    }
  } finally {
    p.golpe.removeEventListener("pointerdown", alTocar);
    p.zona.hidden = true;
    p.golpe.textContent = original;
  }
  if (!v.length) return `sin lecturas válidas (${descartes} descartadas)`;
  return `contacto → sonido (órgano): mediana ${mediana(v).toFixed(0)} ms · mín ${Math.min(...v).toFixed(0)} · máx ${Math.max(...v).toFixed(0)} · n=${v.length} · descartadas ${descartes}` +
    ` · lecturas ${v.map((x) => x.toFixed(0)).join(", ")} · aviso de toque → nota en el micrófono: mediana ${mediana(desdeToque).toFixed(0)} ms`;
}
