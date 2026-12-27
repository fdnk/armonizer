import { type Clase, type Nombre, clase, claseDe, escribir, escribirCon } from "./notas.ts";

export type Modo = "mayor" | "menor";
export interface Tonalidad { tonica: Clase; modo: Modo }

/** Para sumar una escala alcanza con agregar sus intervalos y sus calidades en acordes.ts. */
export const INTERVALOS: Record<Modo, readonly number[]> = {
  mayor: [2, 2, 1, 2, 2, 2, 1],
  menor: [2, 1, 2, 2, 1, 2, 2],
};

const n = (letra: number, alteracion = 0): Nombre => ({ letra, alteracion });
/** Entre dos escrituras equivalentes se usa la de menos alteraciones en la armadura. */
const TONICAS: Record<Modo, readonly Nombre[]> = {
  mayor: [n(0), n(1, -1), n(1), n(2, -1), n(2), n(3), n(3, 1), n(4), n(5, -1), n(5), n(6, -1), n(6)],
  menor: [n(0), n(0, 1), n(1), n(2, -1), n(2), n(3), n(3, 1), n(4), n(4, 1), n(5), n(6, -1), n(6)],
};

/** Distancia en semitonos de cada grado a la tónica: 0, 2, 4… */
export function distancias(modo: Modo): number[] {
  let d = 0;
  return INTERVALOS[modo].map((i) => { const x = d; d += i; return x; });
}
export const escala = (t: Tonalidad): Clase[] => distancias(t.modo).map((d) => clase(t.tonica + d));
/** Grado 1 a 7, o null si la nota no pertenece a la escala. */
export function grado(t: Tonalidad, c: Clase): number | null {
  const i = distancias(t.modo).indexOf(clase(c - t.tonica));
  return i < 0 ? null : i + 1;
}
export const transponer = (t: Tonalidad, semitonos: number): Tonalidad => ({ ...t, tonica: clase(t.tonica + semitonos) });
export const nombreTonica = (t: Tonalidad): Nombre => TONICAS[t.modo][clase(t.tonica)]!;

/** Nombres de las 12 clases en una tonalidad: la escala usa una letra por grado. */
export function nombres(t: Tonalidad): Nombre[] {
  const tonica = nombreTonica(t);
  const deEscala = distancias(t.modo).map((d, i) => escribirCon(tonica.letra + i, t.tonica + d));
  const bemoles = deEscala.some((x) => x.alteracion < 0);
  return Array.from({ length: 12 }, (_, c) => deEscala.find((x) => claseDe(x) === c) ?? escribir(c, bemoles));
}

const MIDI_MAS_GRAVE = 57;
/**
 * Registro de la melodía: la tónica cae entre La3 y Sol♯4 y las otras notas suben desde ella,
 * así recorrer el polígono desde la tónica siempre suena ascendente.
 */
export function midiMelodia(t: Tonalidad, c: Clase): number {
  return MIDI_MAS_GRAVE + clase(t.tonica - MIDI_MAS_GRAVE) + clase(c - t.tonica);
}
