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

const apilar = (raiz: Nombre, c: Clase, calidad: Calidad): NotaDeAcorde[] =>
  TRIADA[calidad].map((d, i) => ({ clase: clase(c + d), papel: PAPELES[i]!, nombre: escribirCon(raiz.letra + i * 2, c + d) }));
const alteraciones = (notas: NotaDeAcorde[]): number => notas.reduce((s, x) => s + Math.abs(x.nombre.alteracion), 0);

/** Acorde que corresponde a una fundamental dentro de una tonalidad. */
export function acordeSobre(t: Tonalidad, raiz: Clase, conDominanteMayor = false): Acorde {
  const c = clase(raiz), g = grado(t, c);
  if (g === null) {
    const conSostenido = apilar(escribir(c, false), c, "mayor"), conBemol = apilar(escribir(c, true), c, "mayor");
    const notas = alteraciones(conBemol) < alteraciones(conSostenido) ? conBemol : conSostenido;
    return { raiz: c, calidad: "mayor", notas, grado: null, dominanteMayor: false };
  }
  const dominanteMayor = conDominanteMayor && t.modo === "menor" && g === 5;
  const calidad = dominanteMayor ? "mayor" : DIATONICOS[t.modo][g - 1]!;
  return { raiz: c, calidad, notas: apilar(nombres(t)[c]!, c, calidad), grado: g, dominanteMayor };
}

/** Los 12 acordes, ordenados por la clase de su fundamental. */
export const armonizar = (t: Tonalidad, conDominanteMayor = false): Acorde[] =>
  Array.from({ length: 12 }, (_, c) => acordeSobre(t, c, conDominanteMayor));

/** Posición fundamental, con el bajo entre Do3 y Si3. */
export const midiAcorde = (a: Acorde): number[] => TRIADA[a.calidad].map((d) => 48 + a.raiz + d);
