/** Contrato del motor de sonido. La interfaz y el modelo musical no saben cuál está detrás. */
export type Instrumento = "piano" | "organo" | "pad" | "lead";
/** Cada parte tiene su canal: la melodía y los acordes no se pisan. */
export type Parte = "melodia" | "armonia";
export type EstadoAudio = "no-inicializado" | "cargando" | "listo" | "pausado" | "error";

export interface Motor {
  /** Llamar dentro de un gesto de la persona: el navegador lo exige para habilitar el audio. */
  iniciar(inicial: Instrumento): Promise<void>;
  elegirInstrumento(i: Instrumento): Promise<void>;
  notaOn(parte: Parte, midi: number, intensidad: number): void;
  notaOff(parte: Parte, midi: number): void;
  volumen(v: number): void;
  detenerTodo(): void;
  /** true si el audio está avanzando. */
  reanudar(): Promise<boolean>;
}
