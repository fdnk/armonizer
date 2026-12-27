/** Golpe seco, como de madera. La misma fórmula está en metronomo.h. */
export function ondaClic(acento: boolean, hz: number): Float32Array<ArrayBuffer> {
  const f = acento ? 1976 : 1319;
  return Float32Array.from({ length: Math.round(hz * 0.08) }, (_, i) => {
    const t = i / hz, w = 2 * Math.PI * f * t;
    return 0.6 * Math.min(1, t / 0.0005) * Math.exp(-t / 0.013) * (Math.sin(w) + 0.4 * Math.sin(2.7 * w));
  });
}
