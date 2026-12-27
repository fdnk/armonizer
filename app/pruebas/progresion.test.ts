import assert from "node:assert/strict";
import { test } from "node:test";
import { Interprete } from "../src/audio/Interprete.ts";
import { Reproductor } from "../src/audio/Reproductor.ts";
import type { Motor } from "../src/audio/motor.ts";
import { acordeSobre, armonizar } from "../src/core/acordes.ts";
import { funcionDe } from "../src/core/funciones.ts";
import { EJEMPLOS, Grabadora, type Progresion, acordeDeEvento, sanearProgresiones } from "../src/core/progresion.ts";

const DO = { tonica: 0, modo: "mayor" } as const;
function grabar(): Progresion {
  const g = new Grabadora(DO);
  g.tocar(0, "mayor", 74, 5000); g.tocar(9, "menor", 74, 6000); g.soltar(6500); g.tocar(7, "mayor", 74, 7000);
  return g.terminar(8000, "a")!;
}
/** Reloj simulado; `atraso` imita temporizadores que llegan tarde. */
function armar(atraso = 0) {
  let t = 0, cola: { f: () => void; en: number }[] = [];
  const on: [number, number][] = [], sonando = new Set<number>();
  const motor: Motor = { iniciar: async () => {}, elegirInstrumento: async () => {}, volumen() {}, reanudar: async () => true, clic() {}, cancelarClics() {}, detenerTodo: () => sonando.clear(),
    notaOn: (p, n) => { assert.equal(p, "base"); on.push([t, n]); sonando.add(n); }, notaOff: (_, n) => { sonando.delete(n); } };
  const r = new Reproductor(new Interprete(motor, () => t), { ahora: () => t, esperar: (f, ms) => { const x = { f, en: t + ms + atraso }; cola.push(x); return x; }, cancelar: (x) => { cola = cola.filter((y) => y !== x); } });
  const correr = (hasta: number) => { for (;;) { const x = cola.filter((y) => y.en <= hasta).sort((a, b) => a.en - b.en)[0]; if (!x) break; cola.splice(cola.indexOf(x), 1); t = Math.max(t, x.en); x.f(); } t = hasta; };
  return { r, on, sonando, correr, dormir: (ms: number) => { t += ms; } };
}

test("graba acorde, inicio, duración e intensidad, desde el primer acorde", () => {
  const p = grabar();
  assert.deepEqual(p.eventos.map((e) => [e.posicion, e.calidad, e.inicio, e.duracion, e.intensidad]), [[0, "mayor", 0, 1000, 74], [9, "menor", 1000, 500, 74], [7, "mayor", 2000, 1000, 74]]);
  assert.equal(p.duracion, 3000);
  assert.equal(new Grabadora(DO).terminar(10, "x"), null);
});
test("una base grabada en Do se toca igual en cualquier tonalidad", () => {
  const p = grabar();
  assert.deepEqual(p.eventos.map((e) => acordeDeEvento(e, { tonica: 2, modo: "mayor" }).raiz), [2, 11, 9]);
  assert.deepEqual(acordeDeEvento(p.eventos[1]!, DO), armonizar(DO)[9]);
  const la = { tonica: 9, modo: "menor" } as const;
  assert.deepEqual(acordeDeEvento(EJEMPLOS[1]!.eventos[3]!, la), armonizar(la, true)[4]);
});
test("al cambiar de modo, cada acorde pasa al mismo grado; los ajenos quedan igual", () => {
  const ev = (posicion: number, calidad: "mayor" | "menor" | "disminuido") => ({ posicion, calidad, inicio: 0, duracion: 100, intensidad: 74 });
  const pasar = (e: ReturnType<typeof ev>, de: "mayor" | "menor") => { const a = acordeDeEvento(e, { tonica: 0, modo: de === "mayor" ? "menor" : "mayor" }, de); return [a.raiz, a.calidad]; };
  assert.deepEqual([ev(0, "mayor"), ev(9, "menor"), ev(5, "mayor"), ev(7, "mayor"), ev(11, "disminuido")].map((e) => pasar(e, "mayor")), [[0, "menor"], [8, "mayor"], [5, "menor"], [7, "menor"], [10, "mayor"]]);
  assert.deepEqual([ev(0, "menor"), ev(3, "mayor"), ev(7, "mayor")].map((e) => pasar(e, "menor")), [[0, "mayor"], [4, "menor"], [7, "mayor"]]);
  assert.deepEqual([ev(3, "mayor"), ev(2, "mayor")].map((e) => pasar(e, "mayor")), [[3, "mayor"], [2, "mayor"]]);
});
test("función de cada acorde: la ola en menor es solo el quinto mayor", () => {
  const f = (t: { tonica: number; modo: "mayor" | "menor" }) => armonizar(t).map((a) => funcionDe(a, t.modo)).filter(Boolean).join(" ");
  assert.equal(f(DO), "puerto viaje paso viaje ola isla ola");
  assert.equal(f({ tonica: 0, modo: "menor" }), "puerto viaje isla viaje paso viaje paso");
  assert.equal(funcionDe(acordeSobre({ tonica: 9, modo: "menor" }, 4, true), "menor"), "ola"); assert.equal(funcionDe(armonizar(DO)[1]!, "mayor"), null);
});
test("reproduce en bucle sin que los atrasos se acumulen", () => {
  const { r, on, correr } = armar(12);
  r.iniciar(grabar(), DO); correr(30_100);
  const inicios = on.filter(([, n]) => n === 48).map(([t]) => t);
  assert.equal(inicios.length, 11);
  inicios.forEach((t, i) => assert.ok(t - i * 3000 >= 0 && t - i * 3000 <= 12, `vuelta ${i}: ${t}`));
});
test("sin repetir toca una vuelta, y parar deja todo en silencio", () => {
  const a = armar(); a.r.repetir = false; let fin = false; a.r.alCambiar = (i) => { fin = i === null; };
  a.r.iniciar(grabar(), DO); a.correr(2999); assert.equal(a.sonando.size, 3); a.correr(3300); assert.equal(a.sonando.size, 0); assert.ok(fin && !a.r.sonando);
  const b = armar(); b.r.iniciar(grabar(), DO); b.correr(1200); b.r.parar(); b.correr(9000); assert.equal(b.sonando.size, 0); assert.equal(b.on.length, 6);
});
test("transponer cambia el acorde que suena y conserva el pulso", () => {
  const { r, on, sonando, correr } = armar();
  r.iniciar(grabar(), DO); correr(500); r.transponer({ tonica: 2, modo: "mayor" });
  assert.deepEqual([...sonando].sort(), [50, 54, 57]); correr(1000);
  assert.deepEqual(on.at(-3), [1000, 59]);
});
test("después de dormir retoma la vuelta actual sin tocar lo atrasado", () => {
  const { r, on, correr, dormir } = armar();
  r.iniciar(grabar(), DO); correr(100); dormir(600_000); correr(600_200);
  assert.ok(on.length < 20, `${on.length} notas`);
});
test("lo guardado se valida", () => {
  const p = grabar();
  assert.deepEqual(sanearProgresiones(JSON.parse(JSON.stringify([p, { id: 3 }, null, { ...p, eventos: [] }, { ...p, duracion: null }]))), [p]);
  assert.deepEqual(sanearProgresiones({}), []);
});
