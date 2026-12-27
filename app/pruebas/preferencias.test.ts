import assert from "node:assert/strict";
import { test } from "node:test";
import { INICIALES, sanear } from "../src/preferencias.ts";

test("las preferencias dañadas vuelven a su valor inicial y las buenas se conservan", () => {
  for (const x of [null, 3, "x", [], { tonalidad: { tonica: 40, modo: "mayor" }, volumen: "alto", vista: 1 }]) assert.deepEqual(sanear(x), INICIALES);
  const p = sanear({ tonalidad: { tonica: 9, modo: "menor" }, instrumento: "pad", volumen: 2, otra: 1 });
  assert.deepEqual(p, { ...INICIALES, tonalidad: { tonica: 9, modo: "menor" }, instrumento: "pad" });
});
