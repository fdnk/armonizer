// Recorta cada banco candidato a un archivo por instrumento.
// Uso: node scripts/preparar-bancos.mjs <carpeta-con-descargas>
// Requiere ffmpeg con libvorbis en el PATH para las variantes comprimidas (SF3).
import { readFileSync, writeFileSync, mkdirSync, rmSync, mkdtempSync } from "node:fs";
import { spawnSync } from "node:child_process";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { SoundBankLoader } from "spessasynth_core";

const src = resolve(process.argv[2] ?? "descargas");
const out = resolve(import.meta.dirname, "../public/bancos");
const tmp = mkdtempSync(join(tmpdir(), "bancos-"));
const P = { piano: 0, organo: 16, pad: 89, lead: 81 };

const fuentes = [
  { id: "generaluser", files: Object.fromEntries(Object.entries(P).map(([k, p]) => [k, ["gu/gu.sf2", p]])) },
  { id: "musescore", files: Object.fromEntries(Object.entries(P).map(([k, p]) => [k, ["ms/ms.sf3", p]])) },
  { id: "freepats", files: {
    piano: ["piano/UprightPianoKW-small-SF2-20190703/UprightPianoKW-small-20190703.sf2", null],
    organo: ["organ/DrawbarOrganEmulation-SF2-20190712/DrawbarOrganEmulation-20190712.sf2", null],
    pad: ["pad/NewAge SF2-20190730/NewAge 20190730.sf2", null],
    lead: ["lead/SynthSquare SF2-20200512/SynthSquare 20200512.sf2", null],
  } },
];

function vorbis(sample) {
  const pcm = sample.getAudioData();
  const raw = join(tmp, "s.f32"), ogg = join(tmp, "s.ogg");
  writeFileSync(raw, new Uint8Array(pcm.buffer, pcm.byteOffset, pcm.byteLength));
  const r = spawnSync("ffmpeg", ["-v", "error", "-y", "-f", "f32le", "-ar", String(sample.sampleRate), "-ac", "1", "-i", raw,
    "-map_metadata", "-1", "-c:a", "libvorbis", "-q:a", "5", ogg], { encoding: "utf8" });
  if (r.status !== 0) throw new Error(r.stderr);
  sample.setRawData(new Uint8Array(readFileSync(ogg)), pcm.length);
}

const cargar = (f) => { const b = readFileSync(join(src, f)); return SoundBankLoader.fromArrayBuffer(b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength)); };
const manifest = {};
for (const { id, files } of fuentes) {
  mkdirSync(join(out, id), { recursive: true });
  manifest[id] = {};
  for (const [inst, [file, prog]] of Object.entries(files)) {
    const bank = cargar(file);
    const keep = bank.presets.find((p) => prog === null || (p.program === prog && p.bankMSB === 0 && !p.isGMGSDrum));
    if (!keep) throw new Error(`${id}/${inst}: preset no encontrado`);
    for (const p of [...bank.presets]) if (p !== keep) bank.deletePreset(p);
    bank.removeUnusedElements();
    keep.program = P[inst]; keep.bankMSB = 0; keep.bankLSB = 0;
    const entry = { preset: keep.name, programa: P[inst], muestras: bank.samples.length };
    if (id !== "musescore") {
      const sf2 = new Uint8Array(bank.writeSF2());
      writeFileSync(join(out, id, `${inst}.sf2`), sf2);
      entry.sf2 = sf2.byteLength;
      for (const s of bank.samples) vorbis(s);
    }
    const sf3 = new Uint8Array(bank.writeSF3());
    writeFileSync(join(out, id, `${inst}.sf3`), sf3);
    entry.sf3 = sf3.byteLength;
    manifest[id][inst] = entry;
    console.log(id, inst, JSON.stringify(entry));
  }
}
rmSync(tmp, { recursive: true });
writeFileSync(join(out, "manifest.json"), JSON.stringify(manifest, null, 2));
