/**
 * Costo de CPU del sintetizador, sin tarjeta de sonido de por medio.
 * Carga = tiempo de cálculo / duración del audio generado. 100 % = no llega a tiempo real.
 * Corre en un Worker: el hilo de audio puede tener otra prioridad, así que es orientativo.
 */
import { SoundBankLoader, SpessaSynthProcessor } from "spessasynth_core";

export interface PedidoCpu { url: string; programa: number; sampleRate: number; efectos: boolean }
export interface ResultadoCpu {
  cargas: { voces: number; notas: number; cargaPct: number; peorBloqueMs: number }[];
  /** Peor bloque al tocar por primera vez cada nota: ahí se descomprimen las muestras SF3. */
  primeraNotaPeorMs: number;
  bloqueMs: number;
}

const BLOQUE = 128;
self.onmessage = async ({ data }: MessageEvent<PedidoCpu>) => {
  const buf = await (await fetch(data.url)).arrayBuffer();
  const s = new SpessaSynthProcessor(data.sampleRate, { effectsEnabled: data.efectos, eventsEnabled: false });
  s.soundBankManager.addSoundBank(SoundBankLoader.fromArrayBuffer(buf), "b");
  await s.ready;
  s.setSystemParameter("voiceCap", 128);
  for (let c = 0; c < 4; c++) s.programChange(c, data.programa);
  const l = new Float32Array(BLOQUE), r = new Float32Array(BLOQUE);
  const bloque = (): number => { l.fill(0); r.fill(0); const t = performance.now(); s.process(l, r); return performance.now() - t; };
  const bloqueMs = (BLOQUE / data.sampleRate) * 1000;

  let primeraNotaPeorMs = 0;
  for (let n = 48; n < 84; n++) {
    s.noteOn(0, n, 96);
    for (let i = 0; i < 4; i++) primeraNotaPeorMs = Math.max(primeraNotaPeorMs, bloque());
    s.noteOff(0, n);
  }
  const cargas: ResultadoCpu["cargas"] = [];
  for (const notas of [1, 4, 16, 32, 48]) {
    s.stopAll(true);
    for (let i = 0; i < 40; i++) bloque();
    for (let k = 0; k < notas; k++) s.noteOn(k % 4, 48 + Math.floor(k / 4) * 3 + (k % 4), 96);
    bloque();
    const voces = s.voiceCount;
    const N = Math.round((1.5 * data.sampleRate) / BLOQUE);
    let total = 0, peor = 0;
    for (let i = 0; i < N; i++) { const t = bloque(); total += t; if (t > peor) peor = t; }
    cargas.push({ voces, notas, cargaPct: (total / (N * bloqueMs)) * 100, peorBloqueMs: peor });
  }
  self.postMessage({ cargas, primeraNotaPeorMs, bloqueMs } satisfies ResultadoCpu);
};
