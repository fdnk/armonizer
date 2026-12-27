import { type Acorde, type Calidad, acordeDe, calidadDiatonica } from "./acordes.ts";
import { type Clase, clase } from "./notas.ts";
import { type Pulso, BPM_MAX, BPM_MIN, periodo } from "./pulso.ts";
import { type Modo, type Tonalidad, distancias } from "./tonalidad.ts";

/** Un acorde en el tiempo. Los tiempos van en milisegundos desde el comienzo. */
export interface EventoAcorde {
  /** Distancia de la fundamental a la tónica: por eso una base se puede tocar en cualquier tonalidad. */
  posicion: number;
  calidad: Calidad;
  inicio: number;
  duracion: number;
  /** 1 a 127, como en MIDI. */
  intensidad: number;
}
export interface Progresion {
  id: string;
  tonalidad: Tonalidad;
  eventos: readonly EventoAcorde[];
  /** Largo de la vuelta: puede terminar después del último acorde. */
  duracion: number;
  /** Si se grabó con metrónomo: la vuelta dura compases enteros y se puede cambiar de tempo. */
  pulso?: Pulso;
}

/**
 * Acorde que corresponde a un evento grabado. Si la base se grabó en el otro modo, cada acorde propio de la
 * escala pasa al mismo grado de la nueva; los ajenos quedan igual. Lo grabado no se modifica: al volver, es el mismo.
 */
export function acordeDeEvento(e: EventoAcorde, t: Tonalidad, grabadaEn: Modo = t.modo): Acorde {
  const g = grabadaEn === t.modo ? 0 : distancias(grabadaEn).indexOf(e.posicion) + 1;
  const propio = g > 0 && (e.calidad === calidadDiatonica(grabadaEn, g) || (grabadaEn === "menor" && g === 5 && e.calidad === "mayor"));
  return propio ? acordeDe(t, clase(t.tonica + distancias(t.modo)[g - 1]!), calidadDiatonica(t.modo, g)) : acordeDe(t, clase(t.tonica + e.posicion), e.calidad);
}

const MINIMO = 60;
/** Registra qué acordes se tocan y cuándo. No guarda audio ni conoce el motor de sonido. */
export class Grabadora {
  private eventos: EventoAcorde[] = [];
  private cero: number | null = null;
  private abierto: Omit<EventoAcorde, "duracion"> | null = null;
  private readonly tonalidad: Tonalidad;
  private readonly pulso: Pulso | undefined;
  /** Con metrónomo, el tiempo corre desde el primer compás después de la cuenta. */
  constructor(tonalidad: Tonalidad, metronomo?: { cero: number; pulso: Pulso }) { this.tonalidad = tonalidad; this.cero = metronomo?.cero ?? null; this.pulso = metronomo?.pulso; }

  /** Sin metrónomo, el tiempo empieza a correr con el primer acorde: no queda silencio adelante. */
  tocar(raiz: Clase, calidad: Calidad, intensidad: number, ahora: number): void {
    this.cero ??= ahora;
    this.soltar(ahora);
    this.abierto = { posicion: clase(raiz - this.tonalidad.tonica), calidad, inicio: Math.max(0, ahora - this.cero), intensidad };
  }
  soltar(ahora: number): void {
    if (!this.abierto || this.cero === null) return;
    const duracion = ahora - this.cero - this.abierto.inicio;
    if (duracion >= MINIMO) this.eventos.push({ ...this.abierto, duracion });
    this.abierto = null;
  }
  /** Lo grabado hasta ahora, con el acorde que todavía suena. */
  parcial(ahora: number): EventoAcorde[] {
    return this.abierto && this.cero !== null ? [...this.eventos, { ...this.abierto, duracion: Math.max(MINIMO, ahora - this.cero - this.abierto.inicio) }] : [...this.eventos];
  }
  /** El corte del loop cae en el uno, pero los dedos no: acá se acomodan solo el comienzo y el final. */
  private emparejarBordes(duracion: number, tiempo: number): void {
    const [primero] = this.eventos;
    if (primero && primero.inicio < tiempo / 3) this.eventos[0] = { ...primero, inicio: 0, duracion: primero.duracion + primero.inicio };
    // Un acorde tocado apenas antes del final ya era para la vuelta siguiente.
    const i = this.eventos.findIndex((e, k) => k > 0 && e.inicio > duracion - tiempo / 4);
    if (i < 0) return;
    const previo = this.eventos[i - 1]!, seguido = this.eventos[i]!.inicio - (previo.inicio + previo.duracion) < tiempo / 4;
    this.eventos.length = i;
    if (seguido) this.eventos[i - 1] = { ...previo, duracion: duracion - previo.inicio };
  }
  /** null si no se tocó ningún acorde. */
  terminar(ahora: number, id: string): Progresion | null {
    this.soltar(ahora);
    if (this.cero === null) return null;
    const duracion = ahora - this.cero;
    if (this.pulso) this.emparejarBordes(duracion, periodo(this.pulso.bpm));
    // Al cerrar en el compás anterior puede sobrar algo tocado después.
    const eventos = this.eventos.map((e) => ({ ...e, duracion: Math.min(e.duracion, duracion - e.inicio) })).filter((e) => e.duracion >= MINIMO);
    return eventos.length ? { id, tonalidad: this.tonalidad, eventos, duracion, ...(this.pulso && { pulso: this.pulso }) } : null;
  }
}

const enCompases = (posiciones: [number, Calidad][], ms: number): EventoAcorde[] =>
  posiciones.map(([posicion, calidad], i) => ({ posicion, calidad, inicio: i * ms, duracion: ms, intensidad: 74 }));
/** Para poder tocar encima de algo antes de grabar. */
export const EJEMPLOS: readonly Progresion[] = [
  { id: "ejemplo-mayor", tonalidad: { tonica: 0, modo: "mayor" }, duracion: 9600, pulso: { bpm: 100, tiempos: 4 }, eventos: enCompases([[0, "mayor"], [9, "menor"], [5, "mayor"], [7, "mayor"]], 2400) },
  { id: "ejemplo-menor", tonalidad: { tonica: 9, modo: "menor" }, duracion: 9600, pulso: { bpm: 100, tiempos: 4 }, eventos: enCompases([[0, "menor"], [8, "mayor"], [5, "menor"], [7, "mayor"]], 2400) },
];

const finito = (x: unknown, min: number, max: number): x is number => typeof x === "number" && Number.isFinite(x) && x >= min && x <= max;
/** Valida lo guardado en el dispositivo; lo que no se entiende se descarta. */
export function sanearProgresiones(x: unknown): Progresion[] {
  if (!Array.isArray(x)) return [];
  return x.filter((p): p is Progresion =>
    typeof p?.id === "string" && finito(p.duracion, 1, 36e5) && Number.isInteger(p.tonalidad?.tonica) && finito(p.tonalidad.tonica, 0, 11) && ["mayor", "menor"].includes(p.tonalidad.modo) &&
    (p.pulso === undefined || (finito(p.pulso?.bpm, BPM_MIN, BPM_MAX) && Number.isInteger(p.pulso.tiempos) && finito(p.pulso.tiempos, 2, 6))) &&
    Array.isArray(p.eventos) && p.eventos.length > 0 && p.eventos.every((e: Partial<EventoAcorde> | null) => e && Number.isInteger(e.posicion) && finito(e.posicion, 0, 11) &&
      ["mayor", "menor", "disminuido"].includes(e.calidad!) && finito(e.inicio, 0, p.duracion) && finito(e.duracion, 1, p.duracion) && finito(e.intensidad, 1, 127)));
}
