import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { Interprete } from "./audio/Interprete.ts";
import { hayMotorNativo } from "./audio/MotorNativo.ts";
import { type AjustesMetronomo, Metronomo } from "./audio/Metronomo.ts";
import type { EstadoAudio, Instrumento, Motor } from "./audio/motor.ts";
import { type Acorde, acordeSobre, midiAcorde } from "./core/acordes.ts";
import { type Funcion, SENTIDO, funcionDe } from "./core/funciones.ts";
import { type Clase, clase, texto } from "./core/notas.ts";
import { type Modo, type Tonalidad, escala, grado, midiMelodia, nombreTonica, nombres } from "./core/tonalidad.ts";
import { compas } from "./core/pulso.ts";
import { type EventoAcorde, acordeDeEvento } from "./core/progresion.ts";
import { type Preferencias, guardar, leer } from "./preferencias.ts";
import { DIBUJOS, Hoja, Icono, Marca, Opciones } from "./ui/Piezas.tsx";
import { PanelMetronomo } from "./ui/PanelMetronomo.tsx";
import { Pulsos } from "./ui/Pulsos.tsx";
import { type Boton, Poligono } from "./ui/Poligono.tsx";
import { Emblema } from "./ui/Simbolos.tsx";
import { Tira } from "./ui/Tira.tsx";
import { type Base, ID_EJEMPLO, useBase } from "./useBase.ts";

const INSTRUMENTOS: { valor: Instrumento; nombre: string }[] = [
  { valor: "piano", nombre: "Piano" }, { valor: "organo", nombre: "Órgano" }, { valor: "pad", nombre: "Pad" }, { valor: "lead", nombre: "Lead" },
];
const ESTADO: Record<EstadoAudio, string> = {
  "no-inicializado": "Apagado", cargando: "Cargando…", listo: "", pausado: "En pausa", error: "Reintentar",
};
const ORDINAL = ["primera", "segunda", "tercera", "cuarta", "quinta", "sexta", "séptima"];
const FUNCIONES = Object.keys(SENTIDO) as Funcion[];
/** El volumen se maneja con las teclas del teléfono; adentro queda margen para varias notas juntas. */
const VOLUMEN = 0.8;

type Aviso = { tipo: "inicio" | "bloqueo" | "transporte" } | { tipo: "nota"; clase: Clase } | { tipo: "acorde"; acorde: Acorde };

