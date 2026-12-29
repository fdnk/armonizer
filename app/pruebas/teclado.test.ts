import assert from "node:assert/strict";
import { test } from "node:test";
import { clase } from "../src/core/notas.ts";
import { type TeclaPiano, esNegra, fila, filas, teclaEn, tonicaMelodia } from "../src/core/teclado.ts";
import type { Tonalidad } from "../src/core/tonalidad.ts";

const TODAS: Tonalidad[] = (["mayor", "menor"] as const).flatMap((modo) => Array.from({ length: 12 }, (_, tonica) => ({ tonica, modo })));
const midis = (f: readonly TeclaPiano[]) => f.map((k) => k.midi).sort((a, b) => a - b);
const seguidas = (desde: number, n: number) => Array.from({ length: n }, (_, i) => desde + i);

test("dos octavas sin huecos en las 24 tonalidades, con lugar abajo y arriba de la tónica", () => {
  for (const t of TODAS) {
    const [una] = filas(t, true), todas = midis(una!), tonica = tonicaMelodia(t);
    assert.deepEqual(todas, seguidas(todas[0]!, 25));
    assert.equal(clase(tonica), t.tonica);
    // Del quinto grado grave a una octava y media sobre la tónica: ahí entran las melodías comunes.
    assert.ok(todas[0]! <= tonica - 5 && todas.at(-1)! >= tonica + 17);
    assert.ok(!esNegra(todas[0]!) && !esNegra(todas.at(-1)!));
    const [aguda, grave] = filas(t, false);
    assert.deepEqual(midis(grave!), seguidas(todas[0]!, 13));
    assert.deepEqual(midis(aguda!), seguidas(todas[12]!, 13));
  }
});
test("cada tecla es su nota real y sabe su grado", () => {
  const re = fila({ tonica: 2, modo: "mayor" }, 60, 8), de = (m: number) => re.find((k) => k.midi === m)!;
  assert.deepEqual([60, 61, 62, 65, 66].map((m) => de(m).grado), [null, 7, 1, null, 3]);
  assert.ok(de(61).negra && !de(60).negra);
});
test("el dedo encuentra la tecla; entre una de la escala y una de afuera gana la de la escala", () => {
  const doM = fila({ tonica: 0, modo: "mayor" }, 60, 8), reM = fila({ tonica: 2, modo: "mayor" }, 60, 8), en = (f: TeclaPiano[], x: number, y: number) => teclaEn(f, x, y)?.midi;
  for (const f of [doM, reM]) for (const k of f) assert.equal(en(f, k.x + k.ancho / 2, k.negra ? 0.25 : 0.8), k.midi, "el medio de cada tecla suena siempre");
  assert.equal(en(doM, 0.72, 0.3), 60, "borde de Do♯, que está afuera de Do mayor: suena Do");
  assert.equal(en(reM, 0.64, 0.3), 61, "al lado de Do♯, que es de Re mayor: suena Do♯ y no Do");
  assert.equal(en(reM, 0.98, 0.8), 62, "entre Do y Re, en Re mayor: suena Re");
  assert.equal(en(doM, 9, 0.5), undefined);
});
