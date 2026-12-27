/** Contrato del motor de sonido. La interfaz y el modelo musical no saben cuál está detrás. */
export type Instrumento = "piano" | "organo" | "pad" | "lead";
/** Cada parte tiene su canal: la melodía, los acordes y la base grabada no se pisan. */
export type Parte = "melodia" | "armonia" | "base";
export type EstadoAudio = "no-inicializado" | "cargando" | "listo" | "pausado" | "error";

export interface Motor {
  /** Llamar dentro de un gesto de la persona: el navegador lo exige para habilitar el audio. */
  iniciar(inicial: Instrumento): Promise<void>;
  /** Sin parte, cambia lo que toca la persona; la base conserva el suyo. */
  elegirInstrumento(i: Instrumento, parte?: "base"): Promise<void>;
  notaOn(parte: Parte, midi: number, intensidad: number): void;
  notaOff(parte: Parte, midi: number): void;
  /** Golpe de metrónomo dentro de `enMs`, ubicado con precisión en el audio. */
  clic(enMs: number, acento: boolean, volumen: number): void;
  /** Descarta los golpes que todavía no sonaron. */
  cancelarClics(): void;
  volumen(v: number): void;
  detenerTodo(): void;
  /** true si el audio está avanzando. */
  reanudar(): Promise<boolean>;
}
