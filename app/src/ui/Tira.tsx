import { type ReactNode, useEffect, useRef } from "react";
import type { EventoAcorde } from "../core/progresion.ts";

/** Los acordes de una base en orden; el ancho de cada uno es su duración. */
export function Tira(p: { eventos: readonly EventoAcorde[]; duracion: number; /** Líneas de compás. */ compases?: number; activo: number | null; rotular(e: EventoAcorde): ReactNode; avance?: () => number }) {
  const cursor = useRef<HTMLElement>(null), caja = useRef<HTMLDivElement>(null);
  const { avance } = p;
  useEffect(() => {
    if (!avance) return;
    let id = 0;
    const paso = () => { cursor.current?.style.setProperty("left", `${avance() * 100}%`); id = requestAnimationFrame(paso); };
    paso();
    return () => cancelAnimationFrame(id);
  }, [avance]);
  useEffect(() => {
    const c = caja.current, a = c?.querySelector<HTMLElement>(".activo") ?? (avance ? null : c?.querySelector<HTMLElement>("li:last-of-type"));
    if (c && a && c.scrollWidth > c.clientWidth) c.scrollLeft = a.offsetLeft - c.clientWidth / 3;
  }, [p.activo, p.eventos.length, avance]);
  return (
    <div className="tira" ref={caja}>
      <ol style={{ width: `max(100%, ${p.eventos.length * 46}px)` }}>
        {p.eventos.map((e, i) => (
          <li key={i} className={i === p.activo ? "activo" : ""} style={{ left: `${(e.inicio / p.duracion) * 100}%`, width: `${(e.duracion / p.duracion) * 100}%` }}><span>{p.rotular(e)}</span></li>
        ))}
        {Array.from({ length: Math.max(0, (p.compases ?? 0) - 1) }, (_, i) => <u key={i} aria-hidden="true" style={{ left: `${((i + 1) / p.compases!) * 100}%` }} />)}
        {avance && <i ref={cursor} aria-hidden="true" />}
      </ol>
    </div>
  );
}
