import assert from "node:assert/strict";
import { test } from "node:test";
import { Metronomo } from "../src/audio/Metronomo.ts";
import { Mecanismo } from "../src/core/mecanismo.ts";
import { Grabadora } from "../src/core/progresion.ts";
import { compasesAlCerrar, tempoDeGolpes } from "../src/core/pulso.ts";

/** Reloj simulado; `atraso(n)` imita una interfaz ocupada. */
function armar(atraso: (n: number) => number = () => 0) {
  let t = 0, f: (() => void) | null = null, n = 0, golpes: { en: number; acento: boolean }[] = [];
  const m = new Metronomo({ clic: (en, acento) => { golpes.push({ en: t + en, acento }); }, cancelarClics: () => { golpes = golpes.filter((g) => g.en <= t); } },
    { bpm: 120, tiempos: 4, acento: true, volumen: 1 }, { ahora: () => t, repetir: (x) => { f = x; return 1; }, cancelar: () => { f = null; } });
  const correr = (hasta: number) => { while (t < hasta) { t = Math.min(hasta, t + 40 + atraso(n++)); f?.(); } };
  return { m, correr, golpes: () => golpes.map((g) => Math.round(g.en)), acentos: () => golpes.map((g) => g.acento) };
}
test("el pulso es exacto aunque la interfaz se demore, y acentúa el primer tiempo", () => {
  const { m, correr, golpes, acentos } = armar((n) => (n % 7 ? 0 : 90));
  m.iniciar(100); correr(5000); m.parar();
  assert.deepEqual(golpes().slice(0, 9), [100, 600, 1100, 1600, 2100, 2600, 3100, 3600, 4100]);
  assert.deepEqual(acentos().slice(0, 9), [true, false, false, false, true, false, false, false, true]);
});
test("parar descarta lo agendado", () => {
  const { m, correr, golpes } = armar(); m.iniciar(100); correr(560); m.parar(); correr(3000); assert.deepEqual(golpes(), [100]); assert.equal(m.tiempo, -1);
});
test("cambiar el tempo conserva el lugar en el compás y no repite golpes", () => {
  const { m, correr, golpes, acentos } = armar();
  m.iniciar(0); correr(1240); m.ajustar({ ...m.ajustes, bpm: 60 }); correr(4500);
  // A 1240 ms va por el tiempo 2,48: el 3 cae 520 ms después.
  assert.deepEqual(golpes(), [0, 500, 1000, 1760, 2760, 3760]); assert.equal(acentos()[4], true);
});
test("entra a compás con algo que ya suena", () => {
  const { m, correr, golpes, acentos } = armar(); correr(1300); m.iniciar(0); correr(2100); assert.deepEqual(golpes(), [1500, 2000]); assert.deepEqual(acentos(), [false, true]);
});
test("cerrar una vuelta a compás no repite el golpe", () => {
  const { m, correr, golpes, acentos } = armar(); m.iniciar(0); correr(4005); m.alinear(4000); correr(5100); assert.deepEqual(golpes().slice(-4), [3500, 4000, 4500, 5000]); assert.equal(acentos().at(-3), true);
});
test("tempo por golpes", () => {
  assert.equal(tempoDeGolpes([0]), null); assert.equal(tempoDeGolpes([0, 500, 1010, 1500]), 120);
  assert.equal(tempoDeGolpes([0, 500, 9000, 10000]), 60, "una pausa larga empieza de nuevo");
});
test("la vuelta se cierra en compases enteros", () => {
  const p = { bpm: 120, tiempos: 4 }; // compás de 2000 ms
  assert.deepEqual([300, 1900, 2000, 2400, 2700, 7900, 8100].map((t) => compasesAlCerrar(t, p)), [1, 1, 1, 1, 2, 4, 4]);
  const g = new Grabadora({ tonica: 0, modo: "mayor" }, { cero: 2000, pulso: p });
  g.tocar(0, "mayor", 74, 1950); g.tocar(7, "mayor", 74, 4010); g.tocar(5, "mayor", 74, 6020);
  const r = g.terminar(6000, "x")!;
  assert.deepEqual(r.eventos.map((e) => [e.inicio, e.duracion]), [[0, 2010], [2010, 1990]]); assert.equal(r.duracion, 4000); assert.deepEqual(r.pulso, p);
});
test("los bordes del loop se acomodan: entrar tarde y anticipar la vuelta siguiente", () => {
  const p = { bpm: 120, tiempos: 4 }, g = new Grabadora({ tonica: 0, modo: "mayor" }, { cero: 1000, pulso: p });
  g.tocar(0, "mayor", 74, 1120); g.tocar(7, "mayor", 74, 2090); g.tocar(0, "mayor", 74, 2920);
  assert.deepEqual(g.terminar(3000, "x")!.eventos.map((e) => [e.posicion, e.inicio, e.duracion]), [[0, 0, 1090], [7, 1090, 910]]);
  const s = new Grabadora({ tonica: 0, modo: "mayor" }, { cero: 0, pulso: p }); s.tocar(0, "mayor", 74, 250); s.tocar(5, "mayor", 74, 1750);
  assert.deepEqual(s.terminar(2000, "x")!.eventos.map((e) => e.inicio), [250, 1750], "una síncopa queda como se tocó");
});
test("el disco acelera, frena y calza en la muesca", () => {
  const recorrer = (grados: number) => { const m = new Mecanismo(0), p = [0]; m.destino = grados; while (!m.quieto && p.length < 3000) { m.avanzar(1); p.push(m.posicion); } return p; };
  const uno = recorrer(30), llega = uno.findIndex((x) => x >= 29.5);
  assert.ok(llega > 120 && llega < 260, `un paso tarda ${llega} ms`); assert.ok(uno.length < 420, `se detiene a los ${uno.length} ms`);
  const pasado = Math.max(...uno) - 30; assert.ok(pasado > 0.2 && pasado < 2, `rebote de ${pasado}`);
  const media = recorrer(180); assert.ok(media.length < 900 && Math.max(...media) < 182, `${media.length} ms`);
  const m = new Mecanismo(0); m.destino = 30; m.avanzar(90); const antes = m.posicion; m.destino = 60; m.avanzar(1); assert.ok(m.posicion - antes > 0.2, "sigue con la velocidad que traía");
});
