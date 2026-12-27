import { type CSSProperties, useRef } from "react";
import type { AjustesMetronomo, Metronomo } from "../audio/Metronomo.ts";
import { BPM_MAX, BPM_MIN, TIEMPOS, limitarBpm, nombreTempo, tempoDeGolpes } from "../core/pulso.ts";
import { DIBUJOS, Icono, Opciones } from "./Piezas.tsx";
import { Pulsos } from "./Pulsos.tsx";

export function PanelMetronomo(p: { metronomo: Metronomo; ajustes: AjustesMetronomo; activo: boolean; alternar(): void; ajustar(c: Partial<AjustesMetronomo>): void }) {
  const { bpm, tiempos, acento, volumen } = p.ajustes;
  const golpes = useRef<number[]>([]);
  const golpear = () => {
    golpes.current = [...golpes.current.slice(-7), performance.now()];
    const t = tempoDeGolpes(golpes.current);
    if (t) p.ajustar({ bpm: t });
  };
  const relleno = (v: number) => ({ "--v": `${v * 100}%` }) as CSSProperties;
  return (<>
    <Pulsos metronomo={p.metronomo} tiempos={tiempos} acento={acento} activo={p.activo} />
    <div className="tempo">
      <button type="button" className="redondo" aria-label="Más lento" onClick={() => p.ajustar({ bpm: limitarBpm(bpm - 1) })}><Icono d="M6 12h12" /></button>
      <output aria-live="off"><b>{bpm}</b><small>BPM · {nombreTempo(bpm)}</small></output>
      <button type="button" className="redondo" aria-label="Más rápido" onClick={() => p.ajustar({ bpm: limitarBpm(bpm + 1) })}><Icono d="M6 12h12M12 6v12" /></button>
    </div>
    <input type="range" aria-label="Tempo" min={BPM_MIN} max={BPM_MAX} value={bpm} style={relleno((bpm - BPM_MIN) / (BPM_MAX - BPM_MIN))} onChange={(e) => p.ajustar({ bpm: Number(e.target.value) })} />
    <div className="par">
      <button type="button" className={`accion ${p.activo ? "activa" : ""}`} aria-pressed={p.activo} onClick={p.alternar}><Icono d={p.activo ? DIBUJOS.parar : DIBUJOS.tocar} />{p.activo ? "Parar" : "Empezar"}</button>
      <button type="button" className="accion marcar" onPointerDown={golpear} onKeyDown={(e) => { if (!e.repeat && (e.key === "Enter" || e.key === " ")) golpear(); }}>Marcar el pulso</button>
    </div>
    <h3>Tiempos por compás</h3>
    <Opciones titulo="Tiempos por compás" valor={String(tiempos)} alElegir={(v) => p.ajustar({ tiempos: Number(v) })} opciones={TIEMPOS.map((n) => ({ valor: String(n), texto: n }))} />
    <button type="button" className="llave" role="switch" aria-checked={acento} onClick={() => p.ajustar({ acento: !acento })}><i />Acentuar el primer tiempo</button>
    <label className="volumen"><Icono d={DIBUJOS.volumen} /><span className="oculto">Volumen del metrónomo</span>
      <input type="range" min="0" max="1" step="0.01" value={volumen} style={relleno(volumen)} onChange={(e) => p.ajustar({ volumen: Number(e.target.value) })} /></label>
    <p className="ayuda">Al grabar una base se enciende solo, cuenta un compás y marca el pulso hasta cerrar la vuelta.</p>
  </>);
}
