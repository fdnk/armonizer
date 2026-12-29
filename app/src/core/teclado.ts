import { type Clase, clase } from "./notas.ts";
import { type Tonalidad, grado } from "./tonalidad.ts";

/** Una tecla del piano. Las medidas son en anchos de tecla blanca (x) y en altos del teclado (y). */
export interface TeclaPiano { midi: number; clase: Clase; negra: boolean; /** Grado de la escala, o null. */ grado: number | null; x: number; ancho: number; alto: number }

const NEGRAS = [1, 3, 6, 8, 10], ANCHO_NEGRA = 0.62, ALTO_NEGRA = 0.56;
/** Cuánto le gana una tecla de la escala a una vecina de afuera, cuando el dedo cae entre las dos. */
const MARGEN_X = 0.09, MARGEN_Y = 0.06;
const TONICA_MAS_GRAVE = 57;
export const esNegra = (midi: number): boolean => NEGRAS.includes(clase(midi));

/** La tónica de la melodía, entre La3 y Sol♯4. Queda adentro del teclado, con notas más graves y más agudas. */
export const tonicaMelodia = (t: Tonalidad): number => TONICA_MAS_GRAVE + clase(t.tonica - TONICA_MAS_GRAVE);
/** El piano empieza en la blanca del quinto grado grave o, si ese grado cae en una negra, en la anterior. */
export function desdeDonde(t: Tonalidad): number {
  const quinto = tonicaMelodia(t) - 5;
  return esNegra(quinto) ? quinto - 1 : quinto;
}
/** Teclas de una fila de `blancas` teclas blancas que empieza en una nota blanca. Las negras van al final: quedan encima. */
export function fila(t: Tonalidad, desde: number, blancas: number): TeclaPiano[] {
  const abajo: TeclaPiano[] = [], arriba: TeclaPiano[] = [];
  for (let midi = desde, i = 0; ; midi++) {
    const c = clase(midi), datos = { midi, clase: c, grado: grado(t, c) };
    if (esNegra(midi)) arriba.push({ ...datos, negra: true, x: i - ANCHO_NEGRA / 2, ancho: ANCHO_NEGRA, alto: ALTO_NEGRA });
    else { if (i === blancas) return [...abajo, ...arriba.filter((n) => n.midi < abajo.at(-1)!.midi)]; abajo.push({ ...datos, negra: false, x: i++, ancho: 1, alto: 1 }); }
  }
}
/** Dos octavas: de corrido, o en dos filas (la aguda primero) que comparten la nota del medio. */
export const filas = (t: Tonalidad, deCorrido: boolean): TeclaPiano[][] => {
  const d = desdeDonde(t);
  return deCorrido ? [fila(t, d, 15)] : [fila(t, d + 12, 8), fila(t, d, 8)];
};
/** Qué tecla se toca en un punto de la fila. */
export function teclaEn(teclas: readonly TeclaPiano[], x: number, y: number): TeclaPiano | null {
  const adentro = (k: TeclaPiano, mx = 0, my = 0) => x >= k.x - mx && x < k.x + k.ancho + mx && y >= 0 && y <= Math.min(1, k.alto + my);
  const exacta = teclas.filter((k) => adentro(k)).at(-1) ?? null;
  if (!exacta || exacta.grado) return exacta;
  const lejos = (k: TeclaPiano) => Math.abs(x - k.x - k.ancho / 2) - k.ancho / 2;
  // Una blanca de la escala tapada por una negra de afuera solo gana en el borde de la negra, no en el medio.
  return teclas.filter((k) => k.grado && adentro(k, MARGEN_X, MARGEN_Y) && (k.negra || !exacta.negra || Math.min(x - exacta.x, exacta.x + exacta.ancho - x) < MARGEN_X || exacta.alto - y < MARGEN_Y / 2))
    .sort((a, b) => Number(b.negra) - Number(a.negra) || lejos(a) - lejos(b))[0] ?? exacta;
}
