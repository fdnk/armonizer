import type { AudioEngine, Backend, Banco, ConfigAudio, Formato, Instrumento } from "./audio/AudioEngine";
import { SpessaEngine } from "./audio/SpessaEngine";
import { inicioDeTono, medirGolpeANota } from "./medicion/latencia";
import type { PedidoCpu, ResultadoCpu } from "./medicion/cpu.worker";

const $ = <T extends HTMLElement>(id: string): T => document.getElementById(id) as T;
const espera = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));
const f = (n: number | undefined | null, d = 1) => (n === undefined || n === null || !Number.isFinite(n) ? "s/d" : n.toFixed(d));
const mediana = (v: number[]) => [...v].sort((a, b) => a - b)[Math.floor(v.length / 2)];
const INSTRUMENTOS: [Instrumento, string][] = [["piano", "Piano"], ["organo", "Órgano"], ["pad", "Pad"], ["lead", "Lead"]];
const NOTA_PRUEBA = 84; // Do6: aguda, se distingue bien del golpe del dedo
const HZ_PRUEBA = 1046.5;

// ---------- Informe ----------
const lineas: string[] = [];
const inicioPagina = performance.now();
function registrar(texto: string): void {
  lineas.push(`[${((performance.now() - inicioPagina) / 1000).toFixed(1)} s] ${texto}`);
  $("registro").textContent = lineas.join("\n");
}

// ---------- Estado ----------
let motor: AudioEngine | null = null;
let sonda: AudioWorkletNode | null = null;
let instrumento: Instrumento = "piano";
let ocupado = false;
interface Conteo { cortes: number; ceros: number; bloques: number; pico: number }
let conteo: Conteo = { cortes: 0, ceros: 0, bloques: 0, pico: 0 };

function mostrarEstado(estado: string, texto: string): void {
  $("estado").dataset.estado = estado;
  $("estado").textContent = texto;
}

function leerConfig(): ConfigAudio {
  const v = (id: string) => $<HTMLSelectElement>(id).value;
  const h = v("hint");
  return {
    backend: v("backend") as Backend, banco: v("banco") as Banco, formato: v("formato") as Formato,
    latencyHint: Number(h) ? Number(h) : (h as AudioContextLatencyCategory),
    sampleRate: v("sr") ? Number(v("sr")) : null, colaWorker: Number(v("cola")), efectos: v("efectos") === "si",
    salida: v("salida") as ConfigAudio["salida"],
  };
}

async function iniciar(cfg: ConfigAudio = leerConfig()): Promise<void> {
  const boton = $<HTMLButtonElement>("iniciar");
  boton.disabled = true;
  const anterior = motor;
  motor = null; sonda = null;
  // El contexto nuevo se crea antes de cualquier espera, todavía dentro del gesto.
  const nuevo = new SpessaEngine(cfg);
  mostrarEstado("cargando", "Cargando instrumentos…");
  try {
    if (anterior) await anterior.cerrar();
    const t0 = performance.now();
    await nuevo.iniciar(instrumento);
    const listoMs = performance.now() - t0;
    await nuevo.contexto.audioWorklet.addModule(new URL("sonda.js", document.baseURI));
    sonda = new AudioWorkletNode(nuevo.contexto, "sonda", { numberOfInputs: 1, numberOfOutputs: 1 });
    nuevo.salida.connect(sonda);
    sonda.connect(nuevo.contexto.destination); // su salida es silencio; conectarla la mantiene activa
    sonda.port.onmessage = ({ data }) => {
      if (data.tipo !== "stats") return;
      conteo.cortes += data.cortes; conteo.ceros += data.ceros; conteo.bloques += data.bloques;
      conteo.pico = Math.max(conteo.pico, data.pico);
    };
    nuevo.volumen(Number($<HTMLInputElement>("volumen").value));
    nuevo.contexto.onstatechange = () => {
      if (motor === nuevo) registrar(`AudioContext pasó a "${nuevo.contexto.state}"`);
    };
    motor = nuevo;
    mostrarEstado("listo", "Audio listo");
    boton.textContent = "Reiniciar con esta configuración";
    const c = nuevo.contexto;
    registrar(`INICIO ${cfg.backend} · ${cfg.banco} ${cfg.banco === "musescore" ? "sf3" : cfg.formato} · buffer ${cfg.latencyHint}` +
      `${cfg.backend === "worker" ? ` · cola ${cfg.colaWorker}` : ""} · efectos ${cfg.efectos ? "sí" : "no"} · salida ${cfg.salida} · ${c.sampleRate} Hz · listo en ${f(listoMs, 0)} ms` +
      ` · baseLatency ${f(c.baseLatency * 1000)} ms · outputLatency ${f(c.outputLatency * 1000)} ms (estimaciones del navegador)`);
    // El resto se carga después, para no demorar la primera nota.
    for (const [i] of INSTRUMENTOS) await nuevo.cargarInstrumento(i);
  } catch (e) {
    mostrarEstado("error", "Error de audio");
    registrar(`ERROR al iniciar: ${e instanceof Error ? e.message : String(e)}`);
    if (motor !== nuevo) await nuevo.cerrar().catch(() => {});
  } finally {
    boton.disabled = false;
  }
}

