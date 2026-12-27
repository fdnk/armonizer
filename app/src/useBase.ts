import { useCallback, useEffect, useRef, useState } from "react";
import { INTENSIDAD, type Interprete } from "./audio/Interprete.ts";
import { Reproductor } from "./audio/Reproductor.ts";
import type { Instrumento, Motor } from "./audio/motor.ts";
import type { Acorde } from "./core/acordes.ts";
import { EJEMPLOS, type EventoAcorde, Grabadora, type Progresion, sanearProgresiones } from "./core/progresion.ts";
import type { Tonalidad } from "./core/tonalidad.ts";

/** Una progresión con el instrumento con que se grabó. */
export type Base = Progresion & { instrumento: Instrumento };
export const ID_EJEMPLO = "ejemplo";
const CLAVE = "armonizer.bases";

// Son pocos datos: alcanza con localStorage, sin sumar IndexedDB.
function leer(): Base[] {
  try {
    return sanearProgresiones(JSON.parse(localStorage.getItem(CLAVE) ?? "[]"))
      .map((p) => ({ ...p, instrumento: ["piano", "organo", "pad", "lead"].includes((p as Base).instrumento) ? (p as Base).instrumento : "pad" }));
  } catch { return []; }
}

export function useBase(motor: Motor, interprete: Interprete, tonalidad: Tonalidad, instrumento: Instrumento) {
  const [bases, setBases] = useState(leer);
  const [elegida, setElegida] = useState<string>(() => leer()[0]?.id ?? ID_EJEMPLO);
  const [borrada, setBorrada] = useState<{ base: Base; lugar: number } | null>(null);
  const [repetir, setRepetir] = useState(true);
  const [grabando, setGrabando] = useState(false);
  const [parcial, setParcial] = useState<readonly EventoAcorde[]>([]);
  const [sonido, setSonido] = useState<{ indice: number; acorde: Acorde | null } | null>(null);
  const [falla, setFalla] = useState(false);
  const grabadora = useRef<{ g: Grabadora; tonalidad: Tonalidad } | null>(null);
  const [reproductor] = useState(() => new Reproductor(interprete));

  useEffect(() => { reproductor.alCambiar = (indice, acorde) => setSonido(indice === null ? null : { indice, acorde }); }, [reproductor]);
  useEffect(() => { reproductor.repetir = repetir; }, [reproductor, repetir]);
  useEffect(() => reproductor.transponer(tonalidad), [reproductor, tonalidad]);

  // El acorde que se está grabando crece a la vista.
  useEffect(() => {
    if (!grabando) return;
    const id = setInterval(() => { const g = grabadora.current?.g; if (g) setParcial(g.parcial(performance.now())); }, 200);
    return () => clearInterval(id);
  }, [grabando]);

  // El ejemplo sigue al modo elegido: en una tonalidad menor propone acordes de esa escala.
  const ejemplo: Base = { ...EJEMPLOS.find((e) => e.tonalidad.modo === tonalidad.modo)!, id: ID_EJEMPLO, instrumento: "pad" };
  const actual = bases.find((b) => b.id === elegida) ?? ejemplo;

  const guardar = (b: Base[]) => {
    setBases(b);
    try { localStorage.setItem(CLAVE, JSON.stringify(b)); setFalla(false); } catch { setFalla(true); }
  };
  const tocar = (b: Base, t: Tonalidad, desde?: number) => {
    void motor.elegirInstrumento(b.instrumento, "base").catch(() => {});
    reproductor.iniciar(b, t, desde);
  };
  const terminar = useCallback((seguir: boolean, momento = performance.now()) => {
    const en = grabadora.current;
    if (!en) return;
    grabadora.current = null;
    const p = en.g.terminar(momento, `b${Date.now()}`);
    interprete.sonarAcorde([]);
    setGrabando(false); setParcial([]);
    if (!p) return;
    const b: Base = { ...p, instrumento };
    guardar([b, ...leer()]); setElegida(b.id); setBorrada(null);
    if (seguir) tocar(b, en.tonalidad, momento);
  }, [interprete, instrumento, reproductor]);

  return {
    bases, ejemplo, actual, borrada, repetir, setRepetir, grabando, parcial, sonido, falla, avance: () => reproductor.avance,
    alternar: () => { if (reproductor.sonando) reproductor.parar(); else tocar(actual, tonalidad); },
    parar: useCallback(() => reproductor.parar(), [reproductor]),
    grabar: () => {
      reproductor.parar(); interprete.sonarAcorde([]);
      grabadora.current = { g: new Grabadora(tonalidad), tonalidad };
      setParcial([]); setGrabando(true);
    },
    terminar,
    /** La persona tocó o soltó un acorde. */
    anotar: (a: Acorde | null) => {
      const g = grabadora.current?.g;
      if (!g) return;
      const ahora = performance.now();
      if (a) g.tocar(a.raiz, a.calidad, INTENSIDAD.armonia, ahora); else g.soltar(ahora);
      setParcial(g.parcial(ahora));
    },
    elegir: (b: Base) => { reproductor.parar(); setElegida(b.id); },
    borrar: (b: Base) => {
      if (b.id === actual.id) reproductor.parar();
      setBorrada({ base: b, lugar: bases.indexOf(b) }); guardar(bases.filter((x) => x !== b));
    },
    deshacer: () => { if (borrada) { guardar([...bases.slice(0, borrada.lugar), borrada.base, ...bases.slice(borrada.lugar)]); setBorrada(null); } },
  };
}
