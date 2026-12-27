import type { Instrumento, Parte } from "./audio/AudioEngine";
import { MotorNativo, hayMotorNativo } from "./audio/MotorNativo";
import { SpessaEngine } from "./audio/SpessaEngine";
import { medirToque } from "./medicion/toque";

const $ = <T extends HTMLElement>(id: string): T => document.getElementById(id) as T;
const espera = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));
/** Lo que la interfaz necesita de cualquier motor. */
interface Motor {
  elegirInstrumento(i: Instrumento): void | Promise<void>;
  notaOn(parte: Parte, midi: number, intensidad?: number): void;
  notaOff(parte: Parte, midi: number): void;
  volumen(v: number): void;
  detenerTodo(inmediato?: boolean): void;
}
const lineas: string[] = [];
function registrar(t: string): void { lineas.push(t); $("registro").textContent = lineas.join("\n"); console.log(`ARMONIZER ${t}`); }

let motor: Motor | null = null, tipo: "nativo" | "web" | null = null;
let web: SpessaEngine | null = null;
let instrumento: Instrumento = "piano", acorde: number[] = [], midiendo = false;
const nativo = new MotorNativo();
const infoNativa = () => {
  const i = nativo.info();
  return `${i.api} · ${i.modo} · ${i.compartido} · ${i.hz} Hz · ráfaga ${i.rafaga} · buffer ${i.buffer} (${((i.buffer / i.hz) * 1000).toFixed(0)} ms) · salida estimada ${i.salidaMs.toFixed(0)} ms · cortes ${i.cortes} · CPU ${i.cargaPct.toFixed(0)} % · voces ${i.voces}`;
};

function callar(): void {
  acorde.forEach((n) => motor?.notaOff("armonia", n));
  acorde = [];
  for (const b of $("acordes").children) b.setAttribute("aria-pressed", "false");
  motor?.detenerTodo(true);
}

async function usar(t: "nativo" | "web"): Promise<void> {
  if (midiendo) return;
  callar();
  $("estado").dataset.estado = "cargando"; $("estado").textContent = "Cargando…";
  try {
    if (t === "nativo") { nativo.iniciar(); motor = nativo; }
    else {
      if (!web) {
        const w = new SpessaEngine({ backend: "worklet", banco: "generaluser", formato: "sf2", latencyHint: "interactive", sampleRate: null, colaWorker: 20, efectos: true, salida: "directa" });
        await w.iniciar(instrumento);
        for (const i of ["piano", "organo", "pad", "lead"] as const) await w.cargarInstrumento(i);
        web = w;
      }
      await web.contexto.resume();
      motor = web;
    }
    tipo = t;
    await motor.elegirInstrumento(instrumento);
    motor.volumen(Number($<HTMLInputElement>("volumen").value));
    $("estado").dataset.estado = "listo"; $("estado").textContent = t === "nativo" ? "Sonido nativo" : "Sonido web";
    for (const b of document.querySelectorAll<HTMLElement>("[data-motor]")) b.setAttribute("aria-pressed", String(b.dataset.motor === t));
    await espera(400);
    registrar(`Motor ${t}: ${t === "nativo" ? infoNativa() : `salida estimada ${(web!.contexto.outputLatency * 1000).toFixed(0)} ms · base ${(web!.contexto.baseLatency * 1000).toFixed(0)} ms`}`);
  } catch (e) {
    $("estado").dataset.estado = "error"; $("estado").textContent = "Error de audio";
    registrar(`ERROR motor ${t}: ${e instanceof Error ? e.message : String(e)}`);
  }
}