// ---------- Interfaz de toque ----------
const activos = new Map<number, number>(); // puntero → nota
function armarTeclas(): void {
  const nombres = ["Do", "Do#", "Re", "Re#", "Mi", "Fa", "Fa#", "Sol", "Sol#", "La", "La#", "Si"];
  nombres.forEach((nombre, i) => {
    const b = document.createElement("button");
    b.textContent = nombre;
    if (nombre.includes("#")) b.className = "negra";
    const midi = 60 + i;
    b.addEventListener("pointerdown", (e) => {
      if (!motor) return;
      e.preventDefault();
      motor.notaOn("melodia", midi);
      b.setPointerCapture(e.pointerId);
      activos.set(e.pointerId, midi);
      b.classList.add("activa");
    });
    const soltar = (e: PointerEvent) => {
      if (!activos.delete(e.pointerId)) return;
      if (![...activos.values()].includes(midi)) { motor?.notaOff("melodia", midi); b.classList.remove("activa"); }
    };
    b.addEventListener("pointerup", soltar);
    b.addEventListener("pointercancel", soltar);
    b.addEventListener("lostpointercapture", soltar);
    b.addEventListener("contextmenu", (e) => e.preventDefault());
    $("teclas").append(b);
  });
  const acordes: [string, number[]][] = [["Do", [48, 52, 55]], ["Fa", [53, 57, 60]], ["Sol", [55, 59, 62]], ["La m", [57, 60, 64]], ["Sol 7", [55, 59, 62, 65]]];
  for (const [nombre, notas] of acordes) {
    const b = document.createElement("button");
    b.textContent = nombre;
    b.setAttribute("aria-pressed", "false");
    b.addEventListener("pointerdown", () => {
      if (!motor) return;
      const sonaba = b.getAttribute("aria-pressed") === "true";
      soltarAcordes();
      if (!sonaba) { notas.forEach((n) => motor?.notaOn("armonia", n, 80)); acordeActual = notas; b.setAttribute("aria-pressed", "true"); }
    });
    $("acordes").append(b);
  }
  for (const [id, nombre] of INSTRUMENTOS) {
    const b = document.createElement("button");
    b.textContent = nombre;
    b.setAttribute("aria-pressed", String(id === instrumento));
    b.addEventListener("click", async () => {
      instrumento = id;
      for (const o of $("instrumentos").children) o.setAttribute("aria-pressed", String(o === b));
      try { await motor?.elegirInstrumento(id); } catch (e) { registrar(`ERROR al cambiar a ${nombre}: ${String(e)}`); }
    });
    $("instrumentos").append(b);
  }
}
let acordeActual: number[] = [];
function soltarAcordes(): void {
  acordeActual.forEach((n) => motor?.notaOff("armonia", n));
  acordeActual = [];
  for (const b of $("acordes").children) b.setAttribute("aria-pressed", "false");
}
function silenciar(): void {
  soltarAcordes();
  activos.clear();
  document.querySelectorAll("#teclas .activa").forEach((b) => b.classList.remove("activa"));
  motor?.detenerTodo(true);
}

// ---------- Mediciones ----------
interface StatsNavegador { underrunEvents?: number; underrunDuration?: number; fallbackFramesEvents?: number; fallbackFramesDuration?: number }
const statsNavegador = (): StatsNavegador | undefined =>
  (motor?.contexto as (AudioContext & { playbackStats?: StatsNavegador }) | undefined)?.playbackStats;

