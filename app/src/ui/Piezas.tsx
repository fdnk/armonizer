import { type ReactNode, useEffect, useRef } from "react";
import type { Instrumento } from "../audio/motor.ts";

/** Elección entre pocas opciones, siempre a la vista. */
export function Opciones<T extends string>(p: { titulo: string; valor: T; opciones: readonly { valor: T; texto: ReactNode; nombre?: string }[]; alElegir(v: T): void; clase?: string }) {
  return (
    <div className={`opciones ${p.clase ?? ""}`} role="group" aria-label={p.titulo}>
      {p.opciones.map((o) => (
        <button key={o.valor} type="button" aria-pressed={o.valor === p.valor} aria-label={o.nombre} onClick={() => p.alElegir(o.valor)}>{o.texto}</button>
      ))}
    </div>
  );
}

/** Panel que sube desde abajo. <dialog> ya resuelve el foco y la tecla Escape. */
export function Hoja(p: { titulo: string; abierta: boolean; alCerrar(): void; children: ReactNode }) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const d = ref.current!;
    if (p.abierta && !d.open) d.showModal();
    if (!p.abierta && d.open) d.close();
  }, [p.abierta]);
  return (
    <dialog ref={ref} className="hoja" aria-label={p.titulo} onClose={p.alCerrar} onClick={(e) => { if (e.target === e.currentTarget) p.alCerrar(); }}>
      <div className="hoja-cuerpo">
        <header><h2>{p.titulo}</h2><button type="button" className="redondo" aria-label="Cerrar" onClick={p.alCerrar}><Icono d="M6 6l12 12M18 6L6 18" /></button></header>
        {p.children}
      </div>
    </dialog>
  );
}

export const Icono = ({ d }: { d: string }) => (
  <svg className="icono" viewBox="0 0 24 24" aria-hidden="true"><path d={d} /></svg>
);
export const DIBUJOS: Record<Instrumento | "ajustes" | "volumen" | "abajo" | "metronomo" | "arriba" | "tocar" | "parar" | "repetir" | "lista" | "borrar", string> = {
  piano: "M4 5h16v14H4zM9.3 5v8M14.7 5v8M9.3 13v6M14.7 13v6",
  organo: "M5 20V9M9.7 20V4M14.3 20V7M19 20V11M3 20h18",
  pad: "M3 15c3-8 6-8 9-3s6 5 9-3M3 20c3-4 6-4 9-1.500s6 2.5 9-1.5",
  lead: "M3 17l5-10v10l5-10v10l5-10v10h3",
  ajustes: "M4 7h9M17 7h3M4 17h3M11 17h9M15 4.500v5M9 14.500v5",
  volumen: "M4 10v4h3l5 4V6L7 10zM16 9c1.5 1.8 1.5 4.2 0 6M18.5 6.500c3 3.2 3 7.8 0 11",
  metronomo: "M9 3.5h6L19 20.500H5zM6.300 15h11.400M12 15l5.500-9",
  arriba: "M12 19V9M7.500 13L12 8.500l4.500 4.500M6 4.500h12",
  tocar: "M8 5.5v13l10.5-6.5z",
  parar: "M7 7h10v10H7z",
  repetir: "M17 3l3 3-3 3M4 11V9.5A3.5 3.5 0 017.5 6H20M7 21l-3-3 3-3M20 13v1.500a3.5 3.5 0 01-3.5 3.500H4",
  lista: "M4 6h16M4 12h16M4 18h10",
  borrar: "M4 7h16M9 7V4h6v3M6.5 7l1 13h9l1-13",
  abajo: "M6 9.500l6 6 6-6",
};

/** La marca: el polígono de doce lados con una tríada mayor adentro. */
export function Marca() {
  const v = (is: number[], r: number) => is.map((i) => { const a = (i * 30 - 90) * Math.PI / 180; return `${(32 + r * Math.cos(a)).toFixed(1)},${(32 + r * Math.sin(a)).toFixed(1)}`; }).join(" ");
  return <svg className="marca-app" viewBox="0 0 64 64" aria-hidden="true"><polygon className="m1" points={v([0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11], 29)} /><polygon className="m2" points={v([0, 4, 7], 29)} /></svg>;
}