["Do", "Do#", "Re", "Re#", "Mi", "Fa", "Fa#", "Sol", "Sol#", "La", "La#", "Si"].forEach((nombre, i) => {
  const b = document.createElement("button"), dedos = new Set<number>(), midi = 60 + i;
  b.textContent = nombre;
  if (nombre.includes("#")) b.className = "negra";
  b.addEventListener("pointerdown", (e) => {
    e.preventDefault();
    motor?.notaOn("melodia", midi); // primero el sonido; el dibujo después
    dedos.add(e.pointerId); b.setPointerCapture(e.pointerId); b.classList.add("activa");
  });
  const soltar = (e: PointerEvent) => {
    if (dedos.delete(e.pointerId) && !dedos.size) { motor?.notaOff("melodia", midi); b.classList.remove("activa"); }
  };
  for (const ev of ["pointerup", "pointercancel", "lostpointercapture"] as const) b.addEventListener(ev, soltar);
  b.addEventListener("contextmenu", (e) => e.preventDefault());
  $("teclas").append(b);
});
for (const [nombre, notas] of [["Do", [48, 52, 55]], ["Fa", [53, 57, 60]], ["Sol", [55, 59, 62]], ["La m", [57, 60, 64]]] as [string, number[]][]) {
  const b = document.createElement("button");
  b.textContent = nombre; b.setAttribute("aria-pressed", "false");
  b.addEventListener("pointerdown", () => {
    const sonaba = b.getAttribute("aria-pressed") === "true";
    acorde.forEach((n) => motor?.notaOff("armonia", n)); acorde = [];
    for (const o of $("acordes").children) o.setAttribute("aria-pressed", "false");
    if (!sonaba && motor) { notas.forEach((n) => motor?.notaOn("armonia", n, 80)); acorde = notas; b.setAttribute("aria-pressed", "true"); }
  });
  $("acordes").append(b);
}
for (const [id, nombre] of [["piano", "Piano"], ["organo", "Órgano"], ["pad", "Pad"], ["lead", "Lead"]] as [Instrumento, string][]) {
  const b = document.createElement("button");
  b.textContent = nombre; b.setAttribute("aria-pressed", String(id === instrumento));
  b.addEventListener("click", () => {
    instrumento = id;
    for (const o of $("instrumentos").children) o.setAttribute("aria-pressed", String(o === b));
    void motor?.elegirInstrumento(id);
  });
  $("instrumentos").append(b);
}

async function medir(): Promise<void> {
  if (midiendo) return;
  if (!motor) { registrar("Primero elegí un motor"); return; }
  midiendo = true;
  const m = motor;
  callar();
  // Contexto aparte solo para grabar: así el micrófono se mide igual con los dos motores.
  const ctx = new AudioContext();
  let flujo: MediaStream | null = null;
  try {
    flujo = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false } });
    await ctx.audioWorklet.addModule(new URL("sonda.js", document.baseURI));
    const nodo = new AudioWorkletNode(ctx, "sonda");
    ctx.createMediaStreamSource(flujo).connect(nodo);
    nodo.connect(ctx.destination); // la sonda no emite sonido
    await m.elegirInstrumento("organo");
    await espera(500);
    registrar(`DEMORA REAL motor ${tipo}: ` + await medirToque({
      contexto: ctx, nodo, zona: $("zona-toque"), golpe: $("golpe"), fin: $("toque-fin"), onda: $<HTMLCanvasElement>("onda"),
      tocar: () => m.notaOn("melodia", 84, 120), soltar: () => { m.notaOff("melodia", 84); m.detenerTodo(true); },
    }));
    if (tipo === "nativo") registrar(`Al terminar: ${infoNativa()}`);
  } catch (e) { registrar(`ERROR al medir: ${e instanceof Error ? `${e.name}: ${e.message}` : String(e)}`); } finally {
    flujo?.getTracks().forEach((t) => t.stop());
    await ctx.close();
    await m.elegirInstrumento(instrumento);
    midiendo = false;
  }
}

