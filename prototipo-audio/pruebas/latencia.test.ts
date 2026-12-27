import test from "node:test";
import assert from "node:assert/strict";
import { inicioDeTono, medirGolpeANota } from "../src/medicion/latencia.ts";

let semilla = 7;
const azar = () => ((semilla = (semilla * 16807) % 2147483647) / 2147483647) * 2 - 1;
const HZ = 1046.5;

function senal(sr: number, golpe: number | null, nota: number | null, ataque: number, ruido: number): Float32Array {
  const x = new Float32Array(sr);
  for (let i = 0; i < x.length; i++) {
    const t = i / sr;
    x[i] = ruido * azar() + 0.01 * Math.sin(2 * Math.PI * 100 * t);
    if (golpe !== null && t >= golpe) x[i]! += 0.4 * azar() * Math.exp(-(t - golpe) / 0.004);
    if (nota !== null && t >= nota) x[i]! += 0.2 * Math.min(1, (t - nota) / ataque) * Math.sin(2 * Math.PI * HZ * t);
  }
  return x;
}

for (const sr of [44100, 48000]) for (const real of [15, 30, 60, 120, 250]) {
  test(`golpe → nota de ${real} ms a ${sr} Hz`, () => {
    const r = medirGolpeANota(senal(sr, 0.4, 0.4 + real / 1000, 0.002, 0.002), sr, HZ);
    assert.ok(r, "sin resultado");
    assert.ok(Math.abs(r.ms - real) <= 4, `midió ${r.ms}`);
  });
}
test("sin golpe no inventa un valor", () => assert.equal(medirGolpeANota(senal(48000, null, 0.5, 0.002, 0.002), 48000, HZ), null));
test("sin nota no inventa un valor", () => assert.equal(medirGolpeANota(senal(48000, 0.4, null, 0.002, 0.002), 48000, HZ), null));
test("inicio de tono", () => {
  const s = inicioDeTono(senal(48000, null, 0.3, 0.002, 0.002), 48000, HZ);
  assert.ok(s !== null && Math.abs(s - 0.3) < 0.004, String(s));
});
