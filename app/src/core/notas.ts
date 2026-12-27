/** Clase de altura: 0 = Do … 11 = Si. El modelo calcula siempre con estos números. */
export type Clase = number;
/** Nombre escrito de una nota: letra (0 = Do … 6 = Si) y alteración (−1 = bemol, 1 = sostenido). */
export interface Nombre { letra: number; alteracion: number }
export type Notacion = "latina" | "inglesa";

const CLASE_DE_LETRA = [0, 2, 4, 5, 7, 9, 11] as const;
const LETRAS: Record<Notacion, readonly string[]> = {
  latina: ["Do", "Re", "Mi", "Fa", "Sol", "La", "Si"],
  inglesa: ["C", "D", "E", "F", "G", "A", "B"],
};

export const modulo = (n: number, m: number): number => ((n % m) + m) % m;
export const clase = (n: number): Clase => modulo(n, 12);
export const claseDe = (n: Nombre): Clase => clase(CLASE_DE_LETRA[modulo(n.letra, 7)]! + n.alteracion);

/** Escribe una clase con una letra dada, usando la alteración más corta que haga falta. */
export function escribirCon(letra: number, c: Clase): Nombre {
  const l = modulo(letra, 7), d = clase(c - CLASE_DE_LETRA[l]!);
  return { letra: l, alteracion: d > 6 ? d - 12 : d };
}

/** Escribe una clase suelta: natural si se puede; si no, con sostenido o bemol. */
export function escribir(c: Clase, bemoles: boolean): Nombre {
  const natural = CLASE_DE_LETRA.findIndex((x) => x === clase(c));
  if (natural >= 0) return { letra: natural, alteracion: 0 };
  const alteracion = bemoles ? -1 : 1;
  return { letra: CLASE_DE_LETRA.findIndex((x) => x === clase(c - alteracion)), alteracion };
}

export const texto = (n: Nombre, notacion: Notacion): string =>
  LETRAS[notacion][n.letra]! + (n.alteracion < 0 ? "♭" : "♯").repeat(Math.abs(n.alteracion));
