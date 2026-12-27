import { type Pulso, compas, periodo } from "../core/pulso.ts";
import type { Motor } from "./motor.ts";

export interface AjustesMetronomo extends Pulso { acento: boolean; volumen: number }
interface Reloj { ahora(): number; repetir(f: () => void, ms: number): unknown; cancelar(x: unknown): void }
const RELOJ: Reloj = { ahora: () => performance.now(), repetir: (f, ms) => setInterval(f, ms), cancelar: (x) => clearInterval(x as number) };
const CADA = 40, ADELANTO = 160, ARRANQUE = 40;

/**
 * Le pasa al motor los golpes con anticipación, y el motor los ubica en el audio:
 * el pulso queda parejo aunque la interfaz esté ocupada.
 */
export class Metronomo {
  private cero = 0;
  private proximo = 0;
  private timer: unknown = null;
  private readonly motor: Pick<Motor, "clic" | "cancelarClics">;
  private readonly reloj: Reloj;
  ajustes: AjustesMetronomo;
  constructor(motor: Pick<Motor, "clic" | "cancelarClics">, ajustes: AjustesMetronomo, reloj: Reloj = RELOJ) { this.motor = motor; this.ajustes = ajustes; this.reloj = reloj; }

  get activo(): boolean { return this.timer !== null; }
  /** Tiempo del compás que suena, desde 0; −1 si está parado. */
  get tiempo(): number { const n = Math.floor(this.fase); return this.activo && n >= 0 ? n % this.ajustes.tiempos : -1; }
  private get fase(): number { return (this.reloj.ahora() - this.cero) / periodo(this.ajustes.bpm); }

  /** Devuelve el momento del primer tiempo. Con un `cero` pasado, entra a compás con algo que ya está sonando. */
  iniciar(cero = this.reloj.ahora() + ARRANQUE): number {
    this.parar();
    this.timer = this.reloj.repetir(() => this.agendar(), CADA);
    this.reagendar(cero, 0.02);
    return cero;
  }
  parar(): void {
    if (this.timer === null) return;
    this.reloj.cancelar(this.timer); this.timer = null;
    this.motor.cancelarClics();
  }
  /** Pone el primer tiempo en `cero`. */
  alinear(cero: number): void {
    const compases = (cero - this.cero) / compas(this.ajustes), n = Math.round(compases);
    // Ya iba a compás: se corre la cuenta sin tocar lo agendado, para no repetir un golpe.
    if (this.activo && this.proximo > 0 && Math.abs(compases - n) < 0.0005) { this.cero = cero; this.proximo -= n * this.ajustes.tiempos; return; }
    this.reagendar(cero, 0.02);
  }
  private reagendar(cero: number, tolerancia: number): void {
    this.cero = cero;
    if (!this.activo) return;
    this.motor.cancelarClics();
    this.proximo = Math.max(0, Math.ceil(this.fase - tolerancia));
    this.agendar();
  }
  /** Cambiar el tempo en marcha conserva el lugar dentro del compás. */
  ajustar(a: AjustesMetronomo): void {
    const fase = this.fase;
    this.ajustes = a;
    this.reagendar(this.reloj.ahora() - fase * periodo(a.bpm), 0);
  }

  private agendar(): void {
    const { bpm, tiempos, acento, volumen } = this.ajustes, T = periodo(bpm);
    for (;; this.proximo++) {
      const en = this.cero + this.proximo * T - this.reloj.ahora();
      if (en > ADELANTO) return;
      if (en > -30) this.motor.clic(Math.max(0, en), acento && this.proximo % tiempos === 0, volumen); // lo muy atrasado se saltea
    }
  }
}
