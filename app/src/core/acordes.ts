import { type Clase, type Nombre, clase, escribir, escribirCon } from "./notas.ts";
import { type Modo, type Tonalidad, grado, nombres } from "./tonalidad.ts";

export type Calidad = "mayor" | "menor" | "disminuido";
export type Papel = "fundamental" | "tercera" | "quinta";
export interface NotaDeAcorde { clase: Clase; papel: Papel; nombre: Nombre }
export interface Acorde {
  raiz: Clase;
  calidad: Calidad;
  notas: readonly NotaDeAcorde[];
  /** null = acorde experimental: su fundamental no pertenece a la escala. */
  grado: number | null;
  /** Quinto grado mayor en tonalidad menor: trae la sensible de la menor armónica. */
  dominanteMayor: boolean;
}

/** Convención de esta aplicación: "+" es mayor, no aumentado. */
export const SIMBOLO: Record<Calidad, string> = { mayor: "+", menor: "−", disminuido: "°" };
const TRIADA: Record<Calidad, readonly [number, number, number]> = { mayor: [0, 4, 7], menor: [0, 3, 7], disminuido: [0, 3, 6] };
const PAPELES = ["fundamental", "tercera", "quinta"] as const;
const DIATONICOS: Record<Modo, readonly Calidad[]> = {
  mayor: ["mayor", "menor", "menor", "mayor", "mayor", "menor", "disminuido"],
  menor: ["menor", "disminuido", "mayor", "menor", "menor", "mayor", "mayor"],
};

/** Calidad del acorde propio de un grado, de 1 a 7. */
export const calidadDiatonica = (modo: Modo, grado: number): Calidad => DIATONICOS[modo][grado - 1]!;

const apilar = (raiz: Nombre, c: Clase, calidad: Calidad): NotaDeAcorde[] =>
  TRIADA[calidad].map((d, i) => ({ clase: clase(c + d), papel: PAPELES[i]!, nombre: escribirCon(raiz.letra + i * 2, c + d) }));
const alteraciones = (notas: NotaDeAcorde[]): number => notas.reduce((s, x) => s + Math.abs(x.nombre.alteracion), 0);

/** Acorde que corresponde a una fundamental dentro de una tonalidad. */
export function acordeSobre(t: Tonalidad, raiz: Clase, conDominanteMayor = false): Acorde {
  const c = clase(raiz), g = grado(t, c);
  if (g === null) return acordeDe(t, c, "mayor");
  const dominanteMayor = conDominanteMayor && t.modo === "menor" && g === 5;
  return acordeDe(t, c, dominanteMayor ? "mayor" : DIATONICOS[t.modo][g - 1]!);
}

/** Acorde de una calidad dada, por ejemplo de una progresión grabada en otra tonalidad. */
export function acordeDe(t: Tonalidad, raiz: Clase, calidad: Calidad): Acorde {
  const c = clase(raiz), g = grado(t, c);
  const escritas = (g ? [nombres(t)[c]!] : [escribir(c, false), escribir(c, true)]).map((n) => apilar(n, c, calidad));
  const notas = escritas.reduce((a, b) => (alteraciones(b) < alteraciones(a) ? b : a));
  return { raiz: c, calidad, notas, grado: g, dominanteMayor: t.modo === "menor" && g === 5 && calidad === "mayor" };
}

/** Los 12 acordes, ordenados por la clase de su fundamental. */
export const armonizar = (t: Tonalidad, conDominanteMayor = false): Acorde[] =>
  Array.from({ length: 12 }, (_, c) => acordeSobre(t, c, conDominanteMayor));

/** Posición fundamental, con el bajo entre Do3 y Si3. */
export const midiAcorde = (a: Acorde): number[] => TRIADA[a.calidad].map((d) => 48 + a.raiz + d);
