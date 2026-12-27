/** Aceleración y freno, en grados por segundo al cuadrado. */
const FUERZA = 3200;
const VELOCIDAD_MAXIMA = 900;
/** A esta distancia, en grados, el disco cae en su muesca: un resorte duro lo termina de acomodar. */
const MUESCA = 5, RESORTE = 62, AMORTIGUACION = 0.5;

/**
 * El movimiento del disco: arranca y frena a fondo, y calza en la muesca con un rebote mínimo.
 * Si el destino cambia en marcha, sigue desde la velocidad que trae.
 */
export class Mecanismo {
  posicion: number;
  destino: number;
  private velocidad = 0;
  constructor(posicion: number) { this.posicion = this.destino = posicion; }

  get quieto(): boolean { return this.posicion === this.destino && this.velocidad === 0; }
  /** Lo mueve el dedo, sin inercia. */
  llevar(posicion: number): void { this.posicion = this.destino = posicion; this.velocidad = 0; }
  avanzar(ms: number): void {
    const dt = 0.001;
    for (let i = Math.min(100, Math.round(ms)); i > 0 && !this.quieto; i--) {
      const falta = this.destino - this.posicion, hacia = Math.sign(falta), v = this.velocidad;
      let a: number;
      if (Math.abs(falta) <= MUESCA) a = RESORTE ** 2 * falta - 2 * AMORTIGUACION * RESORTE * v;
      else if (v * hacia > 0 && v ** 2 / (2 * FUERZA) >= Math.abs(falta) - MUESCA / 2) a = -hacia * FUERZA;
      else a = v * hacia >= VELOCIDAD_MAXIMA ? 0 : hacia * FUERZA;
      this.velocidad += a * dt;
      this.posicion += this.velocidad * dt;
      if (Math.abs(this.destino - this.posicion) < 0.03 && Math.abs(this.velocidad) < 3) { this.posicion = this.destino; this.velocidad = 0; }
    }
  }
}
