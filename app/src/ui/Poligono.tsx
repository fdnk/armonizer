import { type KeyboardEvent, type PointerEvent, type ReactNode, useEffect, useLayoutEffect, useRef, useState } from "react";
import { type Acorde, type Papel, SIMBOLO } from "../core/acordes.ts";
import { Mecanismo } from "../core/mecanismo.ts";
import { type Clase, type Nombre, type Notacion, texto } from "../core/notas.ts";
import { type Tonalidad, distancias, grado } from "../core/tonalidad.ts";

const C = 200, R_NOTA = 155, R_ACORDE = 99;
const punto = (i: number, r: number): [number, number] => {
  const a = ((i * 30 - 90) * Math.PI) / 180;
  return [C + r * Math.cos(a), C + r * Math.sin(a)];
};
const trazo = (is: readonly number[], r: number): string => is.map((i) => punto(i, r).map((v) => v.toFixed(1)).join(",")).join(" ");
const DOCE = Array.from({ length: 12 }, (_, i) => i);
const ROMANOS = ["I", "II", "III", "IV", "V", "VI", "VII"];
/** Marcas del borde, como en un instrumento de medición: una larga por nota y cinco cortas entre medio. */
const GRADUACION = Array.from({ length: 72 }, (_, i) => { const p = (r: number) => punto(i / 6, r).map((v) => v.toFixed(1)).join(" "); return `M${p(i % 6 ? 191 : 188)}L${p(195)}`; }).join("");
const MARCA: Record<Papel, string> = { fundamental: "F", tercera: "3ª", quinta: "5ª" };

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

export interface PropsPoligono {
  tonalidad: Tonalidad;
  /** Pasos que giró el disco entero, con sus notas. Es solo el punto de vista: no transpone. */
  vuelta: number;
  /** Semitonos transpuestos, sin reducir: la figura se corre sobre las notas hacia el lado pedido. */
  giro: number;
  /** Tonalidad elegida, antes de girar. Al cambiarla, la figura se redibuja sin animación. */
  base: Tonalidad;
  nombres: readonly Nombre[];
  notacion: Notacion;
  /** null en modo melodía. */
  acordes: readonly Acorde[] | null;
  acorde: Acorde | null;
  sonando: ReadonlySet<Clase>;
  centro: { grande: string; chico: string };
  girar(pasos: number): void;
  tocarNota(c: Clase): void; soltarNota(c: Clase): void;
  tocarAcorde(c: Clase): void; soltarAcorde(c: Clase): void;
}

