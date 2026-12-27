import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { Interprete } from "./audio/Interprete.ts";
import { hayMotorNativo } from "./audio/MotorNativo.ts";
import { type AjustesMetronomo, Metronomo } from "./audio/Metronomo.ts";
import type { EstadoAudio, Instrumento, Motor } from "./audio/motor.ts";
import { type Acorde, SIMBOLO, acordeSobre, armonizar, midiAcorde } from "./core/acordes.ts";
import { type Clase, clase, texto } from "./core/notas.ts";
import { type Modo, type Tonalidad, grado, midiMelodia, nombreTonica, nombres, transponer } from "./core/tonalidad.ts";
import { LARGOS, compas } from "./core/pulso.ts";
import { type EventoAcorde, acordeDeEvento } from "./core/progresion.ts";
import { type Preferencias, guardar, leer } from "./preferencias.ts";
import { DIBUJOS, Hoja, Icono, Marca, Opciones } from "./ui/Piezas.tsx";
import { PanelMetronomo } from "./ui/PanelMetronomo.tsx";
import { Pulsos } from "./ui/Pulsos.tsx";
import { Poligono } from "./ui/Poligono.tsx";
import { Tira } from "./ui/Tira.tsx";
import { type Base, ID_EJEMPLO, useBase } from "./useBase.ts";

const INSTRUMENTOS: { valor: Instrumento; nombre: string }[] = [
  { valor: "piano", nombre: "Piano" }, { valor: "organo", nombre: "Órgano" }, { valor: "pad", nombre: "Pad" }, { valor: "lead", nombre: "Lead" },
];
const ESTADO: Record<EstadoAudio, string> = {
  "no-inicializado": "Sonido apagado", cargando: "Cargando sonido", listo: "Sonido listo", pausado: "Sonido en pausa", error: "Sin sonido",
};
const ORDINAL = ["primera", "segunda", "tercera", "cuarta", "quinta", "sexta", "séptima"];
const ROMANOS = ["I", "II", "III", "IV", "V", "VI", "VII"];
const signo = (n: number) => (n > 0 ? `+${n}` : n < 0 ? `−${-n}` : "0");

type Aviso = { tipo: "inicio" } | { tipo: "nota"; clase: Clase } | { tipo: "acorde"; acorde: Acorde } | { tipo: "vista" } | { tipo: "giro"; de: Tonalidad; semitonos: number };