/** Polifonía y estabilidad del motor nativo. Los cortes los cuenta el sistema de audio, no el oído. */
async function resistencia(segundos = 60): Promise<void> {
  if (midiendo) return;
  await usar("nativo");
  if (tipo !== "nativo") return;
  midiendo = true;
  const boton = $<HTMLButtonElement>("resistencia"), texto = boton.textContent;
  boton.disabled = true;
  // Al volver de otra app la salida se reabre y el contador de cortes vuelve a cero: se suman los aumentos.
  let previo = nativo.info().cortes, cortes = 0, cpu = 0, voces = 0, buffer = 0, ocultas = 0;
  const mirar = () => {
    const n = nativo.info();
    if (n.rafaga === 0) return n; // salida cerrada mientras la app no se ve
    cortes += n.cortes >= previo ? n.cortes - previo : n.cortes; previo = n.cortes;
    cpu = Math.max(cpu, n.cargaPct); voces = Math.max(voces, n.voces); buffer = Math.max(buffer, n.buffer / n.hz * 1000);
    return n;
  };
  const alOcultar = () => { if (document.hidden) ocultas++; };
  document.addEventListener("visibilitychange", alOcultar);
  try {
    for (const i of ["piano", "organo", "pad", "lead"] as const) {
      nativo.elegirInstrumento(i);
      const antes = cortes, notas = Array.from({ length: 32 }, (_, k) => 40 + k);
      for (const n of notas) { nativo.notaOn("armonia", n, 40); await espera(20); }
      await espera(1500);
      const v = mirar();
      registrar(`POLIFONÍA ${i}: 32 notas · voces ${v.voces} · CPU ${v.cargaPct.toFixed(0)} % · cortes ${cortes - antes}`);
      for (const n of notas) nativo.notaOff("armonia", n);
      await espera(800); mirar();
    }
    const antes = cortes, hasta = performance.now() + segundos * 1000, lista = ["piano", "organo", "pad", "lead"] as const;
    let k = 0;
    while (performance.now() < hasta) {
      if (k % 32 === 0) nativo.elegirInstrumento(lista[(k / 32) % 4]!);
      const n = 55 + ((k * 5) % 29);
      if (!document.hidden) { nativo.notaOn("melodia", n, 60 + ((k * 13) % 50)); setTimeout(() => nativo.notaOff("melodia", n), 300); }
      await espera(125);
      if (++k % 8 === 0) { mirar(); boton.textContent = `Faltan ${Math.max(0, Math.ceil((hasta - performance.now()) / 1000))} s`; }
    }
    await espera(3000);
    const fin = mirar();
    registrar(`RESISTENCIA: ${segundos} s · ${k} notas · cortes ${cortes - antes} · CPU máx ${cpu.toFixed(0)} % · voces máx ${voces} · buffer máx ${buffer.toFixed(0)} ms · salió de pantalla ${ocultas} veces · voces colgadas ${fin.voces}`);
    registrar(`Al terminar: ${infoNativa()}`);
  } finally {
    document.removeEventListener("visibilitychange", alOcultar);
    nativo.detenerTodo(); nativo.elegirInstrumento(instrumento);
    boton.disabled = false; boton.textContent = texto;
    midiendo = false;
  }
}

for (const b of document.querySelectorAll<HTMLElement>("[data-motor]")) b.addEventListener("click", () => void usar(b.dataset.motor as "nativo" | "web"));
document.querySelector<HTMLButtonElement>('[data-motor="nativo"]')!.disabled = !hayMotorNativo;
$<HTMLButtonElement>("resistencia").disabled = !hayMotorNativo;
$("resistencia").addEventListener("click", () => void resistencia());
$("silencio").addEventListener("click", callar);
$("medir").addEventListener("click", () => void medir());
$("volumen").addEventListener("input", (e) => motor?.volumen(Number((e.target as HTMLInputElement).value)));
document.addEventListener("visibilitychange", () => { if (document.hidden) callar(); });
$("copiar").addEventListener("click", async () => {
  const t = [`INFORME PRUEBA NATIVA · ${new Date().toLocaleString("es-AR")}`, navigator.userAgent, "", ...lineas].join("\n");
  try { await navigator.clipboard.writeText(t); $("copiar").textContent = "Copiado"; } catch { $("copiar").textContent = "Copialo a mano de abajo"; }
  setTimeout(() => { $("copiar").textContent = "Copiar informe"; }, 2500);
});
setInterval(() => { if (tipo === "nativo" && !midiendo) $("medidores").textContent = infoNativa(); else if (tipo === "web") $("medidores").textContent = "Motor web (SpessaSynth en el WebView)"; }, 1000);

// Autoprueba para el emulador de GitHub: recorre los instrumentos y deja el resultado en el registro del sistema.
if (new URLSearchParams(location.search).has("autoprueba")) void (async () => {
  await usar("nativo");
  for (const i of ["piano", "organo", "pad", "lead"] as const) {
    nativo.elegirInstrumento(i); nativo.info(); // consulta que reinicia el pico
    [48, 52, 55].forEach((n) => nativo.notaOn("armonia", n)); nativo.notaOn("melodia", 72);
    await espera(400);
    const n = nativo.info();
    registrar(`AUTOPRUEBA ${i}: ${n.voces > 0 && n.pico > 0.01 && n.pico < 1 ? "bien" : "MAL"} · voces ${n.voces} · pico ${n.pico}`);
    [48, 52, 55].forEach((n) => nativo.notaOff("armonia", n)); nativo.notaOff("melodia", 72);
    await espera(300);
  }
  nativo.detenerTodo(); await espera(300);
  await resistencia(5);
  await usar("web");
  registrar(`AUTOPRUEBA FIN: ${infoNativa()}`);
})();
