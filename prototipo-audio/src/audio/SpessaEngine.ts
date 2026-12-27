import { WorkerSynthesizer, WorkletSynthesizer } from "spessasynth_lib";
import type { AudioEngine, CargaInstrumento, ConfigAudio, EstadoAudio, Instrumento, Parte } from "./AudioEngine";

const PROGRAMA: Record<Instrumento, number> = { piano: 0, organo: 16, pad: 89, lead: 81 };
const CANAL: Record<Parte, number> = { melodia: 0, armonia: 1 };
const MAX_VOCES = 128;

const conLimite = <T>(p: Promise<T>, ms: number, que: string): Promise<T> =>
  Promise.race([p, new Promise<T>((_, no) => setTimeout(() => no(new Error(`${que}: sin respuesta en ${ms / 1000} s`)), ms))]);

export class SpessaEngine implements AudioEngine {
  estado: EstadoAudio = "no-inicializado";
  readonly contexto: AudioContext;
  /** Señal antes del volumen: las mediciones no dependen de él. */
  readonly salida: GainNode;
  private readonly maestro: GainNode;
  readonly cargas: CargaInstrumento[] = [];
  private synth?: WorkletSynthesizer | WorkerSynthesizer;
  private worker?: Worker;
  private elemento?: HTMLAudioElement;
  private pendientes = new Map<Instrumento, Promise<void>>();

  /** Construir dentro de un gesto del usuario: así el AudioContext nace habilitado. */
  constructor(private readonly cfg: ConfigAudio) {
    this.contexto = new AudioContext({
      latencyHint: cfg.latencyHint,
      ...(cfg.sampleRate ? { sampleRate: cfg.sampleRate } : {}),
    });
    this.salida = this.contexto.createGain();
    this.maestro = this.contexto.createGain();
    this.salida.connect(this.maestro);
    if (cfg.salida === "stream") {
      const destino = this.contexto.createMediaStreamDestination();
      this.maestro.connect(destino);
      this.elemento = new Audio();
      this.elemento.srcObject = destino.stream;
      void this.elemento.play().catch(() => { this.estado = "error"; });
    } else this.maestro.connect(this.contexto.destination);
  }

  get voces(): number { return this.synth?.voiceCount ?? 0; }

  async iniciar(inicial: Instrumento): Promise<void> {
    this.estado = "cargando";
    try {
      void this.contexto.resume();
      if (this.cfg.backend === "worklet") {
        await this.contexto.audioWorklet.addModule(new URL("spessasynth_processor.min.js", document.baseURI));
        this.synth = new WorkletSynthesizer(this.contexto, { eventsEnabled: false });
      } else {
        await WorkerSynthesizer.registerPlaybackWorklet(this.contexto, this.cfg.colaWorker);
        const worker = new Worker(new URL("./sintetizador.worker.ts", import.meta.url), { type: "module" });
        const synth = new WorkerSynthesizer(this.contexto, worker.postMessage.bind(worker), { eventsEnabled: false });
        worker.onmessage = (e) => synth.handleWorkerMessage(e.data);
        worker.onerror = () => { this.estado = "error"; };
        this.worker = worker;
        this.synth = synth;
      }
      this.synth.connect(this.salida);
      // El sintetizador recién queda "ready" cuando el hilo de audio corre y tiene un banco.
      await conLimite(this.cargarInstrumento(inicial), 60_000, "Carga del banco");
      await conLimite(this.synth.isReady, 15_000, "Inicio del sintetizador");
      this.synth.setSystemParameter("voiceCap", MAX_VOCES);
      this.synth.setSystemParameter("effectsEnabled", this.cfg.efectos);
      await this.elegirInstrumento(inicial);
      this.estado = "listo";
    } catch (e) {
      this.estado = "error";
      throw e;
    }
  }

  cargarInstrumento(i: Instrumento): Promise<void> {
    let p = this.pendientes.get(i);
    if (!p) {
      p = this.descargar(i);
      this.pendientes.set(i, p);
      p.catch(() => this.pendientes.delete(i)); // permite reintentar
    }
    return p;
  }

  private async descargar(i: Instrumento): Promise<void> {
    const synth = this.exigirSynth();
    // MuseScore General ya viene comprimido: no existe variante SF2.
    const ext = this.cfg.banco === "musescore" ? "sf3" : this.cfg.formato;
    const t0 = performance.now();
    const r = await fetch(new URL(`bancos/${this.cfg.banco}/${i}.${ext}`, document.baseURI));
    if (!r.ok) throw new Error(`No se pudo descargar ${i} (HTTP ${r.status})`);
    const datos = await r.arrayBuffer();
    const bytes = datos.byteLength; // addSoundBank transfiere el buffer y lo deja vacío
    const t1 = performance.now();
    await synth.soundBankManager.addSoundBank(datos, i);
    this.cargas.push({ instrumento: i, bytes, descargaMs: t1 - t0, preparacionMs: performance.now() - t1 });
  }

  async elegirInstrumento(i: Instrumento, parte?: Parte): Promise<void> {
    await this.cargarInstrumento(i);
    const partes: Parte[] = parte ? [parte] : ["melodia", "armonia"];
    for (const p of partes) this.exigirSynth().programChange(CANAL[p], PROGRAMA[i]);
  }

  notaOn(parte: Parte, midi: number, intensidad = 96): void { this.synth?.noteOn(CANAL[parte], midi, intensidad); }
  notaOff(parte: Parte, midi: number): void { this.synth?.noteOff(CANAL[parte], midi); }
  volumen(v: number): void { this.maestro.gain.setTargetAtTime(v, this.contexto.currentTime, 0.015); }
  detenerTodo(inmediato = false): void { this.synth?.stopAll(inmediato); }

  async reanudar(): Promise<boolean> {
    if (this.contexto.state === "closed") return false;
    // resume() puede quedar pendiente para siempre si el sistema retiene el audio.
    await Promise.race([this.contexto.resume().catch(() => {}), new Promise((r) => setTimeout(r, 1500))]);
    if (this.elemento?.paused) await this.elemento.play().catch(() => {});
    const antes = this.contexto.currentTime;
    await new Promise((r) => setTimeout(r, 300));
    return this.contexto.currentTime > antes;
  }

  async cerrar(): Promise<void> {
    if (this.elemento) { this.elemento.pause(); this.elemento.srcObject = null; }
    this.synth?.destroy();
    this.worker?.terminate();
    if (this.contexto.state !== "closed") await this.contexto.close();
    this.estado = "no-inicializado";
  }

  private exigirSynth(): WorkletSynthesizer | WorkerSynthesizer {
    if (!this.synth) throw new Error("El motor no está inicializado");
    return this.synth;
  }
}
