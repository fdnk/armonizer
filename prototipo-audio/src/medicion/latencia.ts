/**
 * Latencia real contacto → sonido a partir de una sola grabación del micrófono.
 * El golpe del dedo y la nota llegan por el mismo micrófono, así que la demora
 * de entrada es común a ambos y se cancela al restar.
 */
export interface ResultadoLatencia { golpeS: number; notaS: number; ms: number }

const PASO_S = 0.001;
const VENTANA_S = 0.008;

/** Energía en una frecuencia, por ventanas centradas en cada paso (Goertzel). */
export function energiaTonal(x: Float32Array, sr: number, hz: number): Float32Array {
  const paso = Math.round(sr * PASO_S), n = Math.round(sr * VENTANA_S);
  const c = 2 * Math.cos((2 * Math.PI * hz) / sr);
  const out = new Float32Array(Math.max(0, Math.floor((x.length - n) / paso)));
  for (let k = 0; k < out.length; k++) {
    let a = 0, b = 0;
    for (let i = 0; i < n; i++) {
      const w = 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / n);
      const s = w * x[k * paso + i]! + c * a - b; b = a; a = s;
    }
    out[k] = Math.sqrt(Math.max(0, a * a + b * b - c * a * b)) / n;
  }
  return out;
}

/** Diferencia entre muestras: realza el chasquido del golpe frente al zumbido grave del ambiente. */
function transitorio(x: Float32Array, sr: number): Float32Array {
  const paso = Math.round(sr * PASO_S);
  const out = new Float32Array(Math.floor(x.length / paso));
  for (let k = 0; k < out.length; k++) {
    let m = 0;
    for (let i = Math.max(1, k * paso); i < (k + 1) * paso; i++) m = Math.max(m, Math.abs(x[i]! - x[i - 1]!));
    out[k] = m;
  }
  return out;
}

const mediana = (v: Float32Array): number => { const s = Float32Array.from(v).sort(); return s[s.length >> 1] ?? 0; };

/**
 * Devuelve null cuando la grabación no permite afirmar un valor.
 * `toqueS`: instante aproximado, dentro de la grabación, en que la página recibió el toque. Acota dónde
 * buscar el golpe: puede aparecer algo antes (demora de la pantalla) o después (demora del micrófono).
 */
export function medirGolpeANota(x: Float32Array, sr: number, hz: number, toqueS: number): ResultadoLatencia | null {
  const tono = energiaTonal(x, sr, hz);
  let max = 0, iMax = 0;
  tono.forEach((v, i) => { if (v > max) { max = v; iMax = i; } });
  const previo = tono.subarray(0, Math.max(20, Math.floor((toqueS - 0.15) / PASO_S)));
  if (max < 6 * mediana(previo) || max < 1e-4) return null;
  // Inicio de la nota: último cruce del 25 % del máximo antes de la meseta.
  let iNota = iMax;
  while (iNota > 0 && tono[iNota]! > 0.25 * max) iNota--;
  // La ventana está centrada: su punto medio es el instante estimado.
  const notaS = iNota * PASO_S + VENTANA_S / 2;

  const tr = transitorio(x, sr);
  const desde = Math.max(0, Math.floor((toqueS - 0.15) / PASO_S));
  const hasta = Math.min(Math.floor((notaS - 0.004) / PASO_S), Math.floor((toqueS + 0.35) / PASO_S));
  if (hasta - desde < 20) return null;
  const zona = tr.subarray(desde, hasta);
  let pico = 0, iPico = 0;
  zona.forEach((v, i) => { if (v > pico) { pico = v; iPico = i; } });
  const piso = mediana(tr.subarray(0, Math.max(20, desde)));
  if (pico < 8 * piso || pico < 0.002) return null;
  // Otro ruido comparable y separado: no se puede saber cuál fue el golpe.
  if (zona.some((v, i) => Math.abs(i - iPico) > 25 && v > 0.6 * pico)) return null;
  // El golpe es el transitorio más fuerte; se retrocede hasta su comienzo, a lo sumo 10 ms.
  let iGolpe = iPico;
  for (let i = Math.max(0, iPico - 10); i <= iPico; i++) if (zona[i]! > 0.3 * pico) { iGolpe = i; break; }
  const golpeS = (desde + iGolpe) * PASO_S;
  return { golpeS, notaS, ms: (notaS - golpeS) * 1000 };
}

/** Primer instante en que aparece el tono; sirve para el ida y vuelta automático. */
export function inicioDeTono(x: Float32Array, sr: number, hz: number): number | null {
  const tono = energiaTonal(x, sr, hz);
  const max = tono.reduce((a, b) => Math.max(a, b), 0);
  if (max < 1e-4 || max < 6 * mediana(tono.subarray(0, 40))) return null;
  const i = tono.findIndex((v) => v > 0.25 * max);
  return i < 0 ? null : i * PASO_S + VENTANA_S / 2;
}