/** Vigila cortes mientras corre una prueba. Requiere una nota sostenida durante toda la vigilancia. */
function vigilar(): () => { texto: string; limpio: boolean } {
  const c = motor!.contexto;
  conteo = { cortes: 0, ceros: 0, bloques: 0, pico: 0 };
  const p0 = performance.now(), c0 = c.currentTime, s = statsNavegador();
  const e0 = s?.underrunEvents ?? s?.fallbackFramesEvents;
  return () => {
    const atraso = performance.now() - p0 - (c.currentTime - c0) * 1000;
    const s1 = statsNavegador(), e1 = s1?.underrunEvents ?? s1?.fallbackFramesEvents;
    // Si el reloj de audio se adelanta, el navegador consume más sonido del que suena: también es una falla.
    const ritmo = ((c.currentTime - c0) * 1000) / (performance.now() - p0);
    const limpio = conteo.cortes === 0 && Math.abs(ritmo - 1) < 0.05 && (e0 === undefined || e1 === e0);
    return { limpio, texto: `${Math.abs(ritmo - 1) < 0.05 ? "" : `RELOJ FUERA DE RITMO (${f(ritmo * 100, 0)} %) · `}silencios indebidos ${conteo.cortes} (${conteo.ceros} de ${conteo.bloques} bloques) · atraso del reloj de audio ${f(atraso, 0)} ms · ` +
      `cortes informados por el navegador ${e0 === undefined || e1 === undefined ? "no disponible" : e1 - e0} · pico antes del volumen ${f(conteo.pico, 2)}${conteo.pico > 1 ? " (SATURA)" : ""}` };
  };
}

async function vocesColgadas(): Promise<string> {
  motor!.detenerTodo(false);
  const t0 = performance.now();
  while (performance.now() - t0 < 8000) {
    await espera(200);
    if (motor!.voces === 0) return `todas las voces liberadas en ${f((performance.now() - t0) / 1000)} s`;
  }
  const quedan = motor!.voces;
  motor!.detenerTodo(true);
  return `QUEDARON ${quedan} voces después de 8 s`;
}

async function pruebaPolifonia(): Promise<void> {
  const m = motor!;
  const pasos: [string, number[]][] = [["una nota", [60]], ["tríada", [60, 64, 67]], ["cuatro notas", [60, 64, 67, 71]],
    ["16 notas", Array.from({ length: 16 }, (_, i) => 48 + i * 2)], ["32 notas", Array.from({ length: 32 }, (_, i) => 41 + i)]];
  // Pedal de órgano muy suave: mantiene la señal viva para que un silencio sea siempre un corte.
  await m.elegirInstrumento("organo", "armonia");
  const conPedal = async (nombre: string, cuerpo: () => Promise<number>) => {
    m.notaOn("armonia", 36, 20);
    await espera(300);
    const fin = vigilar();
    const maxVoces = await cuerpo();
    const r = fin();
    m.detenerTodo(false);
    await espera(500);
    registrar(`B ${nombre}: hasta ${maxVoces} voces · ${r.texto}`);
  };
  for (const [nombre, notas] of pasos) await conPedal(nombre, async () => {
    notas.forEach((n) => m.notaOn("melodia", n, 80));
    await espera(1000);
    const v = m.voces;
    await espera(1000);
    notas.forEach((n) => m.notaOff("melodia", n));
    return v;
  });
  await conPedal("melodía sobre acorde sostenido", async () => {
    [48, 52, 55].forEach((n) => m.notaOn("armonia", n, 80));
    let v = 0;
    for (const n of [72, 74, 76, 77, 79, 77, 76, 74, 72, 71, 72]) { m.notaOn("melodia", n); await espera(220); v = Math.max(v, m.voces); m.notaOff("melodia", n); }
    return v;
  });
  await conPedal("secuencia rápida (50 notas, una cada 60 ms)", async () => {
    let v = 0;
    for (let i = 0; i < 50; i++) { const n = 60 + ((i * 7) % 24); m.notaOn("melodia", n); await espera(60); v = Math.max(v, m.voces); m.notaOff("melodia", n); }
    return v;
  });
  registrar(`B liberación: ${await vocesColgadas()}`);
  await m.elegirInstrumento(instrumento);
}

