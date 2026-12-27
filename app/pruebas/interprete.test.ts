import assert from "node:assert/strict";
import { test } from "node:test";
import { Interprete } from "../src/audio/Interprete.ts";
import type { Motor } from "../src/audio/motor.ts";

function armar() {
  const sonando = new Map<string, number>(), ev: string[] = [];
  const motor: Motor = {
    iniciar: async () => {}, elegirInstrumento: async () => {}, volumen: () => {}, reanudar: async () => true, clic() {}, cancelarClics() {},
    notaOn: (p, n) => { ev.push(`+${p[0]}${n}`); sonando.set(p + n, (sonando.get(p + n) ?? 0) + 1); },
    notaOff: (p, n) => { ev.push(`-${p[0]}${n}`); sonando.delete(p + n); },
    detenerTodo: () => sonando.clear(),
  };
  let t = 0;
  return { i: new Interprete(motor, () => t), sonando, ev, pasar: (ms: number) => { t += ms; } };
}
const espera = (ms: number) => new Promise((r) => setTimeout(r, ms));

test("melodía y acorde suenan juntos aunque compartan la nota", () => {
  const { i, sonando, pasar } = armar();
  i.sonarAcorde([60, 64, 67]); i.tocar("melodia", 60); pasar(500); i.soltar("melodia", 60);
  assert.deepEqual([...sonando.keys()], ["armonia60", "armonia64", "armonia67"]);
});
test("cambiar de acorde no deja notas colgadas, aunque tengan notas en común", async () => {
  const { i, sonando, pasar } = armar();
  i.sonarAcorde([48, 52, 55]); pasar(500); i.sonarAcorde([57, 60, 64]); i.sonarAcorde([52, 55, 59]); pasar(500);
  await espera(200);
  assert.deepEqual([...sonando.keys()].sort(), ["armonia52", "armonia55", "armonia59"]);
  i.sonarAcorde([]);
  assert.equal(sonando.size, 0);
});
test("dos dedos en la misma nota: suena hasta que se levanta el último", () => {
  const { i, sonando, pasar } = armar();
  i.tocar("melodia", 60); i.tocar("melodia", 60); pasar(500);
  i.soltar("melodia", 60); assert.equal(sonando.size, 1);
  i.soltar("melodia", 60); assert.equal(sonando.size, 0);
});
test("un toque brevísimo dura el mínimo, y repetirlo no lo corta", async () => {
  const { i, sonando, ev } = armar();
  i.tocar("melodia", 60); i.soltar("melodia", 60); assert.equal(sonando.size, 1);
  i.tocar("melodia", 60); await espera(220);
  assert.equal(sonando.size, 1, "el segundo toque sigue apretado");
  i.soltar("melodia", 60); await espera(220);
  assert.equal(sonando.size, 0);
  assert.deepEqual(ev, ["+m60", "-m60", "+m60", "-m60"]);
});
test("callar suelta todo y no deja temporizadores que corten notas nuevas", async () => {
  const { i, sonando } = armar();
  i.tocar("melodia", 60); i.soltar("melodia", 60); i.callar(); assert.equal(sonando.size, 0);
  i.tocar("melodia", 60); await espera(220); assert.equal(sonando.size, 1);
});
