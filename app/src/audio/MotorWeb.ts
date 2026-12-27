import { WorkletSynthesizer } from "spessasynth_lib";
import { ondaClic } from "./clic.ts";
import type { Instrumento, Motor, Parte } from "./motor.ts";

const PROGRAMA: Record<Instrumento, number> = { piano: 0, organo: 16, pad: 89, lead: 81 };
const CANAL: Record<Parte, number> = { melodia: 0, armonia: 1, base: 2 };

const conLimite = <T>(p: Promise<T>, ms: number, que: string): Promise<T> =>
  Promise.race([p, new Promise<T>((_, no) => setTimeout(() => no(new Error(`${que} tardó demasiado`)), ms))]);

/** SpessaSynth sale muy bajo: un acorde llega a 0,1 de pico. Esto lo acerca al nivel del motor nativo. */
const REFUERZO = 4;
/** Entrada máxima que contempla la curva del limitador. */
const TOPE = 4;
/** Igual que en motor.cpp: deja intacto lo normal y redondea los picos cuando suenan muchas notas. No agrega demora. */
const CURVA = Float32Array.from({ length: 4097 }, (_, i) => {
  const x = (i / 2048 - 1) * TOPE, a = Math.abs(x), rodilla = 0.7;
  return a <= rodilla ? x : Math.sign(x) * (rodilla + (1 - rodilla) * Math.tanh((a - rodilla) / (1 - rodilla)));
});

/** SpessaSynth en un AudioWorklet. Los bancos se descargan recién al iniciar. */
export class MotorWeb implements Motor {
  private ctx?: AudioContext;
  private ganancia?: GainNode;
  private synth?: WorkletSynthesizer;
  private nivel = 0.8;
  private clics: Record<"fuerte" | "suave", AudioBuffer> | undefined;
  private pendientes = new Map<AudioBufferSourceNode, number>();
  /** Segundos entre el reloj del audio y el de la página, suavizados: currentTime avanza a saltos. */
  private desfase: number | undefined;
  private bancos = new Map<Instrumento, Promise<void>>();
  private pedidos = new Map<Parte, Instrumento>();

  async iniciar(inicial: Instrumento): Promise<void> {
    await this.cerrar(); // un reintento empieza de cero
    const ctx = this.ctx = new AudioContext({ latencyHint: "interactive" });
    void ctx.resume();
    this.ganancia = new GainNode(ctx, { gain: this.nivel * REFUERZO / TOPE });
    this.ganancia.connect(new WaveShaperNode(ctx, { curve: CURVA })).connect(ctx.destination);
    const onda = (acento: boolean) => { const b = new AudioBuffer({ length: Math.round(ctx.sampleRate * 0.08), sampleRate: ctx.sampleRate }); b.copyToChannel(ondaClic(acento, ctx.sampleRate), 0); return b; };
    this.clics = { fuerte: onda(true), suave: onda(false) }; this.desfase = undefined;
    await ctx.audioWorklet.addModule(new URL("spessasynth_processor.min.js", document.baseURI));
    this.synth = new WorkletSynthesizer(ctx, { eventsEnabled: false });
    this.synth.connect(this.ganancia);
    // El sintetizador recién queda listo cuando el hilo de audio corre y tiene un banco.
    await conLimite(this.cargar(inicial), 60_000, "La descarga del sonido");
    await conLimite(this.synth.isReady, 15_000, "El inicio del audio");
    this.synth.setSystemParameter("voiceCap", 128);
    await this.elegirInstrumento(inicial);
    // Los demás llegan de fondo, para que cambiar de instrumento sea inmediato y funcione sin conexión.
    for (const i of ["piano", "organo", "pad", "lead"] as const) void this.cargar(i).catch(() => {});
  }

  private cargar(i: Instrumento): Promise<void> {
    let p = this.bancos.get(i);
    if (!p) {
      const synth = this.synth!;
      p = (async () => {
        const r = await fetch(new URL(`bancos/generaluser/${i}.sf3`, document.baseURI));
        if (!r.ok) throw new Error(`No se pudo descargar el sonido (HTTP ${r.status})`);
        await synth.soundBankManager.addSoundBank(await r.arrayBuffer(), i);
      })();
      this.bancos.set(i, p);
      p.catch(() => this.bancos.delete(i)); // permite reintentar
    }
    return p;
  }

  async elegirInstrumento(i: Instrumento, parte?: "base"): Promise<void> {
    const partes: Parte[] = parte ? [parte] : ["melodia", "armonia"];
    for (const p of partes) this.pedidos.set(p, i);
    await this.cargar(i);
    // Mientras cargaba se pudo elegir otro.
    for (const p of partes) if (this.pedidos.get(p) === i) this.synth!.programChange(CANAL[p], PROGRAMA[i]);
  }
  notaOn(parte: Parte, midi: number, intensidad: number): void { this.synth?.noteOn(CANAL[parte], midi, intensidad); }
  notaOff(parte: Parte, midi: number): void { this.synth?.noteOff(CANAL[parte], midi); }
  clic(enMs: number, acento: boolean, volumen: number): void {
    const { ctx, clics, ganancia } = this;
    if (!ctx || !clics || !ganancia || ctx.state !== "running") return;
    const ahora = performance.now() / 1000, medido = ctx.currentTime - ahora;
    this.desfase = this.desfase === undefined || Math.abs(medido - this.desfase) > 0.05 ? medido : this.desfase + (medido - this.desfase) * 0.1;
    const n = new AudioBufferSourceNode(ctx, { buffer: acento ? clics.fuerte : clics.suave });
    // Pasa por el mismo refuerzo que los instrumentos; acá se compensa.
    n.connect(new GainNode(ctx, { gain: volumen / REFUERZO })).connect(ganancia);
    n.onended = () => this.pendientes.delete(n);
    const inicio = Math.max(0, ahora + this.desfase + enMs / 1000);
    this.pendientes.set(n, inicio);
    n.start(inicio);
  }
  cancelarClics(): void { for (const [n, inicio] of this.pendientes) if (inicio > (this.ctx?.currentTime ?? 0)) { n.stop(); this.pendientes.delete(n); } }
  volumen(v: number): void {
    this.nivel = v;
    if (this.ctx) this.ganancia?.gain.setTargetAtTime(v * REFUERZO / TOPE, this.ctx.currentTime, 0.015);
  }
  detenerTodo(): void { this.synth?.stopAll(true); }

  async reanudar(): Promise<boolean> {
    const ctx = this.ctx;
    if (!ctx || ctx.state === "closed") return false;
    // resume() puede quedar pendiente para siempre si el sistema retiene el audio.
    await Promise.race([ctx.resume().catch(() => {}), new Promise((r) => setTimeout(r, 1500))]);
    const antes = ctx.currentTime;
    await new Promise((r) => setTimeout(r, 300));
    return ctx.currentTime > antes;
  }
  private async cerrar(): Promise<void> {
    this.synth?.destroy();
    this.synth = undefined;
    this.bancos.clear();
    if (this.ctx && this.ctx.state !== "closed") await this.ctx.close();
  }
}
