import type { Instrumento } from "./audio/motor.ts";
import type { AjustesMetronomo } from "./audio/Metronomo.ts";
import { BPM_MAX, BPM_MIN, LARGOS } from "./core/pulso.ts";
import type { Notacion } from "./core/notas.ts";
import type { Tonalidad } from "./core/tonalidad.ts";

export type Vista = "melodia" | "armonia" | "base";
export interface Preferencias {
  tonalidad: Tonalidad; vista: Vista; instrumento: Instrumento; volumen: number; notacion: Notacion; mantener: boolean; dominanteMayor: boolean; metronomo: AjustesMetronomo;
  /** Compases que dura una grabación; 0 es libre. */
  compases: number;
  /** Clase que está arriba en el disco. */
  arriba: number;
}
export const INICIALES: Preferencias = {
  tonalidad: { tonica: 0, modo: "mayor" }, vista: "melodia", instrumento: "piano", volumen: 0.8, notacion: "latina", mantener: true, dominanteMayor: false,
  metronomo: { bpm: 100, tiempos: 4, acento: true, volumen: 0.7 }, compases: 4, arriba: 0,
};
const CLAVE = "armonizer.preferencias";

const VALIDAS: { [K in keyof Preferencias]: (v: unknown) => boolean } = {
  tonalidad: (v) => {
    const t = v as Partial<Tonalidad> | null;
    return typeof t === "object" && t !== null && Number.isInteger(t.tonica) && t.tonica! >= 0 && t.tonica! < 12 && (t.modo === "mayor" || t.modo === "menor");
  },
  vista: (v) => v === "melodia" || v === "armonia" || v === "base",
  instrumento: (v) => ["piano", "organo", "pad", "lead"].includes(v as string),
  volumen: (v) => typeof v === "number" && v >= 0 && v <= 1,
  notacion: (v) => v === "latina" || v === "inglesa",
  mantener: (v) => typeof v === "boolean",
  metronomo: (v) => {
    const m = v as Partial<AjustesMetronomo> | null;
    return typeof m === "object" && m !== null && Number.isInteger(m.bpm) && m.bpm! >= BPM_MIN && m.bpm! <= BPM_MAX && Number.isInteger(m.tiempos) && m.tiempos! >= 2 && m.tiempos! <= 6 &&
      typeof m.acento === "boolean" && typeof m.volumen === "number" && m.volumen >= 0 && m.volumen <= 1;
  },
  compases: (v) => (LARGOS as readonly unknown[]).includes(v),
  arriba: (v) => Number.isInteger(v) && (v as number) >= 0 && (v as number) < 12,
  dominanteMayor: (v) => typeof v === "boolean",
};

/** Lo dañado o desconocido vuelve a su valor inicial. */
export function sanear(guardado: unknown): Preferencias {
  const g = (typeof guardado === "object" && guardado !== null ? guardado : {}) as Record<string, unknown>;
  const buenas = Object.entries(VALIDAS).filter(([k, ok]) => ok(g[k])).map(([k]) => [k, g[k]]);
  return { ...INICIALES, ...Object.fromEntries(buenas) } as Preferencias;
}
export function leer(): Preferencias {
  try { return sanear(JSON.parse(localStorage.getItem(CLAVE) ?? "null")); } catch { return INICIALES; }
}
export function guardar(p: Preferencias): void {
  try { localStorage.setItem(CLAVE, JSON.stringify(p)); } catch { /* sin almacenamiento, la app funciona igual */ }
}