function capturar(nodo: AudioWorkletNode, ms: number, alEmpezar?: () => void): Promise<{ datos: Float32Array; inicio: number }> {
  return new Promise((ok, no) => {
    const anterior = nodo.port.onmessage;
    const limite = setTimeout(() => { nodo.port.onmessage = anterior; no(new Error("La captura no respondió")); }, ms + 3000);
    nodo.port.onmessage = (e) => {
      if (e.data.tipo !== "captura") { anterior?.call(nodo.port, e); return; }
      clearTimeout(limite); nodo.port.onmessage = anterior; ok(e.data);
    };
    nodo.port.postMessage("capturar");
    alEmpezar?.();
    setTimeout(() => nodo.port.postMessage("fin"), ms);
  });
}

/** Desde la llamada notaOn hasta que la señal existe en el grafo de audio. No incluye salida ni pantalla. */
async function demoraInterna(): Promise<void> {
  const m = motor!, v: number[] = [];
  m.detenerTodo(true);
  await espera(400);
  for (let i = 0; i < 12; i++) {
    let orden = 0;
    const { datos, inicio } = await capturar(sonda!, 420, () => setTimeout(() => {
      orden = m.contexto.currentTime; // avanza a saltos: el error es de un buffer como máximo
      m.notaOn("melodia", NOTA_PRUEBA, 110);
    }, 100 + Math.random() * 20));
    m.notaOff("melodia", NOTA_PRUEBA);
    m.detenerTodo(true);
    const desde = Math.max(0, Math.round((orden - inicio) * m.contexto.sampleRate));
    const tramo = datos.subarray(desde), max = tramo.reduce((a, x) => Math.max(a, Math.abs(x)), 0);
    // Umbral relativo: la cola de reverb de la nota anterior sigue sonando muy bajo.
    const k = max > 0.005 ? tramo.findIndex((x) => Math.abs(x) > 0.1 * max) : -1;
    if (k >= 0) v.push((k / m.contexto.sampleRate) * 1000);
    await espera(250);
  }
  if (!v.length) { registrar("C1 demora interna: no se detectó señal"); return; }
  registrar(`C1 demora interna (evento → señal digital, ${instrumento}): mediana ${f(mediana(v))} ms · mín ${f(Math.min(...v))} · máx ${f(Math.max(...v))} · n=${v.length}. No incluye pantalla ni salida.`);
}

/** Abre el motor con cada opción, descarta las que fallan y mide el resto por parlante y micrófono. */
async function compararBuffers(): Promise<void> {
  const original = leerConfig();
  const ms = (n: number): [string, Partial<ConfigAudio>] => [`${n} ms`, { latencyHint: n / 1000 }];
  const casos: [string, Partial<ConfigAudio>][] = [
    ["interactive", { latencyHint: "interactive" }], ms(1), ms(2), ms(3), ms(4), ms(5), ms(6), ms(8),
    ["interactive por elemento de audio", { latencyHint: "interactive", salida: "stream" }],
    ["interactive a 44100 Hz", { latencyHint: "interactive", sampleRate: 44100 }],
  ];
  let mejor: { nombre: string; cfg: ConfigAudio; valor: number } | null = null, flujo: MediaStream | null = null;
  try { flujo = await pedirMic(); } catch { registrar("C0 sin micrófono: se usa la estimación del navegador"); }
  try {
    for (const [nombre, cambio] of casos) {
      const cfg: ConfigAudio = { ...original, sampleRate: null, salida: "directa", ...cambio };
      await iniciar(cfg);
      const m = motor;
      if (!m) { registrar(`C0 ${nombre}: no arrancó`); continue; }
      await m.elegirInstrumento("organo");
      [36, 48, 52, 55].forEach((n) => m.notaOn("armonia", n, 60));
      await espera(900); // deja pasar los cortes propios del arranque
      const fin = vigilar();
      for (let i = 0; i < 16; i++) { const n = 60 + ((i * 7) % 24); m.notaOn("melodia", n); await espera(130); m.notaOff("melodia", n); }
      const r = fin(), c = m.contexto;
      m.detenerTodo(true);
      let ida: number[] = [];
      if (r.limpio && flujo) {
        const { nodo, cerrar } = conectarMic(m, flujo);
        try { await espera(700); ida = await medirIda(m, nodo, 4); } finally { cerrar(); }
      }
      // Solo vale si las lecturas coinciden entre sí; una dispersa suele ser ruido del ambiente.
      const centro = mediana(ida) ?? 0;
      const real = ida.filter((x) => Math.abs(x - centro) < 30).length >= 3 ? centro : null;
      const valor = flujo ? real : c.outputLatency * 1000;
      if (r.limpio && valor !== null && (!mejor || valor < mejor.valor - 3)) mejor = { nombre, cfg, valor };
      registrar(`C0 ${nombre} → ${c.sampleRate} Hz · base ${f(c.baseLatency * 1000)} ms · salida estimada ${f(c.outputLatency * 1000)} ms · ` +
        `${r.limpio ? (real === null ? "ida y vuelta sin lectura" : `IDA Y VUELTA ${f(real, 0)} ms (${ida.map((x) => f(x, 0)).join(", ")})`) : "DESCARTADA"} · ${r.texto}`);
    }
  } finally { flujo?.getTracks().forEach((t) => t.stop()); }
  registrar(mejor ? `C0 RESULTADO: la mejor fue "${mejor.nombre}" (${f(mejor.valor, 0)} ms). Queda activa.` : "C0 RESULTADO: ninguna opción sirvió. Vuelve la configuración anterior.");
  const final = mejor?.cfg ?? original;
  $<HTMLSelectElement>("hint").value = String(final.latencyHint);
  $<HTMLSelectElement>("sr").value = final.sampleRate ? String(final.sampleRate) : "";
  $<HTMLSelectElement>("salida").value = final.salida;
  await iniciar(final);
}

