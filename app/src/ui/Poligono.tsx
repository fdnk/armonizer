import { type KeyboardEvent, type PointerEvent, type ReactNode, useEffect, useLayoutEffect, useRef, useState } from "react";
import type { Acorde } from "../core/acordes.ts";
import { type Funcion, SENTIDO } from "../core/funciones.ts";
import { Mecanismo } from "../core/mecanismo.ts";
import { type Clase, type Nombre, type Notacion, clase, texto } from "../core/notas.ts";
import { type Tonalidad, grado } from "../core/tonalidad.ts";
import { Simbolo } from "./Simbolos.tsx";

const C = 200, R_NOTA = 145, R_LED = 104, R_NOMBRE = 81, R_AFUERA = 206, R_BOTON = 31;
const punto = (i: number, r: number): [number, number] => {
  const a = ((i * 30 - 90) * Math.PI) / 180;
  return [C + r * Math.cos(a), C + r * Math.sin(a)];
};
const en = (i: number, r: number) => punto(i, r).map((v) => v.toFixed(1)).join(" ");
const DOCE = Array.from({ length: 12 }, (_, i) => i);
const ROMANOS = ["I", "II", "III", "IV", "V", "VI", "VII"];
/** Marcas del borde: una larga por nota y cinco cortas entre medio. */
const GRADUACION = Array.from({ length: 72 }, (_, i) => `M${en(i / 6, i % 6 ? 182 : 178)}L${en(i / 6, 187)}`).join("");
/** Con cuánto movimiento, en grados, un toque pasa a ser un giro. */
const UMBRAL = 5;

/** Zona que se puede apretar con varios dedos, con el mouse o con el teclado. */
function Tecla(p: { i: number; r: number; clase: string; nombre: string; datos: Record<`data-${string}`, number>; apretada: boolean; alApretar(): void; alSoltar(): void; children: ReactNode }) {
  const dedos = useRef(new Set<number>());
  const [x, y] = punto(p.i, p.r);
  const soltar = (e: PointerEvent) => { if (dedos.current.delete(e.pointerId)) p.alSoltar(); };
  const conTeclado = useRef(false);
  const soltarTeclado = () => { if (conTeclado.current) { conTeclado.current = false; p.alSoltar(); } };
  const apretarTeclado = (e: KeyboardEvent) => {
    if (e.key !== "Enter" && e.key !== " ") return;
    e.preventDefault();
    if (!e.repeat && !conTeclado.current) { conTeclado.current = true; p.alApretar(); }
  };
  return (
    <g className={p.clase} transform={`translate(${x.toFixed(1)} ${y.toFixed(1)})`} {...p.datos} role="button" tabIndex={0} aria-label={p.nombre} aria-pressed={p.apretada}
      onPointerDown={(e) => {
        if (e.button !== 0) return;
        p.alApretar(); // primero el sonido
        dedos.current.add(e.pointerId);
        e.currentTarget.setPointerCapture(e.pointerId);
      }}
      onPointerUp={soltar} onPointerCancel={soltar} onLostPointerCapture={soltar}
      onKeyDown={apretarTeclado} onKeyUp={soltarTeclado} onBlur={soltarTeclado}>
      <g className="derecho">{p.children}</g>
    </g>
  );
}

/** Un acorde que se puede tocar, con su nombre ya escrito. */
export interface Boton { acorde: Acorde; nombre: string; funcion: Funcion | null }
export interface PropsPoligono {
  tonalidad: Tonalidad;
  nombres: readonly Nombre[];
  notacion: Notacion;
  /** Los acordes de la escala, o null en modo melodía. */
  botones: readonly Boton[] | null;
  /** En menor, el quinto grado mayor: va por fuera, junto al menor. */
  extra: Boton | null;
  /** Lo que suena como armonía. */
  acorde: Acorde | null;
  sonando: ReadonlySet<Clase>;
  centro: { grande: string; chico: string };
  /** Mientras algo suena o se graba, la rueda no gira. */
  bloqueada: boolean;
  alIntentarGirar(): void;
  /** La persona giró la rueda: la nota que quedó arriba es la tónica nueva. */
  elegirTonica(c: Clase): void;
  tocarCentro(): void;
  tocarNota(c: Clase): void; soltarNota(c: Clase): void;
  tocarAcorde(a: Acorde): void;
}
/** El ángulo más cercano al actual que deja esa nota arriba. */
const angulo = (tonica: Clase, desde: number) => { const x = -tonica * 30; return x + Math.round((desde - x) / 360) * 360; };
const letra = (t: string, grande: number) => (t.length > 5 ? grande - 5 : t.length > 4 ? grande - 3.5 : t.length > 3 ? grande - 1.5 : grande);