export function App({ motor, interprete }: { motor: Motor; interprete: Interprete }) {
  const [pref, setPref] = useState(leer);
  const [metronomo] = useState(() => new Metronomo(motor, leer().metronomo));
  const [marcando, setMarcando] = useState(false);
  const [estado, setEstado] = useState<EstadoAudio>("no-inicializado");
  const [error, setError] = useState("");
  const [entrado, setEntrado] = useState(false);
  const [hoja, setHoja] = useState<"tonalidad" | "instrumento" | "mas" | "metronomo" | "modo" | null>(null);
  const [acorde, setAcorde] = useState<Acorde | null>(null);
  const [apretadas, setApretadas] = useState<readonly Clase[]>([]);
  const [aviso, setAviso] = useState<Aviso>({ tipo: "inicio" });
  /** Con qué midi empezó cada nota apretada: se suelta esa aunque la tonalidad haya cambiado. */
  const midis = useRef(new Map<Clase, number[]>());

  const { tonalidad, vista, notacion } = pref, armonia = vista === "armonia";
  const escritos = useMemo(() => nombres(tonalidad), [tonalidad]);
  const nombrar = (t: Tonalidad) => `${texto(nombreTonica(t), notacion)} ${t.modo}`;
  const nombrarAcorde = (a: Acorde) => {
    const raiz = texto(a.notas[0]!.nombre, notacion);
    return a.calidad === "mayor" ? raiz : a.calidad === "menor" ? `${raiz}m` : `${raiz}°`;
  };
  const cambiar = useCallback((c: Partial<Preferencias>) => setPref((p) => ({ ...p, ...c })), []);
  const ajustarMetronomo = useCallback((c: Partial<AjustesMetronomo>) => {
    metronomo.ajustar({ ...metronomo.ajustes, ...c });
    cambiar({ metronomo: metronomo.ajustes });
  }, [metronomo, cambiar]);
  const acomp = useBase(motor, interprete, tonalidad, pref.instrumentoBase, metronomo, ajustarMetronomo);
  function alternarMetronomo() {
    if (metronomo.activo) metronomo.parar(); else metronomo.iniciar(acomp.inicioConPulso() ?? undefined);
    setMarcando(metronomo.activo);
  }
  /** El metrónomo se encendió para grabar: se apaga al cerrar la vuelta. */
  const soloParaGrabar = useRef(false);
  function grabar() {
    soloParaGrabar.current = !metronomo.activo;
    setAcorde(null); acomp.grabar(); setMarcando(true);
  }
  const ajustarPulso = (c: Partial<AjustesMetronomo>) => { ajustarMetronomo(c); if (c.bpm) acomp.acelerar(c.bpm); };
  useEffect(() => guardar(pref), [pref]);

  // ——— Sonido ———
  /** Cada pantalla tiene el suyo: los acordes suenan como la base. */
  const instrumento = armonia ? acomp.instrumento : pref.instrumento;
  async function empezar() {
    setEstado("cargando"); setError("");
    try {
      motor.volumen(VOLUMEN);
      await motor.iniciar(instrumento);
      motor.volumen(VOLUMEN);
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
  useEffect(() => {
    if (!entrado) return;
    motor.elegirInstrumento(instrumento).then(() => { setEstado("listo"); setError(""); }, (e) => { setEstado("error"); setError(e instanceof Error ? e.message : String(e)); });
  }, [motor, entrado, instrumento]);
  function elegirInstrumento(i: Instrumento) {
    sonar(null);
    if (armonia) { cambiar({ instrumentoBase: i }); acomp.cambiarInstrumento(i); } else cambiar({ instrumento: i });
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
  const mismo = (a: Acorde | null, b: Acorde) => a?.raiz === b.raiz && a.calidad === b.calidad;
  /** El acorde sigue hasta tocar otro, el mismo o el centro. */
  const tocarAcorde = (a: Acorde) => { if (!acomp.recienCerrada()) sonar(mismo(acorde, a) ? null : a); };

  // ——— Tonalidad ———
  function elegirTonalidad(t: Tonalidad) {
    sonar(null); pararBase(); cambiar({ tonalidad: t }); setAviso({ tipo: "inicio" });
  }
  function girarHasta(tonica: Clase) {
    if (tonica === tonalidad.tonica) return;
    elegirTonalidad({ tonica, modo: tonalidad.modo }); setAviso({ tipo: "transporte" });
  }
  /** Con una base propia, pasar de mayor a menor cambia sus acordes: se muestra antes de hacerlo. */
  function elegirModo(modo: Modo) {
    if (modo === tonalidad.modo) return;
    if (acomp.actual.id === ID_EJEMPLO) elegirTonalidad({ ...tonalidad, modo }); else setHoja("modo");
  }
  const otroModo: Tonalidad = { ...tonalidad, modo: tonalidad.modo === "mayor" ? "menor" : "mayor" };
  function elegirBase(b: Base) {
    acomp.elegir(b);
    if (b.pulso) ajustarMetronomo(b.pulso);
    if (b.id !== ID_EJEMPLO) elegirTonalidad(b.tonalidad);
    setHoja(null);
  }
  /** La vuelta termina cuando el dedo baja, aunque el botón responda al levantarlo. */
  const bajo = useRef<number | undefined>(undefined);
  function terminarGrabacion() { acomp.cerrar(bajo.current ?? performance.now()); bajo.current = undefined; }
  function elegirVista(v: Preferencias["vista"]) {
    sonar(null); cambiar({ vista: v }); setAviso({ tipo: "inicio" });
  }

  // El botón Atrás de Android cierra primero lo que esté abierto.
  useEffect(() => {
    (window as unknown as { armonizerAtras(): boolean }).armonizerAtras = () => { if (!hoja) return false; setHoja(null); return true; };
  }, [hoja]);

  /** Lo que suena como armonía: el acorde de la persona o, si no hay, el de la base. */
  const sonante = acorde ?? acomp.sonido?.acorde ?? null;
  const bloqueada = acomp.grabando || acorde !== null || acomp.sonido !== null || apretadas.length > 0;
  const { botones, extra } = useMemo(() => {
    const boton = (a: Acorde): Boton => ({ acorde: a, nombre: nombrarAcorde(a), funcion: funcionDe(a, tonalidad.modo) });
    return { botones: escala(tonalidad).map((c) => boton(acordeSobre(tonalidad, c))), extra: tonalidad.modo === "menor" ? boton(acordeSobre(tonalidad, tonalidad.tonica + 7, true)) : null };
  }, [tonalidad, notacion]);
  const ultima = apretadas.at(-1);
  const centro = acomp.cuenta ? { grande: String(acomp.cuenta), chico: "preparate" }
    : ultima !== undefined ? { grande: texto(escritos[ultima]!, notacion), chico: sonante ? `sobre ${nombrarAcorde(sonante)}` : grado(tonalidad, ultima) ? `${ORDINAL[grado(tonalidad, ultima)! - 1]} nota` : "de paso" }
    : acorde ? { grande: nombrarAcorde(acorde), chico: "■ cortar" }
    : sonante ? { grande: nombrarAcorde(sonante), chico: sonante.calidad }
    : { grande: texto(nombreTonica(tonalidad), notacion), chico: tonalidad.modo };

  const rotular = (b: { eventos: readonly EventoAcorde[]; tonalidad: Tonalidad }, t: Tonalidad) => (e: EventoAcorde) => {
    const a = acordeDeEvento(e, t, b.tonalidad.modo), f = funcionDe(a, t.modo);
    return <>{f && <Emblema de={f} />}{nombrarAcorde(a)}</>;
  };
  const compasesDe = (b: Base) => (b.pulso ? Math.round(b.duracion / compas(b.pulso)) : 0);
  const resumen = (b: Base) => `${b.id === ID_EJEMPLO ? "Ejemplo" : `Grabada en ${nombrar(b.tonalidad)}`} · ${b.pulso ? `${b.pulso.bpm} BPM, ${b.pulso.tiempos} tiempos` : `${Math.round(b.duracion / 1000)} s`} · ${INSTRUMENTOS.find((i) => i.valor === b.instrumento)!.nombre}`;
  function tira() {
    const { grabando, parcial, actual, sonido, compasActual } = acomp;
    return grabando ? <Tira eventos={parcial} compases={compasActual} avance={acomp.cuenta ? undefined : acomp.avanceGrabacion} duracion={compasActual * compas(pref.metronomo)} activo={null} rotular={rotular({ eventos: parcial, tonalidad }, tonalidad)} />
      : <Tira eventos={actual.eventos} duracion={actual.duracion} compases={compasesDe(actual)} activo={sonido?.indice ?? null} rotular={rotular(actual, tonalidad)} avance={sonido ? acomp.avance : undefined} />;
  }

  function explicacion() {
    if (aviso.tipo === "bloqueo") return <p>{acomp.grabando ? "Mientras grabás, la rueda queda fija." : acorde ? "Para girar la rueda, cortá el acorde: tocá el centro." : acomp.sonido ? "Para girar la rueda, primero pará la base." : "La rueda gira cuando no suena nada."}</p>;
    if (acomp.cuenta) return <p>Entrá en el próximo <b>uno</b>.</p>;
    if (acomp.cerrando) return <p>Se completa el compás y vuelve a empezar.</p>;
    if (acomp.grabando) return <p>Compás <b>{acomp.compasActual}</b>. {acomp.parcial.length ? "Para cerrar, tocá Terminar cerca del final del compás." : "Tocá los acordes."}</p>;
    // Con un acorde sonando, cada nota de la melodía se explica en relación con él.
    const melodia = aviso.tipo === "nota" && sonante ? aviso.clase : null;
    if (aviso.tipo === "acorde" || (sonante && melodia !== null)) {
      const a = aviso.tipo === "acorde" ? aviso.acorde : sonante!, comun = a.notas.find((n) => n.clase === melodia), f = funcionDe(a, tonalidad.modo);
      return (<>
        <p className="notas-acorde">{a.notas.map((n) => <span key={n.papel} className={n.papel}><b>{texto(n.nombre, notacion)}</b> {n.papel}</span>)}</p>
        <p>{melodia !== null ? <><b>{texto((comun?.nombre ?? escritos[melodia])!, notacion)}</b> {comun ? `es la ${comun.papel} del acorde.` : grado(tonalidad, melodia) ? "no está en el acorde: crea tensión." : "no está en el acorde ni en la escala."}</>
          : f ? <span className="sentido"><Emblema de={f} />{SENTIDO[f].frase}</span> : "Fuera de la escala: un acorde de color."}</p>
      </>);
    }
    if (aviso.tipo === "nota") {
      const g = grado(tonalidad, aviso.clase), n = texto(escritos[aviso.clase]!, notacion);
      return <p>{g ? <><b>{n}</b> es la {ORDINAL[g - 1]} nota de {nombrar(tonalidad)}.</> : <><b>{n}</b> está fuera de la escala. Probala de paso, entre dos notas claras.</>}</p>;
    }
    if (acomp.sonido && !armonia) return <p>Tocá encima. Las luces marcan las notas del acorde.</p>;
    if (aviso.tipo === "transporte") return <p>Ahora la tónica es <b>{texto(nombreTonica(tonalidad), notacion)}</b>. La base se mudó con la rueda.</p>;
    return armonia ? <p>Tocá un acorde. Sigue sonando hasta que toques otro.</p>
      : <p>Las notas claras forman la escala de <b>{nombrar(tonalidad)}</b>.</p>;
  }

  return (<>
    <main className="app" inert={!entrado}>
      <header className="cabecera">
        <Opciones titulo="Pantalla" clase="modo" valor={vista} alElegir={elegirVista} inactivo={acomp.grabando} opciones={[{ valor: "armonia", texto: "Armonía" }, { valor: "melodia", texto: "Melodía" }]} />
        <button type="button" className="redondo" aria-label="Bases guardadas y ajustes" disabled={acomp.grabando} onClick={() => setHoja("mas")}><Icono d={DIBUJOS.mas} /></button>
      </header>
      <div className="tono">
        <button type="button" className="elegir-tono" disabled={acomp.grabando} onClick={() => setHoja("tonalidad")}><small>Tonalidad</small><span>{nombrar(tonalidad)}<Icono d={DIBUJOS.abajo} /></span></button>
        {estado === "listo" ? <button type="button" className="ficha-boton elegir-sonido" aria-label={`Instrumento: ${INSTRUMENTOS.find((i) => i.valor === instrumento)!.nombre}`} disabled={acomp.grabando} onClick={() => setHoja("instrumento")}>{INSTRUMENTOS.find((i) => i.valor === instrumento)!.nombre}<Icono d={DIBUJOS.abajo} /></button>
          : <button type="button" className={`ficha-boton estado ${estado}`} title={error} disabled={estado !== "error"} onClick={() => void empezar()}>{ESTADO[estado]}</button>}
      </div>
      <div className="escena"><div className="dial">
        <Poligono tonalidad={tonalidad} nombres={escritos} notacion={notacion} botones={armonia ? botones : null} extra={extra} acorde={sonante} sonando={new Set(apretadas)} centro={centro}
          bloqueada={bloqueada} alIntentarGirar={() => setAviso({ tipo: "bloqueo" })} elegirTonica={girarHasta} tocarCentro={() => { if (acorde) { sonar(null); setAviso({ tipo: "inicio" }); } }}
          tocarNota={tocarNota} soltarNota={soltarNota} tocarAcorde={tocarAcorde} />
      </div></div>
      <div className="explica" aria-live="polite">{explicacion()}</div>
      {tira()}
      <div className="transporte">
        {acomp.grabando
          ? <button type="button" className={acomp.parcial.length ? "terminar" : ""} disabled={acomp.cerrando} onPointerDown={() => { bajo.current = performance.now(); }} onClick={terminarGrabacion}>{acomp.parcial.length ? <><Icono d={DIBUJOS.parar} />{acomp.cerrando ? "Cerrando…" : "Terminar y repetir"}</> : "Cancelar"}</button>
          : <>{armonia && <button type="button" className="grabar" onClick={grabar}><i className="rec" />Rec</button>}
            <button type="button" className={`tocar ${acomp.sonido ? "activa" : ""}`} onClick={() => { sonar(null); setAviso({ tipo: "inicio" }); acomp.alternar(); }}><Icono d={acomp.sonido ? DIBUJOS.parar : DIBUJOS.tocar} />{acomp.sonido ? "Parar" : "Tocar"}</button>
            <button type="button" className={`tempo-boton ${marcando ? "encendido" : ""}`} aria-label={`${pref.metronomo.bpm} BPM. Metrónomo y tempo`} onClick={() => setHoja("metronomo")}>
              <span>{pref.metronomo.bpm} BPM</span><Pulsos metronomo={metronomo} tiempos={pref.metronomo.tiempos} acento={pref.metronomo.acento} activo={marcando} /></button></>}
      </div>
    </main>

    <Hoja titulo="Elegí una tonalidad" abierta={hoja === "tonalidad"} alCerrar={() => setHoja(null)}>
      <Opciones<Modo> titulo="Modo de la escala" valor={tonalidad.modo} alElegir={elegirModo} opciones={[{ valor: "mayor", texto: "Mayor" }, { valor: "menor", texto: "Menor" }]} />
      <div className="tonicas">{Array.from({ length: 12 }, (_, c) => (
        <button key={c} type="button" aria-pressed={c === tonalidad.tonica} onClick={() => { girarHasta(clase(c)); setHoja(null); }}>
          {texto(nombreTonica({ tonica: c, modo: tonalidad.modo }), notacion)}</button>))}
      </div>
      <p className="ayuda">También podés girar la rueda con el dedo. La base se muda a la tonalidad nueva.</p>
    </Hoja>
    <Hoja titulo={`¿Pasar a ${nombrar(otroModo)}?`} abierta={hoja === "modo"} alCerrar={() => setHoja(null)}>
      <p>Los acordes de tu base se van a adaptar a la nueva escala.</p>
      <Tira eventos={acomp.actual.eventos} duracion={acomp.actual.duracion} activo={null} rotular={rotular(acomp.actual, tonalidad)} />
      <Icono d={DIBUJOS.abajo} />
      <Tira eventos={acomp.actual.eventos} duracion={acomp.actual.duracion} activo={null} rotular={rotular(acomp.actual, otroModo)} />
      <p className="ayuda">Tu grabación no se pierde: al volver a {tonalidad.modo}, los acordes son los de ahora.</p>
      <div className="par"><button type="button" className="accion" onClick={() => setHoja(null)}>Cancelar</button>
        <button type="button" className="accion activa" onClick={() => { elegirTonalidad(otroModo); setHoja(null); }}>Cambiar</button></div>
    </Hoja>
    <Hoja titulo={armonia ? "Sonido de la base" : "Sonido de la melodía"} abierta={hoja === "instrumento"} alCerrar={() => setHoja(null)}>
      <div className="instrumentos" role="group" aria-label="Instrumento">{INSTRUMENTOS.map((i) => (
        <button key={i.valor} type="button" aria-pressed={i.valor === instrumento} onClick={() => { elegirInstrumento(i.valor); setHoja(null); }}><Icono d={DIBUJOS[i.valor]} />{i.nombre}</button>))}</div>
    </Hoja>
    <Hoja titulo="Metrónomo" abierta={hoja === "metronomo"} alCerrar={() => setHoja(null)}>
      <PanelMetronomo metronomo={metronomo} ajustes={pref.metronomo} activo={marcando} alternar={alternarMetronomo} ajustar={ajustarPulso} />
    </Hoja>
    <Hoja titulo="Bases guardadas" abierta={hoja === "mas"} alCerrar={() => setHoja(null)}>
      <ul className="bases">{[...acomp.bases, acomp.ejemplo].map((b) => (
        <li key={b.id}><button type="button" aria-pressed={b.id === acomp.actual.id} onClick={() => elegirBase(b)}>
          <b>{b.eventos.slice(0, 8).map((e) => nombrarAcorde(acordeDeEvento(e, b.tonalidad))).join(" · ")}{b.eventos.length > 8 && " …"}</b><small>{resumen(b)}</small></button>
          {b.id !== ID_EJEMPLO && <button type="button" className="redondo" aria-label="Borrar esta base" onClick={() => acomp.borrar(b)}><Icono d={DIBUJOS.borrar} /></button>}</li>))}</ul>
      {acomp.borrada && <p className="borrada" role="status">Base borrada. <button type="button" onClick={acomp.deshacer}>Deshacer</button></p>}
      {acomp.falla && <p role="alert" className="ayuda">No hay lugar para guardar en este dispositivo: las bases nuevas se pierden al cerrar.</p>}
      <p className="ayuda">{acomp.bases.length ? "Tocá una para usarla." : "Las que grabes quedan acá, guardadas en este dispositivo."}</p>
      <button type="button" className="llave" role="switch" aria-checked={acomp.repetir} onClick={() => acomp.setRepetir(!acomp.repetir)}><i />Repetir la base en bucle</button>
      <h3>Nombres de las notas</h3>
      <Opciones titulo="Nombres de las notas" valor={notacion} alElegir={(v) => cambiar({ notacion: v })} opciones={[{ valor: "latina", texto: "Do Re Mi" }, { valor: "inglesa", texto: "C D E" }]} />
      <h3>A qué suena cada acorde</h3>
      <ul className="signos">{FUNCIONES.map((f) => <li key={f}><Emblema de={f} /><span><b>{SENTIDO[f].nombre}</b> {SENTIDO[f].frase}</span></li>)}</ul>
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