const pedirMic = () => navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false } });
function conectarMic(m: AudioEngine, flujo: MediaStream): { nodo: AudioWorkletNode; cerrar: () => void } {
  const fuente = m.contexto.createMediaStreamSource(flujo), nodo = new AudioWorkletNode(m.contexto, "sonda");
  fuente.connect(nodo); nodo.connect(m.contexto.destination); // la sonda no reenvía audio: no hay realimentación
  return { nodo, cerrar: () => { fuente.disconnect(); nodo.disconnect(); } };
}

let mic: { flujo: MediaStream; cerrar: () => void } | null = null;
async function abrirMic(): Promise<AudioWorkletNode> {
  const flujo = await pedirMic(), c = motor!.contexto;
  const { nodo, cerrar } = conectarMic(motor!, flujo);
  mic = { flujo, cerrar };
  const a = flujo.getAudioTracks()[0]?.getSettings();
  registrar(`Micrófono abierto · cancelación de eco ${a?.echoCancellation ? "SÍ (puede alterar la medida)" : "no"} · outputLatency ahora ${f(c.outputLatency * 1000)} ms`);
  await espera(500);
  return nodo;
}
function cerrarMic(): void {
  mic?.flujo.getTracks().forEach((t) => t.stop());
  mic?.cerrar();
  mic = null;
}

/** Demora entre la señal digital y su llegada por el micrófono, en milisegundos. */
async function medirIda(m: AudioEngine, nodo: AudioWorkletNode, veces: number): Promise<number[]> {
  const v: number[] = [], sr = m.contexto.sampleRate;
  for (let i = 0; i < veces; i++) {
    const dig = capturar(sonda!, 1100);
    const aire = capturar(nodo, 1100, () => setTimeout(() => m.notaOn("melodia", NOTA_PRUEBA, 120), 200));
    const [d, a] = await Promise.all([dig, aire]);
    m.notaOff("melodia", NOTA_PRUEBA);
    m.detenerTodo(true);
    const td = inicioDeTono(d.datos, sr, HZ_PRUEBA), ta = inicioDeTono(a.datos, sr, HZ_PRUEBA);
    if (td !== null && ta !== null && a.inicio + ta > d.inicio + td) v.push((a.inicio + ta - d.inicio - td) * 1000);
    await espera(200);
  }
  return v;
}

