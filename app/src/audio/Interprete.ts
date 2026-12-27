import type { Motor, Parte } from "./motor.ts";

export const INTENSIDAD: Record<Parte, number> = { melodia: 104, armonia: 74, base: 62 };
/** Un toque muy corto igual se escucha como nota y no como chasquido. */
const DURACION_MINIMA = 170;

interface Voz { dedos: number; desde: number; fin?: ReturnType<typeof setTimeout> }

/**
 * Convierte toques en eventos de nota con inicio y fin. No depende de los renders de la interfaz.
 * Todo lo que suena pasa por acá, incluida la base grabada.
 */
export class Interprete {
  private voces: Record<Parte, Map<number, Voz>> = { melodia: new Map(), armonia: new Map(), base: new Map() };
  private acordes: Partial<Record<Parte, readonly number[]>> = {};
  private readonly motor: Motor;
  private readonly ahora: () => number;
  constructor(motor: Motor, ahora: () => number = () => performance.now()) { this.motor = motor; this.ahora = ahora; }

  tocar(parte: Parte, midi: number): void {
    const v = this.voces[parte].get(midi);
    if (v) { clearTimeout(v.fin); this.motor.notaOff(parte, midi); } // repetir la nota la ataca de nuevo
    this.voces[parte].set(midi, { dedos: (v && v.fin === undefined ? v.dedos : 0) + 1, desde: this.ahora() });
    this.motor.notaOn(parte, midi, INTENSIDAD[parte]);
  }
  soltar(parte: Parte, midi: number): void {
    const v = this.voces[parte].get(midi);
    if (!v || v.fin !== undefined || --v.dedos > 0) return;
    const terminar = () => { this.voces[parte].delete(midi); this.motor.notaOff(parte, midi); };
    const resta = DURACION_MINIMA - (this.ahora() - v.desde);
    if (resta <= 0) terminar(); else v.fin = setTimeout(terminar, resta);
  }
  /** Reemplaza el acorde que suena; una lista vacía lo suelta. */
  sonarAcorde(notas: readonly number[], parte: "armonia" | "base" = "armonia"): void {
    const previo = this.acordes[parte] ?? [];
    this.acordes[parte] = notas;
    previo.forEach((n) => this.soltar(parte, n));
    notas.forEach((n) => this.tocar(parte, n));
  }
  callar(): void {
    for (const p of ["melodia", "armonia", "base"] as const) {
      for (const v of this.voces[p].values()) clearTimeout(v.fin);
      this.voces[p].clear();
    }
    this.acordes = {};
    this.motor.detenerTodo();
  }
}
