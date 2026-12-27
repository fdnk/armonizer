import type { Instrumento, Parte } from "./AudioEngine";

/** Puente que expone la app Android (MainActivity.java). No existe en un navegador. */
interface Puente {
  iniciar(): string;
  nota(instrumento: number, canal: number, midi: number, intensidad: number): void;
  soltar(canal: number, midi: number): void;
  silencio(): void;
  volumen(v: number): void;
  info(): string;
}
export interface InfoNativa {
  api: string; modo: string; compartido: string; hz: number; rafaga: number; buffer: number;
  cortes: number; salidaMs: number; cargaPct: number; voces: number;
  /** Nivel máximo de salida desde la consulta anterior (0 a 1). */
  pico: number;
}
const INDICE: Record<Instrumento, number> = { piano: 0, organo: 1, pad: 2, lead: 3 };
const CANAL: Record<Parte, number> = { melodia: 0, armonia: 1 };
const puente = (window as unknown as { MotorNativo?: Puente }).MotorNativo;

export const hayMotorNativo = puente !== undefined;

export class MotorNativo {
  private instrumento: Instrumento = "piano";
  iniciar(): void {
    const error = puente?.iniciar() ?? "Esta página no está dentro de la app";
    if (error) throw new Error(error);
  }
  elegirInstrumento(i: Instrumento): void { this.instrumento = i; }
  notaOn(parte: Parte, midi: number, intensidad = 96): void { puente?.nota(INDICE[this.instrumento], CANAL[parte], midi, intensidad); }
  notaOff(parte: Parte, midi: number): void { puente?.soltar(CANAL[parte], midi); }
  volumen(v: number): void { puente?.volumen(v); }
  detenerTodo(): void { puente?.silencio(); }
  info(): InfoNativa { return JSON.parse(puente!.info()) as InfoNativa; }
}
