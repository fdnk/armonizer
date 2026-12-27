import { useCallback, useEffect, useRef, useState } from "react";
import { INTENSIDAD, type Interprete } from "./audio/Interprete.ts";
import type { AjustesMetronomo, Metronomo } from "./audio/Metronomo.ts";
import { Reproductor } from "./audio/Reproductor.ts";
import type { Instrumento, Motor } from "./audio/motor.ts";
import type { Acorde } from "./core/acordes.ts";
import { EJEMPLOS, type EventoAcorde, Grabadora, type Progresion, sanearProgresiones } from "./core/progresion.ts";
import { compas, compasesAlCerrar, periodo } from "./core/pulso.ts";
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

export function useBase(motor: Motor, interprete: Interprete, tonalidad: Tonalidad, instrumento: Instrumento,
  metronomo: Metronomo, ajustarMetronomo: (c: Partial<AjustesMetronomo>) => void) {
  const [bases, setBases] = useState(leer);
  const [elegida, setElegida] = useState<string>(() => leer()[0]?.id ?? ID_EJEMPLO);
  const [borrada, setBorrada] = useState<{ base: Base; lugar: number } | null>(null);
  const [repetir, setRepetir] = useState(true);
  const [grabando, setGrabando] = useState(false);
  const [parcial, setParcial] = useState<readonly EventoAcorde[]>([]);
  const [sonido, setSonido] = useState<{ indice: number; acorde: Acorde | null } | null>(null);
  const [falla, setFalla] = useState(false);
  /** Cuenta previa: el tiempo que suena, desde 1. */
  const [cuenta, setCuenta] = useState<number | null>(null);
  /** Ya se tocó Terminar y falta llegar al final del compás. */
  const [cerrando, setCerrando] = useState(false);
  const grabadora = useRef<{ g: Grabadora; tonalidad: Tonalidad; cero: number | null } | null>(null);
  const esperas = useRef<ReturnType<typeof setTimeout>[]>([]);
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
    const momento = desde ?? performance.now();
    if (b.pulso && b.pulso.tiempos !== metronomo.ajustes.tiempos) ajustarMetronomo({ tiempos: b.pulso.tiempos });
    reproductor.iniciar(b, t, momento, b.pulso ? metronomo.ajustes.bpm / b.pulso.bpm : 1);
    if (b.pulso) metronomo.alinear(momento);
  };
  const terminar = useCallback((seguir: boolean, momento = performance.now()) => {
    const en = grabadora.current;
    if (!en) return;
    grabadora.current = null;
    esperas.current.forEach(clearTimeout); esperas.current = [];
    setCuenta(null); setCerrando(false);
    const p = en.g.terminar(momento, `b${Date.now()}`);
    interprete.sonarAcorde([]);
    setGrabando(false); setParcial([]);
    if (!p) return;
    const b: Base = { ...p, instrumento };
    guardar([b, ...leer()]); setElegida(b.id); setBorrada(null);
    if (seguir) tocar(b, en.tonalidad, momento);
  }, [interprete, instrumento, reproductor, metronomo, ajustarMetronomo]);

  return {
    bases, ejemplo, actual, borrada, repetir, setRepetir, grabando, cuenta, cerrando, parcial, sonido, falla, avance: () => reproductor.avance,
    alternar: () => { if (reproductor.sonando) reproductor.parar(); else tocar(actual, tonalidad); },
    parar: useCallback(() => reproductor.parar(), [reproductor]),
    grabar: () => {
      reproductor.parar(); interprete.sonarAcorde([]);
      let cero: number | null = null;
      if (metronomo.activo) {
        // Un compás de cuenta, y se graba desde el siguiente.
        const { bpm, tiempos } = metronomo.ajustes, inicio = metronomo.iniciar(), falta = inicio - performance.now();
        cero = inicio + compas({ bpm, tiempos });
        for (let i = 0; i <= tiempos; i++) esperas.current.push(setTimeout(() => setCuenta(i < tiempos ? i + 1 : null), falta + i * periodo(bpm)));
        grabadora.current = { g: new Grabadora(tonalidad, { cero, pulso: { bpm, tiempos } }), tonalidad, cero };
      } else grabadora.current = { g: new Grabadora(tonalidad), tonalidad, cero };
      setParcial([]); setGrabando(true);
    },
    terminar,
    /** Con metrónomo, la vuelta se cierra al final del compás; sin él, en el momento. */
    cerrar: (momento: number) => {
      const en = grabadora.current;
      if (!en) return;
      if (en.cero === null || !en.g.parcial(momento).length) { terminar(true, momento); return; }
      const p = metronomo.ajustes, fin = en.cero + compasesAlCerrar(momento - en.cero, p) * compas(p);
      if (fin <= performance.now()) { terminar(true, fin); return; }
      setCerrando(true);
      esperas.current.push(setTimeout(() => terminar(true, fin), fin - performance.now()));
    },
    /** Momento en que empezó la vuelta que suena, si tiene pulso propio. */
    inicioConPulso: () => (reproductor.sonando && actual.pulso ? reproductor.inicio : null),
    acelerar: (bpm: number) => {
      if (!reproductor.sonando || !actual.pulso) return;
      reproductor.acelerar(bpm / actual.pulso.bpm);
      metronomo.alinear(reproductor.inicio);
    },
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
