/** Contrato del motor de audio. Nada fuera de src/audio conoce SpessaSynth. */
export type Instrumento = "piano" | "organo" | "pad" | "lead";
export type Banco = "generaluser" | "musescore" | "freepats";
export type Formato = "sf2" | "sf3";
export type Backend = "worklet" | "worker";
export type EstadoAudio = "no-inicializado" | "cargando" | "listo" | "error";

/** Parte musical: cada una tiene su propio canal, así melodía y acordes no se pisan. */
export type Parte = "melodia" | "armonia";

export interface ConfigAudio {
  backend: Backend;
  banco: Banco;
  formato: Formato;
  latencyHint: AudioContextLatencyCategory | number;
  /** null = la frecuencia nativa del dispositivo. */
  sampleRate: number | null;
  /** Bloques de 128 muestras en cola; solo afecta al backend "worker". */
  colaWorker: number;
  efectos: boolean;
  /** "stream" sale por un elemento de audio: en Android puede usar otro camino, con otra demora. */
  salida: "directa" | "stream";
}

export interface CargaInstrumento {
  instrumento: Instrumento;
  bytes: number;
  descargaMs: number;
  preparacionMs: number;
}

export interface AudioEngine {
  readonly estado: EstadoAudio;
  readonly contexto: AudioContext;
  readonly voces: number;
  readonly cargas: readonly CargaInstrumento[];
  /** Punto de salida, para conectar instrumentos de medición. */
  readonly salida: AudioNode;
  iniciar(inicial: Instrumento): Promise<void>;
  cargarInstrumento(i: Instrumento): Promise<void>;
  elegirInstrumento(i: Instrumento, parte?: Parte): Promise<void>;
  notaOn(parte: Parte, midi: number, intensidad?: number): void;
  notaOff(parte: Parte, midi: number): void;
  volumen(v: number): void;
  detenerTodo(inmediato?: boolean): void;
  /** true si el audio volvió a avanzar. */
  reanudar(): Promise<boolean>;
  cerrar(): Promise<void>;
}
