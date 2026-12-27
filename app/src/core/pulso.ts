export interface Pulso { bpm: number; /** Tiempos por compás. */ tiempos: number }
export const BPM_MIN = 40, BPM_MAX = 220;
export const TIEMPOS = [2, 3, 4, 5, 6] as const;

/** Largos de grabación en compases; 0 es libre: se cierra al tocar Terminar. */
export const LARGOS = [1, 2, 4, 8, 0] as const;

export const limitarBpm = (x: number): number => Math.min(BPM_MAX, Math.max(BPM_MIN, Math.round(x)));
/** Milisegundos entre dos tiempos. */
export const periodo = (bpm: number): number => 60_000 / bpm;
export const compas = (p: Pulso): number => periodo(p.bpm) * p.tiempos;

const NOMBRES: [number, string][] = [[60, "Lento"], [76, "Adagio"], [108, "Andante"], [120, "Moderato"], [168, "Allegro"], [200, "Presto"]];
export const nombreTempo = (bpm: number): string => NOMBRES.find(([hasta]) => bpm < hasta)?.[1] ?? "Prestissimo";

/** Tempo según los últimos golpes, o null si todavía no alcanza. Una pausa larga empieza de nuevo. */
export function tempoDeGolpes(golpes: readonly number[]): number | null {
  let desde = golpes.length - 1;
  while (desde > 0 && golpes[desde]! - golpes[desde - 1]! < 2000 && golpes.length - desde < 6) desde--;
  const n = golpes.length - 1 - desde;
  return n < 1 ? null : limitarBpm(60_000 / ((golpes.at(-1)! - golpes[desde]!) / n));
}

/**
 * En cuántos compases se cierra una grabación. Quien toca Terminar apenas pasado el compás quiso cerrar ese;
 * si no, la vuelta sigue hasta completar el que está en curso.
 */
export function compasesAlCerrar(transcurrido: number, p: Pulso): number {
  const enteros = Math.floor(transcurrido / compas(p));
  return enteros >= 1 && transcurrido - enteros * compas(p) <= periodo(p.bpm) ? enteros : Math.max(1, enteros + 1);
}
