// Observa la salida del sintetizador. No modifica el sonido.
// Con una nota sostenida, un bloque de ceros exactos significa que el sintetizador no entregó audio a tiempo.
class Sonda extends AudioWorkletProcessor {
  constructor() {
    super();
    this.n = 0; this.ceros = 0; this.cortes = 0; this.enCorte = false; this.pico = 0; this.bloques = 0;
    this.captura = null;
    this.port.onmessage = ({ data }) => { if (data === "capturar") this.captura = []; if (data === "fin") this.entregar(); };
  }
  entregar() {
    if (!this.captura) return;
    const t = new Float32Array(this.captura.length * 128);
    this.captura.forEach((b, i) => t.set(b, i * 128));
    this.captura = null;
    this.port.postMessage({ tipo: "captura", datos: t, inicio: this.inicio }, [t.buffer]);
  }
  process(entradas) {
    const izq = entradas[0]?.[0];
    let max = 0;
    if (izq) for (let i = 0; i < izq.length; i++) { const a = Math.abs(izq[i]); if (a > max) max = a; }
    if (this.captura) { if (!this.captura.length) this.inicio = currentTime; this.captura.push(izq ? izq.slice() : new Float32Array(128)); }
    if (max > this.pico) this.pico = max;
    this.bloques++;
    if (max === 0) { this.ceros++; if (!this.enCorte) { this.enCorte = true; this.cortes++; } } else this.enCorte = false;
    if (++this.n >= 75) {
      this.port.postMessage({ tipo: "stats", ceros: this.ceros, cortes: this.cortes, pico: this.pico, bloques: this.bloques });
      this.n = this.ceros = this.cortes = this.bloques = 0; this.pico = 0;
    }
    return true;
  }
}
registerProcessor("sonda", Sonda);
