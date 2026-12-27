import { type Acorde, calidadDiatonica } from "./acordes.ts";
import type { Modo } from "./tonalidad.ts";

/**
 * Qué papel cumple un acorde en su tonalidad, contado como un viaje por mar.
 * Dos acordes con la misma función se parecen y muchas veces se pueden intercambiar.
 */
export type Funcion = "puerto" | "viaje" | "ola" | "paso" | "isla";
const POR_GRADO: Record<Modo, readonly Funcion[]> = {
  mayor: ["puerto", "viaje", "paso", "viaje", "ola", "isla", "ola"],
  menor: ["puerto", "viaje", "isla", "viaje", "paso", "viaje", "paso"],
};
export const SENTIDO: Record<Funcion, { nombre: string; frase: string }> = {
  puerto: { nombre: "Puerto", frase: "Reposo: la música llegó." },
  viaje: { nombre: "Velero", frase: "Sale a navegar: se aleja del reposo." },
  ola: { nombre: "Ola", frase: "Tensión: quiere volver al puerto." },
  paso: { nombre: "Pez", frase: "Va de paso, suave." },
  isla: { nombre: "Isla", frase: "Otro lugar donde descansar." },
};

/** null si el acorde no es el propio de su grado. */
export function funcionDe(a: Acorde, modo: Modo): Funcion | null {
  if (a.dominanteMayor) return "ola";
  return a.grado !== null && a.calidad === calidadDiatonica(modo, a.grado) ? POR_GRADO[modo][a.grado - 1]! : null;
}
