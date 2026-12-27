import { midiAcorde, type Acorde } from "../core/acordes.ts";
import { type Progresion, acordeDeEvento } from "../core/progresion.ts";
import type { Tonalidad } from "../core/tonalidad.ts";
import type { Interprete } from "./Interprete.ts";

interface Reloj { ahora(): number; esperar(f: () => void, ms: number): unknown; cancelar(x: unknown): void }
const RELOJ: Reloj = { ahora: () => performance.now(), esperar: (f, ms) => setTimeout(f, ms), cancelar: (x) => clearTimeout(x as number) };

/**
 * Toca una progresión en su propio canal. Cada cambio se agenda contra el momento de inicio y no contra
 * el cambio anterior: una demora puntual de la interfaz no se acumula ni corre el pulso.
 */
export class Reproductor {
  private progresion: Progresion | null = null;
  private cero = 0;
  private marca = 0;
  private espera: unknown;
  private actual = -1;
  private tonalidad: Tonalidad = { tonica: 0, modo: "mayor" };
  repetir = true;
  /** Avisa qué evento suena (−1 si es un silencio), o null al terminar. */
  alCambiar: (indice: number | null, acorde: Acorde | null) => void = () => {};
  private readonly interprete: Interprete;
  private readonly reloj: Reloj;
  constructor(interprete: Interprete, reloj: Reloj = RELOJ) { this.interprete = interprete; this.reloj = reloj; }

  get sonando(): boolean { return this.progresion !== null; }
  /** Avance dentro de la vuelta, de 0 a 1. */
  get avance(): number { return this.progresion ? (((this.reloj.ahora() - this.cero) % this.progresion.duracion) + this.progresion.duracion) % this.progresion.duracion / this.progresion.duracion : 0; }

  /** `desde` permite arrancar un instante después sin perder el pulso. */
  iniciar(p: Progresion, t: Tonalidad, desde = this.reloj.ahora()): void {
    this.parar();
    this.progresion = p; this.tonalidad = t; this.cero = desde; this.marca = 0;
    this.seguir();
  }
  parar(): void {
    if (!this.progresion) return;
    this.reloj.cancelar(this.espera);
    this.progresion = null; this.actual = -1;
    this.interprete.sonarAcorde([], "base");
    this.alCambiar(null, null);
  }
  /** Muda la base a otra tonalidad sin perder el pulso. */
  transponer(t: Tonalidad): void {
    this.tonalidad = t;
    if (this.progresion && this.actual >= 0) this.sonar(this.actual);
  }

  private seguir(): void {
    const p = this.progresion!, ahora = this.reloj.ahora();
    // Si la página estuvo dormida, retoma en la vuelta que corresponde en vez de tocar todo lo atrasado.
    if (this.repetir && ahora - this.cero >= p.duracion * 2) this.cero += Math.floor((ahora - this.cero) / p.duracion) * p.duracion;
    const i = p.eventos.findIndex((e) => this.marca >= e.inicio && this.marca < e.inicio + e.duracion);
    if (i !== this.actual || (i >= 0 && this.marca === 0)) this.sonar(i);
    const bordes = p.eventos.flatMap((e) => [e.inicio, e.inicio + e.duracion]).filter((x) => x > this.marca && x < p.duracion);
    const proximo = Math.min(p.duracion, ...bordes);
    this.espera = this.reloj.esperar(() => {
      if (proximo < p.duracion) this.marca = proximo;
      else if (this.repetir) { this.cero += p.duracion; this.marca = 0; }
      else { this.parar(); return; }
      this.seguir();
    }, Math.max(0, this.cero + proximo - ahora));
  }
  private sonar(i: number): void {
    this.actual = i;
    const e = this.progresion!.eventos[i], a = e ? acordeDeEvento(e, this.tonalidad) : null;
    this.interprete.sonarAcorde(a ? midiAcorde(a) : [], "base");
    this.alCambiar(i, a);
  }
}
