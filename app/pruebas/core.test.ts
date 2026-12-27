import assert from "node:assert/strict";
import { test } from "node:test";
import { SIMBOLO, acordeSobre, armonizar, midiAcorde } from "../src/core/acordes.ts";
import { clase, claseDe, texto } from "../src/core/notas.ts";
import { INTERVALOS, type Modo, type Tonalidad, escala, grado, midiMelodia, nombres, transponer } from "../src/core/tonalidad.ts";

const TODAS: Tonalidad[] = (["mayor", "menor"] as const).flatMap((modo: Modo) => Array.from({ length: 12 }, (_, tonica) => ({ tonica, modo })));
const mayor = (tonica: number): Tonalidad => ({ tonica, modo: "mayor" });
const menor = (tonica: number): Tonalidad => ({ tonica, modo: "menor" });
const escrita = (t: Tonalidad) => escala(t).map((c) => texto(nombres(t)[c]!, "inglesa")).join(" ");
const notas = (t: Tonalidad, raiz: number, dom = false) => acordeSobre(t, raiz, dom).notas.map((x) => texto(x.nombre, "inglesa")).join(" ");

test("las 24 escalas tienen 7 notas distintas y los intervalos correctos", () => {
  for (const t of TODAS) {
    const e = escala(t);
    assert.equal(new Set(e).size, 7);
    assert.deepEqual(e.map((c, i) => clase(e[(i + 1) % 7]! - c)), INTERVALOS[t.modo]);
  }
});
test("cada escala se escribe con las siete letras, sin alteraciones dobles", () => {
  for (const t of TODAS) {
    const n = escala(t).map((c) => nombres(t)[c]!);
    assert.equal(new Set(n.map((x) => x.letra)).size, 7);
    assert.ok(n.every((x) => Math.abs(x.alteracion) <= 1));
  }
});
test("los 12 nombres corresponden a su clase en todas las tonalidades", () => {
  for (const t of TODAS) nombres(t).forEach((x, c) => assert.equal(claseDe(x), c));
});
test("ortografía según la tonalidad", () => {
  assert.equal(escrita(mayor(0)), "C D E F G A B");
  assert.equal(escrita(mayor(5)), "F G A B♭ C D E");
  assert.equal(escrita(mayor(6)), "F♯ G♯ A♯ B C♯ D♯ E♯");
  assert.equal(escrita(mayor(3)), "E♭ F G A♭ B♭ C D");
  assert.equal(escrita(menor(0)), "C D E♭ F G A♭ B♭");
  assert.equal(escrita(menor(8)), "G♯ A♯ B C♯ D♯ E F♯");
});
test("un giro es un semitono; Do mayor más dos es Re mayor; doce vuelve al inicio", () => {
  for (const t of TODAS) {
    assert.deepEqual(escala(transponer(t, 1)), escala(t).map((c) => clase(c + 1)));
    assert.deepEqual(transponer(t, 12), t);
    assert.deepEqual(transponer(transponer(t, 5), -5), t);
  }
  assert.deepEqual(transponer(mayor(0), 2), mayor(2));
});
test("al transponer, los acordes conservan calidad, grado e intervalos", () => {
  for (const t of TODAS) for (const dom of [false, true]) for (const k of [-3, 1, 7]) for (let c = 0; c < 12; c++) {
    const a = acordeSobre(t, c, dom), b = acordeSobre(transponer(t, k), c + k, dom);
    assert.equal(b.calidad, a.calidad); assert.equal(b.grado, a.grado); assert.equal(b.dominanteMayor, a.dominanteMayor);
    assert.deepEqual(b.notas.map((x) => x.clase), a.notas.map((x) => clase(x.clase + k)));
  }
});
test("construcción y escritura de las tríadas de ejemplo", () => {
  assert.equal(notas(mayor(0), 0), "C E G");
  assert.equal(notas(menor(0), 0), "C E♭ G");
  assert.equal(notas(mayor(0), 11), "B D F");
  assert.equal(notas(menor(9), 4), "E G B");
  assert.equal(notas(menor(9), 4, true), "E G♯ B");
});
test("los acordes de la escala usan solo notas de la escala", () => {
  for (const t of TODAS) for (const c of escala(t)) for (const x of acordeSobre(t, c).notas) assert.notEqual(grado(t, x.clase), null);
});
test("armonización: + − − + + − ° en mayor y − ° + − − + + en menor", () => {
  const signos = (t: Tonalidad) => { const a = armonizar(t); return escala(t).map((c) => SIMBOLO[a[c]!.calidad]).join(""); };
  for (const t of TODAS) assert.equal(signos(t), t.modo === "mayor" ? "+−−++−°" : "−°+−−++");
});
test("la dominante mayor agrega la sensible, solo en el quinto grado menor", () => {
  for (const t of TODAS) {
    const sin = armonizar(t), con = armonizar(t, true), v = clase(t.tonica + 7);
    for (let c = 0; c < 12; c++) if (t.modo === "mayor" || c !== v) assert.deepEqual(con[c], sin[c]);
    if (t.modo === "menor") {
      const tercera = con[v]!.notas[1]!;
      assert.equal(tercera.clase, clase(t.tonica - 1));
      assert.equal(tercera.nombre.letra, (nombres(t)[t.tonica]!.letra + 6) % 7, "la sensible se escribe con la letra anterior a la tónica");
    }
  }
});
test("las cinco notas cromáticas ofrecen un acorde mayor experimental de escritura simple", () => {
  for (const t of TODAS) {
    const extra = armonizar(t).filter((a) => a.grado === null);
    assert.equal(extra.length, 5);
    for (const a of extra) { assert.equal(a.calidad, "mayor"); assert.ok(a.notas.every((x) => Math.abs(x.nombre.alteracion) <= 1)); }
  }
  assert.equal(notas(mayor(0), 3), "E♭ G B♭");
});
test("registro: la melodía sube desde la tónica y el acorde coincide con sus clases", () => {
  for (const t of TODAS) {
    const m = escala(t).map((c) => midiMelodia(t, c));
    assert.ok(m.every((x, i) => i === 0 || x > m[i - 1]!));
    assert.ok(m[0]! >= 57 && m[0]! <= 68);
    for (let c = 0; c < 12; c++) assert.equal(clase(midiMelodia(t, c)), c);
    for (const a of armonizar(t, true)) assert.deepEqual(midiAcorde(a).map(clase), a.notas.map((x) => x.clase));
  }
  assert.equal(midiMelodia(mayor(0), 0), 60);
});
