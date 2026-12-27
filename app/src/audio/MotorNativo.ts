import type { Instrumento, Motor, Parte } from "./motor.ts";

/** Lo que expone la app Android (MainActivity.java). No existe en un navegador. */
interface Puente {
  iniciar(): string;
  nota(instrumento: number, canal: number, midi: number, intensidad: number): void;
  soltar(canal: number, midi: number): void;
  silencio(): void;
  volumen(v: number): void;
  clic(enMs: number, acento: boolean, volumen: number): void;
  cancelarClics(): void;
}
const puente = (globalThis as unknown as { MotorNativo?: Puente }).MotorNativo;
const INDICE: Record<Instrumento, number> = { piano: 0, organo: 1, pad: 2, lead: 3 };
const CANAL: Record<Parte, number> = { melodia: 0, armonia: 1, base: 2 };

export const hayMotorNativo = puente !== undefined;

/** En Android el sonido sale por Oboe: Chrome agrega una demora que se nota al tocar. */
export class MotorNativo implements Motor {
  private instrumentos: Record<Parte, Instrumento> = { melodia: "piano", armonia: "piano", base: "pad" };
  async iniciar(inicial: Instrumento): Promise<void> {
    await this.elegirInstrumento(inicial);
    const error = puente!.iniciar();
    if (error) throw new Error(error);
  }
  async elegirInstrumento(i: Instrumento, parte?: "base"): Promise<void> { for (const p of parte ? [parte] : ["melodia", "armonia"] as const) this.instrumentos[p] = i; }
  notaOn(parte: Parte, midi: number, intensidad: number): void { puente!.nota(INDICE[this.instrumentos[parte]], CANAL[parte], midi, intensidad); }
  notaOff(parte: Parte, midi: number): void { puente!.soltar(CANAL[parte], midi); }
  clic(enMs: number, acento: boolean, volumen: number): void { puente!.clic(enMs, acento, volumen); }
  cancelarClics(): void { puente!.cancelarClics(); }
  volumen(v: number): void { puente!.volumen(v); }
  detenerTodo(): void { puente!.silencio(); }
  async reanudar(): Promise<boolean> { return puente!.iniciar() === ""; }
}