export function Poligono(p: PropsPoligono) {
  const svg = useRef<SVGSVGElement>(null);
  const agarre = useRef<{ id: number; previo: number; total: number; desde: number } | null>(null);
  const [agarrado, setAgarrado] = useState(false);
  const [disco] = useState(() => new Mecanismo(p.vuelta * 30));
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
    disco.destino = p.vuelta * 30;
    if (matchMedia("(prefers-reduced-motion: reduce)").matches) disco.llevar(disco.destino);
    mostrar();
    let id = 0, previo: number | null = null;
    const paso = (ahora: number) => {
      // En un equipo lento se saltean cuadros, pero no el recorrido.
      disco.avanzar(Math.min(34, previo === null ? 16 : ahora - previo)); previo = ahora;
      mostrar();
      if (!disco.quieto) id = requestAnimationFrame(paso);
    };
    if (!disco.quieto) id = requestAnimationFrame(paso);
    return () => cancelAnimationFrame(id);
  }, [disco, p.vuelta, agarrado]);
  const alrededor = (e: PointerEvent<SVGSVGElement>) => {
    const r = e.currentTarget.getBoundingClientRect(), x = e.clientX - r.x - r.width / 2, y = e.clientY - r.y - r.height / 2;
    return { grados: (Math.atan2(y, x) * 180) / Math.PI, lejos: Math.hypot(x, y) > 16 };
  };
  const agarrar = (e: PointerEvent<SVGSVGElement>) => {
    if (e.button !== 0 || agarre.current || (e.target as Element).closest("[role=button]")) return;
    agarre.current = { id: e.pointerId, previo: alrededor(e).grados, total: 0, desde: disco.posicion };
    e.currentTarget.setPointerCapture(e.pointerId);
    setAgarrado(true);
  };
  const arrastrar = (e: PointerEvent<SVGSVGElement>) => {
    const a = agarre.current;
    if (!a || a.id !== e.pointerId) return;
    const { grados, lejos } = alrededor(e), paso = ((grados - a.previo + 540) % 360) - 180;
    a.previo = grados;
    if (!lejos) return; // muy cerca del centro el ángulo salta
    a.total += paso;
    disco.llevar(a.desde + a.total);
    mostrar();
  };
  const largar = (e: PointerEvent) => {
    if (agarre.current?.id !== e.pointerId) return;
    agarre.current = null;
    setAgarrado(false);
    p.girar(Math.round(disco.posicion / 30) - p.vuelta); // calza en la nota más cercana
  };
  const grande = p.acordes ? 27 : 30;
  return (
    <svg ref={svg} className={agarrado ? "poligono agarrado" : "poligono"} viewBox="0 0 400 400" role="group" aria-label="Las doce notas"
      onPointerDown={agarrar} onPointerMove={arrastrar} onPointerUp={largar} onPointerCancel={largar} onLostPointerCapture={(e) => { if (e.target === e.currentTarget) largar(e); }}>
      <circle className="cuerpo" cx={C} cy={C} r={197} />
      <circle className="agarre" cx={C} cy={C} r={197} />
      <g className="disco">
      <path className="graduacion" d={GRADUACION} />
      <polygon className="cromatico" points={trazo(DOCE, R_NOTA)} />
      <g key={`${p.base.tonica}${p.base.modo}`} className="figura" style={{ transform: `rotate(${(p.base.tonica + p.giro) * 30}deg)` }}>
        <polygon points={trazo(distancias(p.tonalidad.modo), R_NOTA)} />
      </g>
      {p.acorde && <polygon key={p.acorde.raiz + p.acorde.calidad} className="triada" points={trazo(p.acorde.notas.map((n) => n.clase), R_NOTA)} />}
      {DOCE.map((c) => {
        const g = grado(p.tonalidad, c), delAcorde = p.acorde?.notas.find((n) => n.clase === c);
        const nombre = texto(delAcorde?.nombre ?? p.nombres[c]!, p.notacion);
        const papel = delAcorde?.papel;
        const descripcion = [nombre, g ? `grado ${ROMANOS[g - 1]}` : "fuera de la escala", papel && `${papel} del acorde`].filter(Boolean).join(", ");
        return (
          <Tecla key={c} i={c} datos={{ "data-nota": c }} r={R_NOTA} nombre={descripcion} apretada={p.sonando.has(c)}
            clase={["nota", g ? "propia" : "ajena", papel, g === 1 && "tonica", p.sonando.has(c) && "suena"].filter(Boolean).join(" ")}
            alApretar={() => p.tocarNota(c)} alSoltar={() => p.soltarNota(c)}>
            <g className="ficha">
              <circle className="onda" r={grande + 4} />
              <circle className="cara" r={grande} />
              <text y={g ? 3 : 7} className="nombre" style={{ fontSize: nombre.length > 4 ? 14 : nombre.length > 3 ? 17 : 20 }}>{nombre}</text>
              {g && <text y={18} className="grado">{ROMANOS[g - 1]}</text>}
              {papel && <g className="marca" transform={`translate(${grande * 0.72} ${-grande * 0.72})`}><circle r={11} /><text y={4}>{MARCA[papel]}</text></g>}
            </g>
          </Tecla>
        );
      })}
      {p.acordes?.map((a) => {
        const activo = p.acorde?.raiz === a.raiz;
        return (
          <Tecla key={`a${a.raiz}`} i={a.raiz} datos={{ "data-acorde": a.raiz }} r={R_ACORDE} apretada={activo}
            nombre={`Acorde de ${texto(a.notas[0]!.nombre, p.notacion)} ${a.calidad}${a.grado ? "" : ", fuera de la escala"}`}
            clase={["acorde", a.grado ? "propio" : "ajeno", activo && "activo"].filter(Boolean).join(" ")}
            alApretar={() => p.tocarAcorde(a.raiz)} alSoltar={() => p.soltarAcorde(a.raiz)}>
            <circle className="zona" r={25} /><circle className="cara" r={21.5} />
            <text y={a.calidad === "disminuido" ? 14 : 9}>{SIMBOLO[a.calidad]}</text>
          </Tecla>
        );
      })}
      </g>
      <path className="indice" d="M193 0h14l-7 11z" />
      <g className="centro" aria-hidden="true">
        <text y={p.centro.chico ? 196 : 208} x={C} style={{ fontSize: p.centro.grande.length > 6 ? 27 : p.centro.grande.length > 4 ? 33 : 42 }}>{p.centro.grande}</text>
        <text y={222} x={C} className="chico">{p.centro.chico}</text>
      </g>
    </svg>
  );
}
