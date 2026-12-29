import { type KeyboardEvent, type PointerEvent, useEffect, useMemo, useRef, useState } from "react";
import type { Acorde } from "../core/acordes.ts";
import { type Nombre, type Notacion, texto } from "../core/notas.ts";
import { type TeclaPiano, filas, teclaEn } from "../core/teclado.ts";
import type { Tonalidad } from "../core/tonalidad.ts";
import { ROMANOS } from "./Grado.tsx";

export interface PropsPiano {
  tonalidad: Tonalidad;
  nombres: readonly Nombre[];
  notacion: Notacion;
  /** Lo que suena como armonía. */
  acorde: Acorde | null;
  sonando: ReadonlySet<number>;
  tocar(midi: number): void;
  soltar(midi: number): void;
}
const APAISADO = "(min-aspect-ratio: 1/1)";

/** Dos octavas de piano. Cada tecla es su nota real; las de afuera de la escala van en gris y también suenan. */
export function Piano(p: PropsPiano) {
  const [apaisado, setApaisado] = useState(() => matchMedia(APAISADO).matches);
  useEffect(() => {
    const m = matchMedia(APAISADO), f = () => setApaisado(m.matches);
    m.addEventListener("change", f);
    return () => m.removeEventListener("change", f);
  }, []);
  const teclado = useMemo(() => filas(p.tonalidad, apaisado), [p.tonalidad, apaisado]);
  const caja = useRef<HTMLDivElement>(null);
  /** Qué nota tiene cada dedo; el teclado de la computadora cuenta como uno más. */
  const dedos = useRef(new Map<number | string, number | null>());
  const soltar = useRef(p.soltar); soltar.current = p.soltar;
  useEffect(() => () => { for (const m of dedos.current.values()) if (m !== null) soltar.current(m); dedos.current.clear(); }, []);

  const debajo = (e: PointerEvent): number | null => {
    const partes = [...caja.current!.children].map((f) => f.getBoundingClientRect());
    const i = partes.findIndex((r) => e.clientY >= r.top && e.clientY <= r.bottom);
    if (i < 0) return null;
    const r = partes[i]!, blancas = teclado[i]!.filter((k) => !k.negra).length;
    return teclaEn(teclado[i]!, ((e.clientX - r.left) / r.width) * blancas, (e.clientY - r.top) / r.height)?.midi ?? null;
  };
  const poner = (dedo: number | string, midi: number | null) => {
    const previa = dedos.current.get(dedo) ?? null;
    if (previa === midi) return;
    if (midi !== null) p.tocar(midi); // primero el sonido
    if (previa !== null) p.soltar(previa);
    dedos.current.set(dedo, midi);
  };
  const levantar = (dedo: number | string) => { poner(dedo, null); dedos.current.delete(dedo); };
  const alTeclear = (e: KeyboardEvent, midi: number) => {
    if (e.key !== "Enter" && e.key !== " ") return;
    e.preventDefault();
    if (!e.repeat) poner("tecla", midi);
  };
  const tecla = (k: TeclaPiano, blancas: number) => {
    const nota = p.acorde?.notas.find((n) => n.clase === k.clase), nombre = texto(nota?.nombre ?? p.nombres[k.clase]!, p.notacion);
    return (
      <div key={k.midi} role="button" tabIndex={0} data-midi={k.midi} aria-pressed={p.sonando.has(k.midi)}
        aria-label={[nombre, k.grado ? `grado ${ROMANOS[k.grado - 1]}` : "fuera de la escala", nota && `${nota.papel} del acorde`].filter(Boolean).join(", ")}
        className={["tecla", k.negra ? "negra" : "blanca", k.grado ? "propia" : "ajena", k.grado === 1 && "tonica", nota?.papel, p.sonando.has(k.midi) && "suena"].filter(Boolean).join(" ")}
        style={{ left: `${(k.x / blancas) * 100}%`, width: `${(k.ancho / blancas) * 100}%`, height: `${k.alto * 100}%` }}
        onKeyDown={(e) => alTeclear(e, k.midi)} onKeyUp={() => levantar("tecla")} onBlur={() => levantar("tecla")}>
        {(k.grado || nota) && <><b>{k.grado ? ROMANOS[k.grado - 1] : ""}</b><span>{nombre}</span></>}
      </div>
    );
  };
  return (
    <div ref={caja} className="piano" role="group" aria-label="Piano"
      onPointerDown={(e) => { if (e.button !== 0) return; poner(e.pointerId, debajo(e)); e.currentTarget.setPointerCapture(e.pointerId); }}
      onPointerMove={(e) => { if (dedos.current.has(e.pointerId)) poner(e.pointerId, debajo(e)); }}
      onPointerUp={(e) => levantar(e.pointerId)} onPointerCancel={(e) => levantar(e.pointerId)} onLostPointerCapture={(e) => levantar(e.pointerId)}>
      {teclado.map((f, i) => <div key={i} className="fila">{f.map((k) => tecla(k, apaisado ? 15 : 8))}</div>)}
    </div>
  );
}