export function App({ motor, interprete }: { motor: Motor; interprete: Interprete }) {
  const [pref, setPref] = useState(leer);
  /** Semitonos transpuestos desde la tonalidad elegida. */
  const [giro, setGiro] = useState(0);
  /** Pasos que giró el disco, sin reducir: así siempre va hacia el lado pedido. No cambia ningún sonido. */
  const [vuelta, setVuelta] = useState(() => -leer().arriba);
  const [metronomo] = useState(() => new Metronomo(motor, leer().metronomo));
  const [marcando, setMarcando] = useState(false);
  const [estado, setEstado] = useState<EstadoAudio>("no-inicializado");
  const [error, setError] = useState("");
  const [entrado, setEntrado] = useState(false);
  const [hoja, setHoja] = useState<"tonalidad" | "ajustes" | "bases" | "metronomo" | "largo" | null>(null);
  const [acorde, setAcorde] = useState<Acorde | null>(null);
  const [apretadas, setApretadas] = useState<readonly Clase[]>([]);
  const [aviso, setAviso] = useState<Aviso>({ tipo: "inicio" });
  /** Con qué midi empezó cada nota apretada: se suelta esa aunque la tonalidad haya cambiado. */
  const midis = useRef(new Map<Clase, number[]>());

  const { tonalidad: base, vista, notacion } = pref;
  const tonalidad = useMemo(() => transponer(base, giro), [base, giro]);
  const escritos = useMemo(() => nombres(tonalidad), [tonalidad]);
  const acordes = useMemo(() => armonizar(tonalidad, pref.dominanteMayor), [tonalidad, pref.dominanteMayor]);
  const nombrar = (t: Tonalidad) => `${texto(nombreTonica(t), notacion)} ${t.modo}`;
  const nombrarAcorde = (a: Acorde) => {
    const raiz = texto(a.notas[0]!.nombre, notacion);
    return a.calidad === "mayor" ? raiz : a.calidad === "menor" ? `${raiz}${notacion === "latina" ? " m" : "m"}` : `${raiz}°`;
  };
  const cambiar = useCallback((c: Partial<Preferencias>) => setPref((p) => ({ ...p, ...c })), []);
  const ajustarMetronomo = useCallback((c: Partial<AjustesMetronomo>) => {
    metronomo.ajustar({ ...metronomo.ajustes, ...c });
    cambiar({ metronomo: metronomo.ajustes });
  }, [metronomo, cambiar]);
  const acomp = useBase(motor, interprete, tonalidad, pref.instrumento, metronomo, ajustarMetronomo);
  function alternarMetronomo() {
    if (metronomo.activo) metronomo.parar(); else metronomo.iniciar(acomp.inicioConPulso() ?? undefined);
    setMarcando(metronomo.activo);
  }
  /** El metrónomo se encendió para grabar: se apaga al cerrar la vuelta. */
  const soloParaGrabar = useRef(false);
  function grabar() {
    soloParaGrabar.current = !metronomo.activo;
    setAcorde(null); acomp.grabar(pref.compases); setMarcando(true);
  }
  const ajustarPulso = (c: Partial<AjustesMetronomo>) => { ajustarMetronomo(c); if (c.bpm) acomp.acelerar(c.bpm); };
  useEffect(() => guardar(pref), [pref]);

  // ——— Sonido ———
  async function empezar() {
    setEstado("cargando"); setError("");
    try {
      motor.volumen(pref.volumen);
      await motor.iniciar(pref.instrumento);
      motor.volumen(pref.volumen);
      setEstado("listo"); setEntrado(true);
    } catch (e) { setEstado("error"); setError(e instanceof Error ? e.message : String(e)); }
  }
  const { terminar: terminarBase, parar: pararBase } = acomp;
  const soltarTodo = useCallback(() => { terminarBase(false); pararBase(); metronomo.parar(); setMarcando(false); interprete.callar(); midis.current.clear(); setApretadas([]); setAcorde(null); }, [interprete, metronomo, terminarBase, pararBase]);
  // La grabación puede cerrarse sola, al final del compás.
  useEffect(() => {
    if (acomp.grabando) return;
    setAcorde(null);
    if (soloParaGrabar.current) { soloParaGrabar.current = false; metronomo.parar(); setMarcando(false); }
  }, [acomp.grabando, metronomo]);
  useEffect(() => {
    if (!entrado) return;
    const reanudar = async () => setEstado((await motor.reanudar()) ? "listo" : "pausado");
    const alCambiar = () => { if (document.hidden) soltarTodo(); else void reanudar(); };
    const alTocar = () => { if (estado === "pausado") void reanudar(); };
    document.addEventListener("visibilitychange", alCambiar);
    document.addEventListener("pointerdown", alTocar);
    return () => { document.removeEventListener("visibilitychange", alCambiar); document.removeEventListener("pointerdown", alTocar); };
  }, [entrado, estado, motor, soltarTodo]);
  async function elegirInstrumento(instrumento: Instrumento) {
    sonar(null);
    cambiar({ instrumento });
    try { await motor.elegirInstrumento(instrumento); setEstado("listo"); setError(""); }
    catch (e) { setEstado("error"); setError(e instanceof Error ? e.message : String(e)); }
  }

  // ——— Tocar ———
  function tocarNota(c: Clase) {
    const midi = midiMelodia(tonalidad, c);
    interprete.tocar("melodia", midi);
    midis.current.set(c, [...(midis.current.get(c) ?? []), midi]);
    setApretadas((a) => [...a, c]);
    setAviso({ tipo: "nota", clase: c });
  }
  function soltarNota(c: Clase) {
    const midi = midis.current.get(c)?.shift();
    if (midi === undefined) return;
    interprete.soltar("melodia", midi);
    setApretadas((a) => { const i = a.indexOf(c); return a.filter((_, k) => k !== i); });
  }
  function sonar(a: Acorde | null) {
    interprete.sonarAcorde(a ? midiAcorde(a) : []);
    acomp.anotar(a);
    setAcorde(a);
    if (a) setAviso({ tipo: "acorde", acorde: a });
  }
  const tocarAcorde = (c: Clase) => vista === "base" && acomp.recienCerrada() ? undefined : sonar(pref.mantener && acorde?.raiz === c ? null : acordes[c]!);
  const soltarAcorde = (c: Clase) => { if (!pref.mantener && acorde?.raiz === c) sonar(null); };

  // ——— Tonalidad y transposición ———
  function elegirTonalidad(t: Tonalidad) {
    sonar(null); cambiar({ tonalidad: t }); setGiro(0); setAviso({ tipo: "inicio" });
  }
  function girarDisco(pasos: number) {
    if (!pasos) return;
    setVuelta(vuelta + pasos); cambiar({ arriba: clase(-(vuelta + pasos)) }); setAviso({ tipo: "vista" });
  }
  function trasladar(semitonos: number) {
    const nuevo = transponer(base, giro + semitonos);
    // El acorde que suena se muda junto con la figura.
    if (acorde) sonar(acordeSobre(nuevo, acorde.raiz + semitonos, pref.dominanteMayor));
    setGiro(giro + semitonos);
    setAviso({ tipo: "giro", de: base, semitonos: (giro + semitonos) % 12 });
  }
  function elegirBase(b: Base) {
    acomp.elegir(b);
    if (b.pulso) ajustarMetronomo(b.pulso);
    if (b.id !== ID_EJEMPLO) elegirTonalidad(b.tonalidad);
    setHoja(null);
  }
  /** La vuelta termina cuando el dedo baja, aunque el botón responda al levantarlo. */
  const bajo = useRef<number | undefined>(undefined);
  function terminarGrabacion() { acomp.cerrar(bajo.current ?? performance.now()); bajo.current = undefined; }
  function elegirDominante(dominanteMayor: boolean) {
    cambiar({ dominanteMayor });
    sonar(acordeSobre(tonalidad, tonalidad.tonica + 7, dominanteMayor));
  }
  function elegirVista(v: Preferencias["vista"]) {
    sonar(null); terminarBase(false);
    cambiar({ vista: v }); setAviso({ tipo: "inicio" });
  }

  // El botón Atrás de Android cierra primero lo que esté abierto.
  useEffect(() => {
    (window as unknown as { armonizerAtras(): boolean }).armonizerAtras = () => { if (!hoja) return false; setHoja(null); return true; };
  }, [hoja]);

  const semitonos = giro % 12, armonia = vista !== "melodia";
  /** Lo que suena como armonía: el acorde de la persona o, si no hay, el de la base. */
  const sonante = acorde ?? acomp.sonido?.acorde ?? null;
  const ultima = apretadas.at(-1);
  const aTonica = clase(-vuelta - tonalidad.tonica);
  const centro = acomp.cuenta ? { grande: String(acomp.cuenta), chico: "preparate" } : sonante ? { grande: nombrarAcorde(sonante), chico: sonante.calidad }
    : ultima !== undefined ? { grande: texto(escritos[ultima]!, notacion), chico: grado(tonalidad, ultima) ? `grado ${ROMANOS[grado(tonalidad, ultima)! - 1]}` : "de paso" }
    : { grande: texto(nombreTonica(tonalidad), notacion), chico: tonalidad.modo };
  const quinto = acordeSobre(tonalidad, tonalidad.tonica + 7);

  const nombrarEvento = (e: EventoAcorde, t: Tonalidad) => nombrarAcorde(acordeDeEvento(e, t));
  const resumen = (b: Base) => `${b.id === ID_EJEMPLO ? "Ejemplo" : `Grabada en ${nombrar(b.tonalidad)}`} · ${b.pulso ? `${b.pulso.bpm} BPM, ${b.pulso.tiempos} tiempos` : `${Math.round(b.duracion / 1000)} s`} · ${INSTRUMENTOS.find((i) => i.valor === b.instrumento)!.nombre}`;
  function tira() {
    const { grabando, parcial, actual, sonido } = acomp;
    if (acomp.cuenta) return <p>Entrá en el próximo <b>uno</b>.</p>;
    if (acomp.cerrando) return <p>La vuelta se cierra al final del compás.</p>;
    const ultimo = parcial.at(-1), largo = pref.compases;
    return (<>
      <p className="rotulo">{grabando ? (largo ? <>Compás <b>{Math.min(largo, acomp.compasActual)}</b> de {largo}. Se cierra solo.</> : <>Compás <b>{acomp.compasActual}</b>. Terminar cierra al final del compás.</>) : sonido ? "Tocá una melodía encima, en los discos." : resumen(actual)}</p>
      {grabando ? <Tira eventos={parcial} compases={largo} avance={largo ? acomp.avanceGrabacion : undefined} duracion={largo ? largo * compas(pref.metronomo) : ultimo ? ultimo.inicio + ultimo.duracion : 1} activo={null} nombrar={(e) => nombrarEvento(e, tonalidad)} />
        : <Tira eventos={actual.eventos} duracion={actual.duracion} compases={actual.pulso ? Math.round(actual.duracion / compas(actual.pulso)) : 0} activo={sonido?.indice ?? null} nombrar={(e) => nombrarEvento(e, tonalidad)} avance={sonido ? acomp.avance : undefined} />}
    </>);
  }

  function explicacion() {
    // Con un acorde sonando, cada nota de la melodía se explica en relación con él.
    const melodia = aviso.tipo === "nota" && sonante ? aviso.clase : null;
    if (aviso.tipo === "acorde" || (sonante && melodia !== null)) {
      const a = aviso.tipo === "acorde" ? aviso.acorde : sonante!, comun = a.notas.find((n) => n.clase === melodia);
      return (<>
        <p className="notas-acorde">{a.notas.map((n) => <span key={n.papel} className={n.papel}><b>{texto(n.nombre, notacion)}</b> {n.papel}</span>)}</p>
        <p>{melodia !== null ? <><b>{texto((comun?.nombre ?? escritos[melodia])!, notacion)}</b> {comun ? `es la ${comun.papel} del acorde.` : grado(tonalidad, melodia) ? "no está en el acorde: crea tensión." : "no está en el acorde ni en la escala."}</>
          : a.grado === null ? "Fuera de la escala: un acorde de color."
          : a.dominanteMayor ? `Su tercera, ${texto(a.notas[1]!.nombre, notacion)}, empuja hacia ${texto(nombreTonica(tonalidad), notacion)}.`
          : `Grado ${ROMANOS[a.grado - 1]} de ${nombrar(tonalidad)}, acorde ${a.calidad}.`}</p>
      </>);
    }
    if (aviso.tipo === "nota") {
      const g = grado(tonalidad, aviso.clase), n = texto(escritos[aviso.clase]!, notacion);
      return <p>{g ? <><b>{n}</b> es la {ORDINAL[g - 1]} nota de {nombrar(tonalidad)}.</> : <><b>{n}</b> está fuera de la escala. Probala de paso, entre dos notas claras.</>}</p>;
    }
    if (aviso.tipo === "vista") return <p>Giraste el disco, no la música: cada nota suena igual que antes.</p>;
    if (aviso.tipo === "giro") {
      return aviso.semitonos === 0 ? <p>La música volvió a <b>{nombrar(aviso.de)}</b>.</p>
        : <p>Transpusiste {signo(aviso.semitonos)}: <b>{nombrar(aviso.de)}</b> pasó a <b>{nombrar(tonalidad)}</b>. Las notas cambian, la figura es la misma.</p>;
    }
    return armonia
      ? <p>Tocá un signo para oír su acorde: <b className="sg">{SIMBOLO.mayor}</b> mayor, <b className="sg">{SIMBOLO.menor}</b> menor, <b className="sg">{SIMBOLO.disminuido}</b> disminuido.</p>
      : <p>Las notas claras forman la escala de <b>{nombrar(tonalidad)}</b>. Empezá por {texto(nombreTonica(tonalidad), notacion)} y seguí en el sentido del reloj.</p>;
  }

  return (<>
    <main className="app" inert={!entrado}>
      <header className="cabecera">
        <button type="button" className={`redondo base ${acomp.sonido ? "activa" : ""}`} disabled={acomp.grabando} aria-pressed={acomp.sonido !== null} aria-label={acomp.sonido ? "Parar la base" : "Tocar la base"} onClick={acomp.alternar}><Icono d={acomp.sonido ? DIBUJOS.parar : DIBUJOS.tocar} /></button>
        <Opciones titulo="Modo" clase="modo" valor={vista} alElegir={elegirVista} opciones={[{ valor: "melodia", texto: "Melodía" }, { valor: "armonia", texto: "Armonía" }, { valor: "base", texto: "Base" }]} />
        <button type="button" className="redondo" aria-label="Ajustes" onClick={() => setHoja("ajustes")}><Icono d={DIBUJOS.ajustes} /></button>
      </header>
      <div className="tono">
        <button type="button" className="elegir-tono" disabled={acomp.grabando} onClick={() => setHoja("tonalidad")}><small>Tonalidad</small><span>{nombrar(tonalidad)}<Icono d={DIBUJOS.abajo} /></span></button>
        <div className={`metro ${marcando ? "encendido" : ""}`} role="group" aria-label="Metrónomo">
          <button type="button" className="metro-llave" aria-pressed={marcando} aria-label={marcando ? "Parar el metrónomo" : "Encender el metrónomo"} disabled={acomp.grabando} onClick={alternarMetronomo}><Icono d={DIBUJOS.metronomo} /></button>
          <button type="button" className="metro-tempo" aria-label={`${pref.metronomo.bpm} pulsos por minuto. Ajustar el metrónomo`} disabled={acomp.grabando} onClick={() => setHoja("metronomo")}>
            <span>{pref.metronomo.bpm} <small>BPM</small></span><Pulsos metronomo={metronomo} tiempos={pref.metronomo.tiempos} acento={pref.metronomo.acento} activo={marcando} /></button>
        </div>
      </div>
      <div className="escena"><div className="dial">
        <Poligono tonalidad={tonalidad} base={base} giro={giro} vuelta={vuelta} nombres={escritos} notacion={notacion} acordes={armonia ? acordes : null} acorde={sonante} girar={girarDisco}
          sonando={new Set(apretadas)} centro={centro} tocarNota={tocarNota} soltarNota={soltarNota} tocarAcorde={tocarAcorde} soltarAcorde={soltarAcorde} />
        {aTonica !== 0 && <button type="button" className="redondo esquina arriba" aria-label={`Girar hasta dejar ${texto(nombreTonica(tonalidad), notacion)} arriba`} onClick={() => girarDisco(aTonica > 6 ? aTonica - 12 : aTonica)}><Icono d={DIBUJOS.arriba} /></button>}
        <button type="button" className="redondo esquina izquierda" aria-label="Girar el disco a la izquierda" onClick={() => girarDisco(-1)}><Icono d="M4 12a8 8 0 1 0 2.600-5.900L4 8.500M4 3.500v5h5" /></button>
        <button type="button" className="redondo esquina derecha" aria-label="Girar el disco a la derecha" onClick={() => girarDisco(1)}><Icono d="M20 12a8 8 0 1 1-2.600-5.900L20 8.500M20 3.500v5h-5" /></button>
      </div></div>
      <div className="explica" aria-live="polite">{vista === "base" ? tira() : explicacion()}</div>
      {vista === "base" && <div className="transporte">
        {acomp.grabando
          ? <button type="button" className={acomp.parcial.length ? "terminar" : ""} disabled={acomp.cerrando} onPointerDown={() => { bajo.current = performance.now(); }} onClick={terminarGrabacion}>{acomp.parcial.length ? <><Icono d={DIBUJOS.parar} />{acomp.cerrando ? "Cerrando…" : pref.compases ? "Cerrar en este compás" : "Terminar y repetir"}</> : "Cancelar"}</button>
          : <><button type="button" onClick={grabar}><i className="rec" />Grabar</button>
            <button type="button" className={acomp.sonido ? "activa" : ""} onClick={acomp.alternar}><Icono d={acomp.sonido ? DIBUJOS.parar : DIBUJOS.tocar} />{acomp.sonido ? "Parar" : "Tocar"}</button>
            <button type="button" className="corto largo" aria-label={`Largo de la grabación: ${pref.compases ? `${pref.compases} compases` : "libre"}`} onClick={() => setHoja("largo")}>{pref.compases ? <><b>{pref.compases}</b><small>{pref.compases === 1 ? "compás" : "comp."}</small></> : <small>Libre</small>}</button>
            <button type="button" className="corto" aria-label="Bases guardadas" onClick={() => setHoja("bases")}><Icono d={DIBUJOS.lista} /></button></>}
      </div>}
      {vista === "armonia" && <div className="opciones-armonia">
        <button type="button" className="llave" role="switch" aria-label="Mantener acorde" aria-checked={pref.mantener} onClick={() => { sonar(null); cambiar({ mantener: !pref.mantener }); }}><i />Mantener</button>
        {tonalidad.modo === "menor" && <div className="dominante"><span>Grado V</span>
          <Opciones titulo={`Acorde de ${texto(quinto.notas[0]!.nombre, notacion)}`} valor={pref.dominanteMayor ? "mayor" : "menor"} alElegir={(v) => elegirDominante(v === "mayor")}
            opciones={[{ valor: "menor", texto: SIMBOLO.menor, nombre: "Quinto grado menor" }, { valor: "mayor", texto: SIMBOLO.mayor, nombre: "Quinto grado mayor" }]} /></div>}
      </div>}
      <footer className="sonido">
        <Opciones titulo="Instrumento" clase="instrumentos" valor={pref.instrumento} alElegir={(i) => void elegirInstrumento(i)}
          opciones={INSTRUMENTOS.map((i) => ({ valor: i.valor, texto: <><Icono d={DIBUJOS[i.valor]} />{i.nombre}</> }))} />
        <label className="volumen"><Icono d={DIBUJOS.volumen} /><span className="oculto">Volumen</span>
          <input type="range" min="0" max="1" step="0.01" value={pref.volumen} style={{ "--v": `${pref.volumen * 100}%` } as React.CSSProperties}
            onChange={(e) => { const volumen = Number(e.target.value); motor.volumen(volumen); cambiar({ volumen }); }} />
          {estado === "error" ? <button type="button" className="estado error" title={error} onClick={() => void empezar()}>Reintentar</button>
            : <span className={`estado ${estado}`}>{ESTADO[estado]}</span>}
        </label>
      </footer>
    </main>

    <Hoja titulo="Elegí una tonalidad" abierta={hoja === "tonalidad"} alCerrar={() => setHoja(null)}>
      <Opciones<Modo> titulo="Modo de la escala" valor={tonalidad.modo} alElegir={(modo) => elegirTonalidad({ tonica: tonalidad.tonica, modo })}
        opciones={[{ valor: "mayor", texto: "Mayor" }, { valor: "menor", texto: "Menor" }]} />
      <div className="tonicas">{Array.from({ length: 12 }, (_, c) => (
        <button key={c} type="button" aria-pressed={c === tonalidad.tonica} onClick={() => { elegirTonalidad({ tonica: clase(c), modo: tonalidad.modo }); setHoja(null); }}>
          {texto(nombreTonica({ tonica: c, modo: tonalidad.modo }), notacion)}</button>))}
      </div>
      <div className="trasladar" role="group" aria-label="Transponer"><span><b>Transponer</b><small>{semitonos === 0 ? "Mueve la música a otra altura" : `${signo(semitonos)} semitonos desde ${nombrar(base)}`}</small></span>
        <button type="button" className="redondo" aria-label="Bajar un semitono" onClick={() => trasladar(-1)}><Icono d="M6 12h12" /></button>
        <button type="button" className="redondo" aria-label="Subir un semitono" onClick={() => trasladar(1)}><Icono d="M6 12h12M12 6v12" /></button></div>
      {semitonos !== 0 && <button type="button" className="accion" onClick={() => trasladar(-semitonos)}>Volver a {nombrar(base)}</button>}
    </Hoja>
    <Hoja titulo="Grabación" abierta={hoja === "largo"} alCerrar={() => setHoja(null)}>
      <h3>Compases</h3>
      <Opciones titulo="Compases a grabar" valor={String(pref.compases)} alElegir={(v) => cambiar({ compases: Number(v) })} opciones={LARGOS.map((n) => ({ valor: String(n), texto: n || "Libre" }))} />
      <p className="ayuda">{pref.compases ? "Después de un compás de cuenta, graba ese largo y empieza a repetir sin que toques nada." : "Graba hasta que toques Terminar, y cierra al final de ese compás."}</p>
      <button type="button" className="llave" role="switch" aria-checked={acomp.repetir} onClick={() => acomp.setRepetir(!acomp.repetir)}><i />Repetir la base en bucle</button>
    </Hoja>
    <Hoja titulo="Metrónomo" abierta={hoja === "metronomo"} alCerrar={() => setHoja(null)}>
      <PanelMetronomo metronomo={metronomo} ajustes={pref.metronomo} activo={marcando} alternar={alternarMetronomo} ajustar={ajustarPulso} />
    </Hoja>
    <Hoja titulo="Bases guardadas" abierta={hoja === "bases"} alCerrar={() => setHoja(null)}>
      <ul className="bases">{[...acomp.bases, acomp.ejemplo].map((b) => (
        <li key={b.id}><button type="button" aria-pressed={b.id === acomp.actual.id} onClick={() => elegirBase(b)}>
          <b>{b.eventos.slice(0, 8).map((e) => nombrarEvento(e, b.tonalidad)).join(" · ")}{b.eventos.length > 8 && " …"}</b><small>{resumen(b)}</small></button>
          {b.id !== ID_EJEMPLO && <button type="button" className="redondo" aria-label="Borrar esta base" onClick={() => acomp.borrar(b)}><Icono d={DIBUJOS.borrar} /></button>}</li>))}</ul>
      {acomp.borrada && <p className="borrada" role="status">Base borrada. <button type="button" onClick={acomp.deshacer}>Deshacer</button></p>}
      {acomp.falla && <p role="alert" className="ayuda">No hay lugar para guardar en este dispositivo: las bases nuevas se pierden al cerrar.</p>}
      <p className="ayuda">{acomp.bases.length ? "Una base se puede tocar en cualquier tonalidad: transponela mientras suena." : "Las que grabes quedan acá, guardadas en este dispositivo."}</p>
    </Hoja>
    <Hoja titulo="Ajustes" abierta={hoja === "ajustes"} alCerrar={() => setHoja(null)}>
      <h3>Nombres de las notas</h3>
      <Opciones titulo="Nombres de las notas" valor={notacion} alElegir={(v) => cambiar({ notacion: v })} opciones={[{ valor: "latina", texto: "Do Re Mi" }, { valor: "inglesa", texto: "C D E" }]} />
      <h3>Signos de los acordes</h3>
      <ul className="signos"><li><b>{SIMBOLO.mayor}</b> Mayor</li><li><b>{SIMBOLO.menor}</b> Menor</li><li><b>{SIMBOLO.disminuido}</b> Disminuido</li></ul>
      <p className="ayuda">Acá el signo + quiere decir mayor. En muchos libros de música indica un acorde aumentado.</p>
      <p className="creditos">Sonidos: GeneralUser GS, de S. Christian Collins. <a href="LICENCIAS.txt" target="_blank" rel="noreferrer">Licencias</a>{hayMotorNativo && <> · <a href="hibrido.html">Prueba de sonido</a></>}</p>
    </Hoja>

    {!entrado && <section className="bienvenida" aria-label="Bienvenida">
      <Marca />
      <div><h1>Armonizer</h1>
        <p>Tocá las doce notas y mirá qué figura forman las escalas y los acordes.</p>
        <button type="button" className="principal" disabled={estado === "cargando"} onClick={() => void empezar()}>{estado === "cargando" ? "Preparando el sonido…" : estado === "error" ? "Probar de nuevo" : "Empezar a tocar"}</button>
        {estado === "error" && <p role="alert" className="fallo">No se pudo iniciar el sonido. {error}</p>}
      </div>
    </section>}
  </>);
}