export function Poligono(p: PropsPoligono) {
  const svg = useRef<SVGSVGElement>(null);
  const agarre = useRef<{ id: number; previo: number; total: number; desde: number; adentro: boolean; avisado: boolean } | null>(null);
  const [agarrado, setAgarrado] = useState(false);
  /** Mientras gira se ven las doce notas iguales, para saber cuál va a quedar arriba. */
  const [girando, setGirando] = useState(false);
  const [arriba, setArriba] = useState(p.tonalidad.tonica);
  const [disco] = useState(() => new Mecanismo(-p.tonalidad.tonica * 30));
  // El ángulo va directo al SVG: mover el disco no vuelve a dibujar la pantalla.
  const mostrar = () => {
    const g = disco.posicion.toFixed(2);
    svg.current!.dataset.giro = g;
    svg.current!.querySelector<SVGGElement>(".disco")!.style.transform = `rotate(${g}deg)`;
    for (const e of svg.current!.querySelectorAll<SVGGElement>(".derecho")) e.style.transform = `rotate(${-g}deg)`;
  };
  useLayoutEffect(mostrar); // lo recién dibujado aparece con el ángulo actual
  useEffect(() => {
    if (agarrado) return;
    disco.destino = angulo(p.tonalidad.tonica, disco.posicion);
    setArriba(p.tonalidad.tonica);
    if (matchMedia("(prefers-reduced-motion: reduce)").matches) disco.llevar(disco.destino);
    mostrar();
    setGirando(!disco.quieto);
    if (disco.quieto) return;
    let id = 0, previo: number | null = null;
    const paso = (ahora: number) => {
      // En un equipo lento se saltean cuadros, pero no el recorrido.
      disco.avanzar(Math.min(34, previo === null ? 16 : ahora - previo)); previo = ahora;
      mostrar();
      if (disco.quieto) setGirando(false); else id = requestAnimationFrame(paso);
    };
    id = requestAnimationFrame(paso);
    return () => cancelAnimationFrame(id);
  }, [disco, p.tonalidad.tonica, agarrado]);
  const alrededor = (e: PointerEvent<SVGSVGElement>) => {
    const r = e.currentTarget.querySelector(".cuerpo")!.getBoundingClientRect(), x = e.clientX - r.x - r.width / 2, y = e.clientY - r.y - r.height / 2;
    const d = Math.hypot(x, y) / r.width;
    return { grados: (Math.atan2(y, x) * 180) / Math.PI, lejos: d > 0.05, adentro: d < 0.2 };
  };
  const agarrar = (e: PointerEvent<SVGSVGElement>) => {
    if (e.button !== 0 || agarre.current || (e.target as Element).closest("[role=button]")) return;
    const { grados, adentro } = alrededor(e);
    agarre.current = { id: e.pointerId, previo: grados, total: 0, desde: disco.posicion, adentro, avisado: false };
    e.currentTarget.setPointerCapture(e.pointerId);
  };
  const arrastrar = (e: PointerEvent<SVGSVGElement>) => {
    const a = agarre.current;
    if (!a || a.id !== e.pointerId) return;
    const { grados, lejos } = alrededor(e), paso = ((grados - a.previo + 540) % 360) - 180;
    a.previo = grados;
    if (!lejos) return; // muy cerca del centro el ángulo salta
    a.total += paso;
    if (!agarrado && Math.abs(a.total) < UMBRAL) return;
    if (p.bloqueada) { if (!a.avisado) { a.avisado = true; p.alIntentarGirar(); } return; }
    if (!agarrado) { setAgarrado(true); setGirando(true); }
    disco.llevar(a.desde + a.total);
    setArriba(clase(-Math.round(disco.posicion / 30)));
    mostrar();
  };
  const largar = (e: PointerEvent, cancelado = false) => {
    const a = agarre.current;
    if (a?.id !== e.pointerId) return;
    agarre.current = null;
    if (agarrado) { setAgarrado(false); p.elegirTonica(clase(-Math.round(disco.posicion / 30))); }
    else if (a.adentro && !a.avisado && !cancelado) p.tocarCentro();
  };
  const papelDe = (c: Clase) => p.acorde?.notas.find((n) => n.clase === c);
  const boton = (b: Boton, i: number, afuera: boolean) => {
    const activo = p.acorde?.raiz === b.acorde.raiz && p.acorde.calidad === b.acorde.calidad, r = afuera ? 27 : R_BOTON;
    return (
      <Tecla key={afuera ? "extra" : `a${i}`} i={i} datos={afuera ? { "data-extra": i } : { "data-acorde": i }} r={afuera ? R_AFUERA : R_NOTA} apretada={activo}
        nombre={[`Acorde de ${texto(b.acorde.notas[0]!.nombre, p.notacion)} ${b.acorde.calidad}`, `grado ${ROMANOS[b.acorde.grado! - 1]}`, b.funcion && SENTIDO[b.funcion].nombre].filter(Boolean).join(", ")}
        clase={["acorde", afuera && "afuera", activo && "activo"].filter(Boolean).join(" ")}
        alApretar={() => p.tocarAcorde(b.acorde)} alSoltar={() => {}}>
        <g className="ficha">
          <circle className="cara" r={r} />
          <text y={b.funcion ? -2 : 6} style={{ fontSize: letra(b.nombre, afuera ? 16.5 : 18.5) }}>{b.nombre}</text>
          {b.funcion && <Simbolo de={b.funcion} lado={afuera ? 17 : 19} y={afuera ? 12.5 : 14} />}
        </g>
      </Tecla>
    );
  };
  const centro = girando ? { grande: texto(p.nombres[arriba]!, p.notacion), chico: agarrado ? "soltá para elegir" : "" } : p.centro;
  return (
    <svg ref={svg} className={["poligono", agarrado && "agarrado", girando && "girando", p.bloqueada && "bloqueada"].filter(Boolean).join(" ")} viewBox="0 -32 400 440" role="group" aria-label={p.botones ? "Los acordes de la escala" : "Las doce notas"}
      onPointerDown={agarrar} onPointerMove={arrastrar} onPointerUp={largar} onPointerCancel={(e) => largar(e, true)} onLostPointerCapture={(e) => { if (e.target === e.currentTarget) largar(e, true); }}>
      <circle className="cuerpo" cx={C} cy={C} r={189} />
      <g className="disco">
        <path className="graduacion" d={GRADUACION} />
        <polygon className="figura" points={DOCE.map((i) => en(i, R_NOTA)).join(" ")} />
        {DOCE.map((c) => {
          const nota = papelDe(c), nombre = texto(nota?.nombre ?? p.nombres[c]!, p.notacion);
          return (
            <g key={`l${c}`} className={`led ${nota?.papel ?? ""}`} data-led={c} aria-hidden="true">
              <circle className="halo" cx={punto(c, R_LED)[0]} cy={punto(c, R_LED)[1]} r={13} /><circle className="luz" cx={punto(c, R_LED)[0]} cy={punto(c, R_LED)[1]} r={nota ? 7 : 5} />
              <g transform={`translate(${en(c, R_NOMBRE)})`}><g className="derecho"><text y={4.5}>{nombre}</text></g></g>
            </g>
          );
        })}
        {girando ? DOCE.map((c) => (
          <g key={`g${c}`} className={`paso ${c === arriba ? "elegida" : ""}`} transform={`translate(${en(c, R_NOTA)})`}><g className="derecho"><circle className="cara" r={R_BOTON} /><text y={7}>{texto(p.nombres[c]!, p.notacion)}</text></g></g>
        )) : p.botones ? <>{p.botones.map((b) => boton(b, b.acorde.raiz, false))}{p.extra && boton(p.extra, p.extra.acorde.raiz, true)}</>
        : DOCE.map((c) => {
          const g = grado(p.tonalidad, c), nombre = texto(p.nombres[c]!, p.notacion), nota = papelDe(c);
          return (
            <Tecla key={c} i={c} datos={{ "data-nota": c }} r={R_NOTA} nombre={[nombre, g ? `grado ${ROMANOS[g - 1]}` : "fuera de la escala", nota && `${nota.papel} del acorde`].filter(Boolean).join(", ")} apretada={p.sonando.has(c)}
              clase={["nota", g ? "propia" : "ajena", p.sonando.has(c) && "suena"].filter(Boolean).join(" ")}
              alApretar={() => p.tocarNota(c)} alSoltar={() => p.soltarNota(c)}>
              <g className="ficha"><circle className="cara" r={R_BOTON} /><text y={7} style={{ fontSize: letra(nombre, 20) }}>{nombre}</text></g>
            </Tecla>
          );
        })}
      </g>
      <path className="flecha" d={`M${en(4.15, 199)}A199 199 0 0 1 ${en(4.9, 199)}M${en(4.33, 205)}L${en(4.15, 199)}L${en(4.3, 191)}M${en(4.72, 205)}L${en(4.9, 199)}L${en(4.75, 191)}`} />
      <g className="cartel" aria-hidden="true"><path d="M147 -31h106a9 9 0 0 1 9 9v13a9 9 0 0 1-9 9H215L200 20 185 0h-38a9 9 0 0 1-9-9v-13a9 9 0 0 1 9-9z" /><text x={C} y={-9.500}>Tónica</text></g>
      <g className="centro" aria-hidden="true">
        <text y={centro.chico ? 201 : 212} x={C} style={{ fontSize: centro.grande.length > 5 ? 27 : centro.grande.length > 4 ? 31 : 40 }}>{centro.grande}</text>
        <text y={225} x={C} className="chico">{centro.chico}</text>
      </g>
    </svg>
  );
}
