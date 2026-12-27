import type { Instrumento, Motor, Parte } from "./motor.ts";

/** Lo que expone la app Android (MainActivity.java). No existe en un navegador. */
interface Puente {
  iniciar(): string;
  nota(instrumento: number, canal: number, midi: number, intensidad: number): void;
  soltar(canal: number, midi: number): void;
  silencio(): void;
  volumen(v: number): void;
}
const puente = (globalThis as unknown as { MotorNativo?: Puente }).MotorNativo;
const INDICE: Record<Instrumento, number> = { piano: 0, organo: 1, pad: 2, lead: 3 };
const CANAL: Record<Parte, number> = { melodia: 0, armonia: 1 };

export const hayMotorNativo = puente !== undefined;

/** En Android el sonido sale por Oboe: Chrome agrega una demora que se nota al tocar. */
export class MotorNativo implements Motor {
  private instrumento: Instrumento = "piano";
  async iniciar(inicial: Instrumento): Promise<void> {
    this.instrumento = inicial;
    const error = puente!.iniciar();
    if (error) throw new Error(error);
  }
  async elegirInstrumento(i: Instrumento): Promise<void> { this.instrumento = i; }
  notaOn(parte: Parte, midi: number, intensidad: number): void { puente!.nota(INDICE[this.instrumento], CANAL[parte], midi, intensidad); }
  notaOff(parte: Parte, midi: number): void { puente!.soltar(CANAL[parte], midi); }
  volumen(v: number): void { puente!.volumen(v); }
  detenerTodo(): void { puente!.silencio(); }
  async reanudar(): Promise<boolean> { return puente!.iniciar() === ""; }
}
