import { useEffect, useRef } from "react";
import type { Metronomo } from "../audio/Metronomo.ts";

/** Un punto por tiempo del compás. Se actualiza solo, sin volver a dibujar el resto de la pantalla. */
export function Pulsos(p: { metronomo: Metronomo; tiempos: number; acento: boolean; activo: boolean }) {
  const caja = useRef<HTMLSpanElement>(null);
  const { metronomo, activo, tiempos } = p;
  useEffect(() => {
    const puntos = [...caja.current!.children];
    if (!activo) return;
    let id = 0, previo = -1;
    const paso = () => {
      const t = metronomo.tiempo;
      if (t !== previo) { puntos.forEach((x, i) => x.classList.toggle("suena", i === t)); previo = t; }
      id = requestAnimationFrame(paso);
    };
    paso();
    return () => { cancelAnimationFrame(id); puntos.forEach((x) => x.classList.remove("suena")); };
  }, [metronomo, activo, tiempos]);
  return <span ref={caja} className="pulsos" aria-hidden="true">{Array.from({ length: tiempos }, (_, i) => <i key={i} className={i === 0 && p.acento ? "fuerte" : ""} />)}</span>;
}