async function idaYVuelta(): Promise<void> {
  const m = motor!;
  let v: number[] = [];
  try {
    const nodo = await abrirMic();
    m.detenerTodo(true);
    v = await medirIda(m, nodo, 8);
  } finally { cerrarMic(); }
  registrar(v.length >= 3
    ? `C3 ida y vuelta (señal digital → parlante → micrófono): mediana ${f(mediana(v), 0)} ms · mín ${f(Math.min(...v), 0)} · máx ${f(Math.max(...v), 0)} · n=${v.length}. Incluye la entrada del micrófono: la salida sola es menor.`
    : `C3 ida y vuelta: solo ${v.length} de 8 lecturas; subí el volumen y repetí`);
}

function dibujarOnda(x: Float32Array, sr: number, marcas: { t: number; color: string; texto: string }[]): void {
  const cv = $<HTMLCanvasElement>("onda"), g = cv.getContext("2d")!;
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

async function latenciaToque(): Promise<void> {
  const m = motor!, zona = $("zona-toque"), golpe = $("golpe"), v: number[] = [], desdeToque: number[] = [];
  await m.elegirInstrumento("organo", "melodia"); // ataque inmediato: no suma demora propia
  let descartes = 0, trabajando = false;
  let nodo: AudioWorkletNode;
  try { nodo = await abrirMic(); } catch (e) { cerrarMic(); throw e; }
  zona.hidden = false;
  zona.scrollIntoView({ block: "center" });
  m.detenerTodo(true);
  // Se graba en tandas continuas: así el golpe queda registrado antes de que la pantalla avise.
  let terminado = false, toqueCtx = 0, toque: (() => void) | null = null;
  const alTocar = (e: PointerEvent) => {
    e.preventDefault();
    if (trabajando) return;
    toqueCtx = m.contexto.currentTime;
    m.notaOn("melodia", NOTA_PRUEBA, 120);
    trabajando = true;
    toque?.();
  };
  golpe.addEventListener("pointerdown", alTocar);
  const fin = new Promise<void>((r) => { $("toque-fin").onclick = () => { terminado = true; toque?.(); r(); }; });
  try {
    while (!terminado) {
      const { datos, inicio } = await new Promise<{ datos: Float32Array; inicio: number }>((ok) => {
        const previo = nodo.port.onmessage;
        nodo.port.onmessage = (e) => { if (e.data.tipo === "captura") { nodo.port.onmessage = previo; ok(e.data); } };
        nodo.port.postMessage("capturar");
        toque = () => setTimeout(() => nodo.port.postMessage("fin"), 1000);
      });
      m.notaOff("melodia", NOTA_PRUEBA);
      m.detenerTodo(true);
      if (terminado) break;
      const sr = m.contexto.sampleRate, desde = Math.max(0, Math.round((toqueCtx - inicio - 0.5) * sr));
      const x = datos.subarray(desde), toqueS = toqueCtx - inicio - desde / sr;
      const r = medirGolpeANota(x, sr, HZ_PRUEBA, toqueS);
      if (r) desdeToque.push((r.notaS - toqueS) * 1000);
      if (r) { v.push(r.ms); golpe.textContent = `${f(r.ms, 0)} ms (${v.length} lecturas)`; } else { descartes++; golpe.textContent = "No se distinguió; golpeá más fuerte"; }
      dibujarOnda(x, sr, r ? [{ t: r.golpeS, color: "#f2b84b", texto: "golpe" }, { t: r.notaS, color: "#7fd6a0", texto: "nota" }] : []);
      await espera(150);
      trabajando = false;
    }
    await fin;
  } finally {
    golpe.removeEventListener("pointerdown", alTocar);
    zona.hidden = true; golpe.textContent = "Golpeá acá";
    cerrarMic();
    await m.elegirInstrumento(instrumento);
  }
  registrar(v.length
    ? `C2 LATENCIA REAL contacto → sonido (órgano): mediana ${f(mediana(v), 0)} ms · mín ${f(Math.min(...v), 0)} · máx ${f(Math.max(...v), 0)} · n=${v.length} · descartadas ${descartes} · lecturas ${v.map((x) => f(x, 0)).join(", ")} · aviso de toque → nota en el micrófono: mediana ${f(mediana(desdeToque), 0)} ms`
    : `C2: sin lecturas válidas (${descartes} descartadas)`);
}

async function estabilidad(minutos: number): Promise<void> {
  const m = motor!;
  registrar(`D estabilidad: empieza, ${minutos} min con cambios de instrumento cada 4 s`);
  await m.elegirInstrumento("organo", "armonia");
  m.notaOn("armonia", 36, 20);
  await espera(300);
  const fin = vigilar(), hasta = performance.now() + minutos * 60_000;
  let i = 0, maxVoces = 0, errores = 0;
  while (performance.now() < hasta && motor === m) {
    if (i % 32 === 0) await m.elegirInstrumento(INSTRUMENTOS[(i / 32) % 4]![0], "melodia").catch(() => { errores++; });
    const n = 55 + ((i * 5) % 29);
    m.notaOn("melodia", n, 60 + ((i * 13) % 50));
    setTimeout(() => m.notaOff("melodia", n), 300);
    if (i % 8 === 0) { m.notaOn("melodia", n - 12, 70); setTimeout(() => m.notaOff("melodia", n - 12), 900); }
    await espera(125);
    maxVoces = Math.max(maxVoces, m.voces);
    if (++i % 40 === 0) mostrarEstado("listo", `Estabilidad: faltan ${Math.ceil((hasta - performance.now()) / 1000)} s`);
  }
  registrar(`D estabilidad: ${i} notas · hasta ${maxVoces} voces · errores ${errores} · ${fin().texto} · ${await vocesColgadas()}`);
  mostrarEstado("listo", "Audio listo");
  await m.elegirInstrumento(instrumento);
}

async function memoria(): Promise<string> {
  const p = performance as Performance & { measureUserAgentSpecificMemory?: () => Promise<{ bytes: number }>; memory?: { usedJSHeapSize: number } };
  if (window.crossOriginIsolated && p.measureUserAgentSpecificMemory) {
    try {
      const r = await Promise.race([p.measureUserAgentSpecificMemory(), espera(25_000).then(() => null)]);
      if (r) return `${f(r.bytes / 1048576, 0)} MiB (página y workers; puede no contar el hilo de audio)`;
    } catch { /* se usa la alternativa */ }
  }
  return p.memory ? `${f(p.memory.usedJSHeapSize / 1048576, 0)} MiB (solo el hilo principal: subestima)` : "no disponible";
}

async function carga(): Promise<void> {
  const m = motor!, cfg = leerConfig();
  for (const c of m.cargas) registrar(`E ${c.instrumento}: ${f(c.bytes / 1024, 0)} KiB · descarga ${f(c.descargaMs, 0)} ms · preparación ${f(c.preparacionMs, 0)} ms`);
  registrar(`E memoria: ${await memoria()}`);
  m.detenerTodo(true);
  const ext = cfg.banco === "musescore" ? "sf3" : cfg.formato;
  const prog: Record<Instrumento, number> = { piano: 0, organo: 16, pad: 89, lead: 81 };
  for (const [i] of INSTRUMENTOS) {
    const w = new Worker(new URL("./medicion/cpu.worker.ts", import.meta.url), { type: "module" });
    try {
      const r = await new Promise<ResultadoCpu>((ok, no) => {
        w.onmessage = (e) => ok(e.data); w.onerror = (e) => no(new Error(e.message));
        w.postMessage({ url: new URL(`bancos/${cfg.banco}/${i}.${ext}`, document.baseURI).href, programa: prog[i], sampleRate: m.contexto.sampleRate, efectos: cfg.efectos } satisfies PedidoCpu);
      });
      registrar(`E CPU ${i}: ${r.cargas.map((c) => `${c.voces} voces ${f(c.cargaPct)} %`).join(" · ")} · peor bloque al estrenar notas ${f(r.primeraNotaPeorMs)} ms (cada bloque dura ${f(r.bloqueMs)} ms)`);
    } catch (e) { registrar(`E CPU ${i}: ERROR ${String(e)}`); } finally { w.terminate(); }
  }
  const reg = await navigator.serviceWorker?.getRegistration();
  registrar(`E sin conexión: ${reg?.active ? "caché activa; probá en modo avión y recargá" : "caché no disponible en esta dirección"}`);
}

function boton(id: string, fn: () => Promise<void>): void {
  const b = $<HTMLButtonElement>(id), texto = b.textContent;
  b.addEventListener("click", async () => {
    if (!motor) { registrar("Primero tocá «Iniciar audio»"); return; }
    if (ocupado) return;
    ocupado = true; b.textContent = "En curso…";
    silenciar();
    try { await fn(); } catch (e) { registrar(`${id}: ERROR ${e instanceof Error ? `${e.name}: ${e.message}` : String(e)}`); } finally { ocupado = false; b.textContent = texto; }
  });
}

// ---------- Interrupciones ----------
let ocultoDesde = 0;
document.addEventListener("visibilitychange", async () => {
  const m = motor;
  if (!m) return;
  if (document.hidden) {
    ocultoDesde = performance.now();
    if (!ocupado) silenciar(); // evita notas colgadas si el sistema se come el pointerup
    registrar(`Página oculta · audio "${m.contexto.state}"`);
    return;
  }
  const estado = m.contexto.state, ok = await m.reanudar();
  registrar(`Página visible tras ${f((performance.now() - ocultoDesde) / 1000)} s · audio estaba "${estado}" · ${ok ? "recuperado sin recargar" : "NO se recuperó solo: tocá «Reiniciar»"}`);
  mostrarEstado(ok ? "listo" : "error", ok ? "Audio listo" : "Audio detenido");
});
// Tras una llamada el navegador puede exigir un gesto nuevo para reanudar.
document.addEventListener("pointerdown", () => {
  if (motor && motor.contexto.state !== "running") void motor.reanudar().then((ok) => {
    registrar(`Reanudación por toque: ${ok ? "recuperado" : "falló"}`);
    if (ok) mostrarEstado("listo", "Audio listo");
  });
}, { capture: true });
navigator.mediaDevices?.addEventListener("devicechange", () => registrar("Cambió la salida o entrada de audio (auriculares, Bluetooth…)"));

// ---------- Informe y arranque ----------
async function encabezado(): Promise<string> {
  const ua = (navigator as Navigator & { userAgentData?: { getHighEntropyValues(h: string[]): Promise<Record<string, unknown>> } }).userAgentData;
  const d = await ua?.getHighEntropyValues(["model", "platformVersion", "fullVersionList"]).catch(() => undefined);
  const c = motor?.contexto;
  return [
    "INFORME DEL PROTOTIPO DE AUDIO", new Date().toLocaleString("es-AR"),
    `Dispositivo: ${d ? `${d.model || "?"} · Android/SO ${d.platformVersion}` : "s/d"}`, `Navegador: ${navigator.userAgent}`,
    `Núcleos: ${navigator.hardwareConcurrency} · memoria aprox.: ${(navigator as { deviceMemory?: number }).deviceMemory ?? "s/d"} GiB`,
    `Audio: ${c ? `${c.sampleRate} Hz · base ${f(c.baseLatency * 1000)} ms · salida ${f(c.outputLatency * 1000)} ms` : "sin iniciar"}`,
    `Comentarios: ${$<HTMLTextAreaElement>("notas").value || "—"}`, "", ...lineas,
  ].join("\n");
}
$("copiar").addEventListener("click", async () => {
  const t = await encabezado();
  try { await navigator.clipboard.writeText(t); $("copiar").textContent = "Copiado"; } catch { $("registro").textContent = t; $("copiar").textContent = "Copialo a mano de abajo"; }
  setTimeout(() => { $("copiar").textContent = "Copiar informe"; }, 2500);
});
if (navigator.share) $("compartir").addEventListener("click", async () => { const text = await encabezado(); await navigator.share({ title: "Informe de audio", text }).catch(() => {}); });
else $("compartir").hidden = true;

armarTeclas();
$("iniciar").addEventListener("click", () => { if (!ocupado) void iniciar(); });
$("silencio").addEventListener("click", silenciar);
$("volumen").addEventListener("input", (e) => motor?.volumen(Number((e.target as HTMLInputElement).value)));
boton("p-buffers", compararBuffers);
boton("p-polifonia", pruebaPolifonia);
boton("p-motor", demoraInterna);
boton("p-toque", latenciaToque);
boton("p-ida", idaYVuelta);
boton("p-estabilidad", () => estabilidad(Number(new URLSearchParams(location.search).get("minutos")) || 3));
boton("p-carga", carga);
setInterval(() => {
  if (motor) $("medidores").textContent = `Voces ${motor.voces} · salida estimada por el navegador ${f(motor.contexto.outputLatency * 1000, 0)} ms`;
}, 250);
if (import.meta.env.PROD) navigator.serviceWorker?.register("./sw.js").catch((e) => registrar(`Sin caché offline: ${e.name}`));
