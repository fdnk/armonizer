// Prueba la app compilada en un Chrome real. Uso: npm run build && node pruebas/interfaz.mjs [carpeta de capturas]
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { extname, join } from "node:path";
import { fileURLToPath } from "node:url";

const salida = process.argv[2] ?? join(tmpdir(), "armonizer-capturas"); mkdirSync(salida, { recursive: true });
const dist = fileURLToPath(new URL("../dist/", import.meta.url));
const TIPOS = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".svg": "image/svg+xml", ".png": "image/png", ".woff2": "font/woff2", ".webmanifest": "application/manifest+json" };
const servidor = createServer(async (q, r) => {
  const ruta = decodeURIComponent(new URL(q.url, "http://x").pathname);
  try { const f = join(dist, ruta.endsWith("/") ? ruta + "index.html" : ruta); const d = await readFile(f); r.writeHead(200, { "content-type": TIPOS[extname(f)] ?? "application/octet-stream" }); r.end(d); }
  catch { r.writeHead(404); r.end(); }
});
await new Promise((r) => servidor.listen(0, "127.0.0.1", r));
const URL_APP = `http://127.0.0.1:${servidor.address().port}/`;
const chromes = [];
/** Un Chrome por parte: en un mismo navegador, las pestañas de atrás frenan sus animaciones y temporizadores. */
async function lanzar() {
  const chrome = spawn(process.env.CHROME ?? "C:/Program Files/Google/Chrome/Application/chrome.exe", ["--headless=new", "--mute-audio", "--remote-debugging-port=0", `--user-data-dir=${mkdtempSync(join(tmpdir(), "armonizer-"))}`, "--no-first-run", "about:blank"], { stdio: ["ignore", "ignore", "pipe"] });
  chromes.push(chrome);
  return new Promise((r) => { let t = ""; chrome.stderr.on("data", (d) => { t += d; const m = /127\.0\.0\.1:(\d+)/.exec(t); if (m) r(m[1]); }); });
}
const w = (ms) => new Promise((r) => setTimeout(r, ms));

async function abrir({ ancho = 360, alto = 700, nativo = false, guardado } = {}) {
  const puerto = await lanzar();
  const t = await (await fetch(`http://127.0.0.1:${puerto}/json/new?about:blank`, { method: "PUT" })).json();
  const ws = new WebSocket(t.webSocketDebuggerUrl); await new Promise((r) => { ws.onopen = r; });
  let id = 0; const espera = new Map(), errores = [];
  ws.onmessage = (m) => { const d = JSON.parse(m.data); if (d.id) espera.get(d.id)(d.result ?? d);
    if (d.method === "Runtime.exceptionThrown") errores.push(d.params.exceptionDetails.exception?.description ?? d.params.exceptionDetails.text);
    if (d.method === "Runtime.consoleAPICalled" && d.params.type === "error") errores.push(d.params.args.map((a) => a.value ?? a.description).join(" ")); };
  const cmd = (method, params = {}) => new Promise((r) => { espera.set(++id, r); ws.send(JSON.stringify({ id, method, params })); });
  const js = async (e) => { const r = await cmd("Runtime.evaluate", { expression: e, awaitPromise: true, userGesture: true, returnByValue: true }); if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description); return r.result.value; };
  await cmd("Runtime.enable"); await cmd("Page.enable"); await cmd("Emulation.setFocusEmulationEnabled", { enabled: true });
  const medir = (an, al) => cmd("Emulation.setDeviceMetricsOverride", { width: an, height: al, deviceScaleFactor: 2, mobile: an < 900 });
  await medir(ancho, alto); await cmd("Emulation.setTouchEmulationEnabled", { enabled: true, maxTouchPoints: 5 });
  await cmd("Page.addScriptToEvaluateOnNewDocument", { source: nativo
    ? "window.ev=[];window.clics=[];window.MotorNativo={clic:(en,a)=>clics.push({en:performance.now()+en,a}),cancelarClics:()=>{clics=clics.filter(c=>c.en<=performance.now())},iniciar:()=>'',nota:(i,c,m,v)=>ev.push(['on',i,c,m]),soltar:(c,m)=>ev.push(['off',c,m]),silencio:()=>ev.push(['silencio']),volumen(){}}"
    : "{const c=AudioNode.prototype.connect;AudioNode.prototype.connect=function(d,...r){if(d instanceof AudioDestinationNode&&!window.an){window.an=new AnalyserNode(this.context,{fftSize:32768});c.call(this,window.an)}return c.call(this,d,...r)};window.golpes=()=>{const x=new Float32Array(32768);an.getFloatTimeDomainData(x);const r=[];let s=9999;x.forEach((v,i)=>{if(Math.abs(v)<.002)s++;else{if(s>4000&&i>200)r.push(i*1000/an.context.sampleRate);s=0}});return r};window.pico=()=>{const x=new Float32Array(32768);an.getFloatTimeDomainData(x);return x.reduce((a,b)=>Math.max(a,Math.abs(b)),0)}}" });
  // Para imitar un teléfono lento o el servidor de compilación.
  if (process.env.FRENO) await cmd("Emulation.setCPUThrottlingRate", { rate: +process.env.FRENO });
  await cmd("Page.navigate", { url: URL_APP }); await w(700);
  // Recién cuando la app ya abrió: al arrancar guarda sus valores y pisaría estos.
  if (guardado) { for (let i = 0; i < 100 && !(await js("!!document.querySelector('.principal')")); i++) await w(50); await w(200); await js(`localStorage["armonizer.preferencias"]=${JSON.stringify(JSON.stringify(guardado))}`); await cmd("Page.reload"); await w(700); }
  const centro = (sel) => js(`(()=>{const e=document.querySelector(${JSON.stringify(sel)});const r=(e.querySelector?.('.cara')??e).getBoundingClientRect();return {x:r.x+r.width/2,y:r.y+r.height/2,w:r.width,h:r.height}})()`);
  const dedos = async (type, ...sels) => cmd("Input.dispatchTouchEvent", { type, touchPoints: await Promise.all(sels.map(async ([sel, n]) => ({ ...(({ x, y }) => ({ x, y }))(await centro(sel)), id: n }))) });
  const tocar = async (sel) => { for (let i = 0; i < 40 && !(await js(`!!document.querySelector(${JSON.stringify(sel)})`)); i++) await w(50); await dedos("touchStart", [sel, 1]); await w(40); await dedos("touchEnd"); await w(80); };
  const foto = async (n) => writeFileSync(join(salida, n + ".png"), Buffer.from((await cmd("Page.captureScreenshot")).data, "base64"));
  return { cmd, js, medir, centro, dedos, tocar, foto, errores, texto: (s) => js(`document.querySelector(${JSON.stringify(s)}).textContent`), cerrar: () => { ws.close(); return fetch(`http://127.0.0.1:${puerto}/json/close/${t.id}`); } };
}
const N = (c) => `[data-midi="${60 + c}"]`, A = (c) => `[data-acorde="${c}"]`, X = "[data-extra]";
const ARMONIA = ".modo button:nth-child(1)", MELODIA = ".modo button:nth-child(2)", REC = ".grabar", TOCAR = ".tocar", BPM = ".tempo-boton", CERRAR = ".hoja[open] [aria-label=Cerrar]";
const resultados = [];
const prueba = async (nombre, f) => { try { await f(); resultados.push([true, nombre]); console.log("✔", nombre); } catch (e) { resultados.push([false, nombre]); console.log("✖", nombre, "\n  ", e.message.split("\n").slice(0, 6).join("\n   ")); } };

async function entrar({ antes, guardado } = {}) {
  const p = await abrir({ nativo: true, guardado });
  const ev = async () => { const r = await p.js("ev.splice(0)"); return r.map((e) => e.join(" ")); };
  /** Hora del reloj en que está cada nota: 0 es arriba. Se mira la luz, que está siempre. */
  const hora = async (c) => { const n = await p.centro(`[data-led="${c}"] .luz`), d = await p.centro(".cuerpo"); return Math.round((Math.atan2(n.x - d.x, d.y - n.y) * 180 / Math.PI + 360) % 360) / 30 % 12; };
  /** Arrastra la rueda con el dedo, en grados. */
  const girar = async (grados, foto) => {
    const c = await p.centro(".cuerpo"), en = (g) => [{ x: c.x + c.w * 0.18 * Math.cos(g * Math.PI / 180), y: c.y + c.w * 0.18 * Math.sin(g * Math.PI / 180), id: 1 }], d = Math.sign(grados) * 5;
    await p.cmd("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: en(-100) });
    for (let g = d; Math.abs(g) <= Math.abs(grados); g += d) { await p.cmd("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: en(-100 + g) }); await w(12); }
    // Las medidas se toman antes de levantar el dedo; la captura no, porque Chrome agrega un movimiento falso.
    const durante = await p.js("[document.querySelectorAll('.paso').length,document.querySelector('.centro').textContent]");
    await p.cmd("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] }); if (foto) await p.foto(foto); await w(700); return durante;
  };
  const tonalidad = async (n, modo) => { await p.tocar(".elegir-tono"); await w(300); if (modo) await p.tocar(`.hoja[open] .opciones button:nth-child(${modo})`); if (n) { await p.tocar(`.tonicas button:nth-child(${n})`); await w(900); } };
  await antes?.(p); await p.tocar(".principal"); await w(100);
  return { p, ev, hora, girar, tonalidad };
}
const cerrar = async (p, parte) => { await prueba(`sin errores en la consola (${parte})`, async () => assert.deepEqual(p.errores, [])); await p.cerrar(); };
async function interaccion() {
  const { p, ev, hora, girar, tonalidad } = await entrar({ antes: (p) => p.foto("1-bienvenida") });
  const prendidas = () => p.js("[...document.querySelectorAll('.led.fundamental,.led.tercera,.led.quinta')].map(e=>+e.dataset.led)");
  await prueba("Armonía: solo los siete acordes de la escala, con nombre y símbolo", async () => {
    await p.foto("2-armonia"); assert.deepEqual(await p.js("[...document.querySelectorAll('[data-acorde]')].map(e=>e.textContent)"), ["Do", "Rem", "Mim", "Fa", "Sol", "Lam", "Si°"]);
    assert.equal(await p.js("document.querySelectorAll('[data-acorde] .simbolo').length"), 7); assert.equal(await p.js("document.querySelectorAll('.led').length"), 12); assert.equal(await p.js("document.querySelectorAll('[data-extra]').length"), 0);
  });
  await prueba("un acorde sigue hasta tocar otro o el centro, y prende sus luces", async () => {
    await ev(); await p.tocar(A(9)); await w(250); await p.foto("3-acorde"); assert.deepEqual(await ev(), ["on 2 1 57", "on 2 1 60", "on 2 1 64"]); assert.deepEqual(await prendidas(), [0, 4, 9]); assert.match(await p.texto(".explica"), /La fundamental.*Do tercera.*Mi quinta/);
    await p.tocar(A(5)); await w(250); assert.equal((await ev()).filter((x) => x.startsWith("off")).length, 3); assert.match(await p.texto(".centro"), /Fa.*cortar/);
    await p.tocar(".centro"); await w(250); assert.deepEqual((await ev()).map((x) => x.slice(0, 3)), ["off", "off", "off"]); assert.deepEqual(await prendidas(), []);
    await p.tocar(A(0)); await p.tocar(A(0)); await w(250); assert.deepEqual(await prendidas(), [], "el mismo botón también corta"); await ev();
  });
  await prueba("girar cambia la tónica; con algo sonando queda fija y lo explica", async () => {
    await p.js("window.rec=[];(function f(){rec.push([performance.now(),+document.querySelector('.poligono').dataset.giro]);if(rec.length<900)requestAnimationFrame(f)})()");
    const d = await girar(-50, "4-girando"); assert.equal(d[0], 12); assert.match(d[1], /Re.*soltá/); assert.match(await p.texto(".elegir-tono"), /Re mayor/); assert.equal(await hora(2), 0); assert.deepEqual(await ev(), [], "no toca nada");
    assert.equal(await p.js("document.querySelectorAll('[data-acorde]').length"), 7); await p.foto("5-en-re");
    await p.tocar(A(2)); await ev(); await girar(60); assert.match(await p.texto(".elegir-tono"), /Re mayor/); assert.equal(await hora(2), 0); assert.match(await p.texto(".explica"), /cortá el acorde/); assert.equal((await prendidas()).length, 3, "arrastrar no corta");
    await p.tocar(".centro"); await girar(62); assert.match(await p.texto(".elegir-tono"), /Do mayor/); assert.equal(await hora(0), 0);
  });
  await prueba("elegir tonalidad de la lista hace girar la rueda hasta la tónica", async () => {
    await p.js("rec.length=0"); await p.js("(function f(){rec.push([performance.now(),+document.querySelector('.poligono').dataset.giro]);if(rec.length<400)requestAnimationFrame(f)})()"); await tonalidad(4);
    const m = (await p.js("rec")).filter((x, i, l) => i && (x[1] !== l[i - 1][1] || (l[i + 1] && l[i + 1][1] !== x[1]))), g = m.map((x) => x[1]); console.log(`   tres pasos: ${Math.round(m.at(-1)[0] - m[0][0])} ms, ${m.length} cuadros`);
    assert.ok(g.some((x) => x < -10 && x > -80), "se ve el recorrido"); assert.equal(g.at(-1), -90); assert.match(await p.texto(".elegir-tono"), /Mi♭ mayor/); assert.equal(await hora(3), 0);
  });
  await prueba("La menor: el quinto grado mayor va por fuera", async () => {
    await tonalidad(10, 2); assert.match(await p.texto(".elegir-tono"), /La menor/); await ev(); await p.tocar(X); await w(250); await p.foto("6-menor");
    assert.deepEqual(await ev(), ["on 2 1 52", "on 2 1 56", "on 2 1 59"]); assert.match(await p.texto(".explica"), /Sol♯ tercera.*volver al puerto/); assert.equal(await p.js("document.querySelectorAll('.acorde.activo').length"), 1, "Mim no se prende"); assert.deepEqual(await prendidas(), [4, 8, 11]);
    await p.tocar(".centro"); await tonalidad(1, 1); await ev();
  });
  await p.tocar(MELODIA); await w(100); await p.foto("7-melodia");
  await prueba("Melodía: las dos octavas del piano responden, cada tecla con su nota", async () => {
    await ev(); for (let c = -5; c <= 19; c++) await p.tocar(N(c)); await w(250);
    const e = await ev(); assert.deepEqual(e.filter((x) => x.startsWith("on")), Array.from({ length: 25 }, (_, c) => `on 0 0 ${55 + c}`)); assert.equal(e.filter((x) => x.startsWith("off")).length, 25);
    assert.deepEqual(await p.js("[...document.querySelectorAll('.fila:last-child .propia')].map(e=>e.textContent)"), ["VSol", "VILa", "VIISi", "IDo", "IIRe", "IIIMi", "IVFa", "VSol"]);
  });
  await prueba("deslizar el dedo pasa de una tecla a otra; la rueda no toca notas", async () => {
    await ev(); await p.dedos("touchStart", [N(0), 1]); await p.dedos("touchMove", [N(2), 1]); await p.dedos("touchMove", [N(4), 1]); await p.dedos("touchEnd"); await w(250);
    const e = await ev(); assert.deepEqual(e.filter((x) => x.startsWith("on")), ["on 0 0 60", "on 0 0 62", "on 0 0 64"]); assert.equal(e.filter((x) => x.startsWith("off")).length, 3);
    await p.tocar('[data-vertice="4"]'); await w(200); assert.deepEqual(await ev(), []);
  });
  await prueba("en Re mayor, Do y Fa quedan grises, y Do♯ y Fa♯ son de la escala", async () => {
    await girar(-60); assert.match(await p.texto(".elegir-tono"), /Re mayor/); await p.foto("8-melodia-re");
    assert.deepEqual(await p.js("[60,61,65,66].map(m=>document.querySelector(`[data-midi='${m}']`).classList.contains('propia'))"), [false, true, false, true]);
    await girar(60); await ev();
  });
  await prueba("tres dedos a la vez en melodía, y se sueltan por separado", async () => {
    await p.dedos("touchStart", [N(0), 1]); await p.dedos("touchStart", [N(0), 1], [N(4), 2]); await p.dedos("touchStart", [N(0), 1], [N(4), 2], [N(9), 3]); await w(200);
    assert.equal(await p.js("document.querySelectorAll('.tecla.suena').length"), 3);
    await p.dedos("touchEnd", [N(0), 1]); await w(50); assert.equal(await p.js("document.querySelectorAll('.tecla.suena').length"), 2);
    await p.dedos("touchEnd"); await w(250); const e = await ev(); assert.equal(e.length, 6); assert.equal(await p.js("document.querySelectorAll('.tecla.suena').length"), 0);
  });
  await prueba("teclado: Enter toca y suelta una nota; Atrás cierra el panel", async () => {
    await ev(); await p.js(`document.querySelector('${N(9)}').focus()`);
    await p.cmd("Input.dispatchKeyEvent", { type: "keyDown", key: "Enter", code: "Enter", windowsVirtualKeyCode: 13 }); await w(200); await p.cmd("Input.dispatchKeyEvent", { type: "keyUp", key: "Enter", code: "Enter", windowsVirtualKeyCode: 13 }); await w(50);
    assert.deepEqual(await ev(), ["on 0 0 69", "off 0 69"]);
    await p.tocar(".cabecera .redondo"); await w(300); await p.foto("9-mas"); assert.equal(await p.js("armonizerAtras()"), true); await w(50); assert.equal(await p.js("armonizerAtras()"), false); assert.equal(await p.js("document.querySelectorAll('dialog[open]').length"), 0);
  });
  await prueba("cada pantalla tiene su instrumento, y las preferencias siguen al volver a abrir", async () => {
    await p.tocar(".elegir-sonido"); await w(300); await p.foto("10-instrumento"); await p.tocar(".instrumentos button:nth-child(4)"); await w(200); assert.equal(await p.texto(".elegir-sonido"), "Lead"); await p.tocar(ARMONIA); await w(100); assert.equal(await p.texto(".elegir-sonido"), "Pad"); await p.tocar(MELODIA);
    await tonalidad(10); await p.cmd("Page.reload"); await w(700); await p.tocar(".principal"); await w(200);
    assert.match(await p.texto(".elegir-tono"), /La mayor/); assert.equal(await p.texto(".elegir-sonido"), "Lead"); assert.equal(await hora(9), 0);
  });
  await cerrar(p, "tocar");
}
async function bases() {
  const { p, ev, hora, girar, tonalidad } = await entrar({ guardado: { metronomo: { bpm: 200, tiempos: 3, acento: true, volumen: 0.7 } } });
  const faltan = async (t) => w(Math.max(0, t - (await p.js("performance.now()")))), guardadas = () => p.js("JSON.parse(localStorage['armonizer.bases'])");
  await prueba("grabar: si faltó un poco, se completa el compás y repite", async () => {
    await p.tocar(REC); assert.match(await p.texto(".transporte"), /Cancelar/); await p.tocar(".transporte button"); assert.match(await p.texto(".transporte"), /Rec/); await p.js("clics=[]"); await p.tocar(REC); await w(100); await p.foto("11-cuenta"); assert.match(await p.texto(".centro"), /[123]preparate/); await ev();
    // Compás de 900 ms: entra sobre el uno y pide cerrar a mitad del segundo compás.
    const uno = (await p.js("clics[0].en")) + 900; await faltan(uno - 20); await p.tocar(A(0)); await faltan(uno + 850); await p.tocar(A(9)); await faltan(uno + 1300); await p.foto("12-grabando"); assert.match(await p.texto(".explica"), /Compás 2/); await p.tocar(".terminar");
    await faltan(uno + 1950); assert.match(await p.texto(".transporte"), /Parar/); const [b] = await guardadas(); assert.equal(Math.round(b.duracion), 1800); assert.deepEqual(b.pulso, { bpm: 200, tiempos: 3 }); assert.equal(b.eventos[0].inicio, 0); assert.equal(b.eventos.length, 2);
    assert.equal(await p.js("document.querySelectorAll('.tempo-boton.encendido').length"), 0, "el metrónomo se apaga"); await ev(); await w(2800); const e = (await ev()).filter((x) => x.startsWith("on 2 2")); assert.ok(e.length >= 6, "sigue en bucle: " + e.length);
  });
  await prueba("grabar: si se pasó un poco, lo que sobra se elimina", async () => {
    await p.js("clics=[]"); await p.tocar(REC); const uno = (await p.js("clics[0].en")) + 900; await faltan(uno - 20); await p.tocar(A(5)); await faltan(uno + 940); await p.tocar(".terminar"); await w(100);
    assert.match(await p.texto(".transporte"), /Parar/); const [b] = await guardadas(); assert.equal(Math.round(b.duracion), 900); assert.equal(b.eventos.length, 1); assert.equal(Math.round(b.eventos[0].duracion), 900);
    await p.tocar(TOCAR); await p.tocar(".cabecera .redondo"); await w(300); await p.tocar("[aria-label='Borrar esta base']"); await p.tocar(".bases li:first-child button"); await w(300);
  });
  await prueba("Melodía sobre la base: las luces siguen el acorde y la rueda queda fija hasta parar", async () => {
    await p.tocar(MELODIA); await p.tocar(TOCAR); await w(150); await ev(); await p.tocar(N(2)); await w(50); await p.foto("14-melodia-sobre-base"); assert.match(await p.texto(".explica"), /Re, grado II: fuera del acorde/); assert.equal(await p.js("document.querySelectorAll('.led.quinta').length"), 1); assert.deepEqual(await p.js("[...document.querySelectorAll('.fila:last-child .tecla:is(.fundamental,.tercera,.quinta) b')].map(e=>e.textContent)"), ["V", "I", "III", "V"]); assert.ok((await ev()).includes("on 0 0 62"));
    await girar(-60); assert.match(await p.texto(".explica"), /pará la base/); assert.equal(await hora(0), 0);
    await p.tocar(TOCAR); await w(250); await ev(); await w(900); assert.deepEqual(await ev(), [], "parar deja silencio");
    await girar(-60); assert.match(await p.texto(".elegir-tono"), /Re mayor/); assert.match(await p.texto(".tira"), /ReSim/); await p.tocar(TOCAR); await w(150); assert.ok((await ev()).includes("on 2 2 50"), "la base se transporta"); await p.tocar(TOCAR); await girar(60);
  });
  await prueba("de mayor a menor: avisa, adapta los acordes y se puede volver", async () => {
    const antes = JSON.stringify(await guardadas()); await tonalidad(0, 2); await w(300); await p.foto("15-aviso"); assert.match(await p.texto(".hoja[open]"), /¿Pasar a Do menor\?.*DoLam.*DomLa♭/); await p.tocar(".hoja[open] .par button:nth-child(1)"); await w(200); assert.match(await p.texto(".elegir-tono"), /Do mayor/);
    await tonalidad(0, 2); await w(300); await p.tocar(".hoja[open] .par button:nth-child(2)"); await w(200); assert.match(await p.texto(".elegir-tono"), /Do menor/); assert.match(await p.texto(".tira"), /DomLa♭/); await ev(); await p.tocar(TOCAR); await w(100); assert.ok((await ev()).includes("on 2 2 51")); await p.tocar(TOCAR);
    await tonalidad(0, 1); await w(300); await p.tocar(".hoja[open] .par button:nth-child(2)"); await w(200); assert.match(await p.texto(".tira"), /DoLam/); assert.equal(JSON.stringify(await guardadas()), antes);
  });
  await prueba("metrónomo: controles, pulso parejo, y la base sigue el tempo", async () => {
    const poner = (v) => p.js(`(()=>{const e=document.querySelector('[aria-label=Tempo]');Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(e,'${v}');e.dispatchEvent(new Event('input',{bubbles:true}))})()`);
    await p.tocar(BPM); await w(300); await p.foto("16-metronomo"); await poner(199); await p.tocar("[aria-label='Más rápido']"); await p.tocar(".hoja[open] .opciones button:nth-child(2)"); assert.match(await p.texto(".tempo"), /200/);
    await p.js("clics=[]"); await p.tocar(".hoja[open] .par button:nth-child(1)"); await w(2000);
    const c = await p.js("clics"), T = c.slice(1).map((x, i) => x.en - c[i].en); assert.ok(c.length >= 6 && T.every((x) => Math.abs(x - 300) < 1), T.join(" ")); assert.deepEqual(c.slice(0, 6).map((x) => x.a), [true, false, false, true, false, false]);
    assert.equal(await p.js("document.querySelectorAll('.tempo-boton .pulsos .suena').length"), 1); await p.tocar(CERRAR); await w(250); await p.tocar(TOCAR); await p.tocar(BPM); await w(300); await poner(100); await ev(); await w(3600);
    // A la mitad de velocidad la misma vuelta dura el doble.
    const n = (await ev()).filter((x) => x.startsWith("on 2 2")).length; assert.ok(n >= 3 && n <= 9, `${n} notas en una vuelta lenta`);
    await p.tocar(".hoja[open] .par button:nth-child(1)"); await p.tocar(CERRAR); await w(200); await p.tocar(TOCAR); await w(200); await p.js("clics=[]"); await w(700); assert.equal(await p.js("clics.length"), 0, "parado, no golpea");
  });
  await prueba("bases guardadas: borrar, deshacer y elegir", async () => {
    await p.tocar(".cabecera .redondo"); await w(300); await p.foto("17-bases"); const n = () => p.js("document.querySelectorAll('.bases li').length");
    assert.equal(await n(), 2); await p.tocar("[aria-label='Borrar esta base']"); assert.equal(await n(), 1); await p.tocar(".borrada button"); assert.equal(await n(), 2); assert.equal((await guardadas()).length, 1);
    await p.tocar(".bases li:last-child button"); await w(200); await p.tocar(TOCAR); await w(300); assert.ok((await ev()).includes("on 2 2 48")); await p.tocar(TOCAR);
  });
  await cerrar(p, "bases");
}
async function tamanos() {
  // La tonalidad con los nombres más largos y el botón de afuera.
  const { p } = await entrar({ guardado: { tonalidad: { tonica: 8, modo: "menor" }, vista: "armonia" } });
  for (const [n, an, al] of [["chico", 320, 568], ["moto", 360, 730], ["moto-chrome", 360, 660], ["tablet", 768, 1024], ["horizontal", 730, 340], ["pc", 1280, 800]]) await prueba(`entra en pantalla: ${n} ${an}×${al}`, async () => {
    await p.medir(an, al); await w(500);
    const mirar = () => p.js(`(()=>{const f=[];for(const e of document.querySelectorAll('.app button,.tecla,[data-acorde],[data-extra],.cartel,.explica')){const b=(e.querySelector('.cara')??e).getBoundingClientRect();if(b.left<-1||b.top<-1||b.right>innerWidth+1||b.bottom>innerHeight+1)f.push('afuera '+(e.getAttribute('aria-label')??e.className))}const b=[...document.querySelectorAll('.app > *')].map(e=>[e.className,e.getBoundingClientRect()]);b.forEach(([n,x],i)=>b.slice(i+1).forEach(([m,y])=>{if(Math.min(x.right,y.right)-Math.max(x.left,y.left)>20&&Math.min(x.bottom,y.bottom)-Math.max(x.top,y.top)>2)f.push(n+' pisa '+m)}));for(const e of document.querySelectorAll('.app button,.app span,.explica'))if(e.scrollWidth>e.clientWidth+1&&e.clientWidth&&!e.closest('.tira')&&!e.matches('.oculto'))f.push('texto cortado '+e.textContent);
      for(const e of document.querySelectorAll('[data-acorde],[data-extra]')){const r=e.querySelector('.cara').getBoundingClientRect(),q=r.width/2*.92;for(let k=0;k<12;k++)if(document.elementFromPoint(r.x+r.width/2+q*Math.cos(k*Math.PI/6),r.y+r.height/2+q*Math.sin(k*Math.PI/6))?.closest('[role=button]')!==e)f.push('tapado '+e.getAttribute('aria-label'))}
      for(const e of document.querySelectorAll('.tecla span'))if(e.offsetWidth>e.parentNode.offsetWidth)f.push('nombre ancho '+e.textContent);for(const e of document.querySelectorAll('svg [role=button]')){const t=e.querySelector('text').getBoundingClientRect(),c=e.querySelector('.cara').getBoundingClientRect();if(t.width>c.width*.94)f.push('nombre ancho '+e.textContent)}return [...new Set(f)]})()`);
    assert.deepEqual(await mirar(), []); await p.tocar(X); await w(200); await p.foto(`tam-${n}`); assert.deepEqual(await mirar(), [], "con acorde"); assert.ok(an > 700 || (await p.js("document.querySelector('.explica').offsetHeight")) <= 46, "la explicación pasa de dos líneas");
    const d = await p.centro(A(8)); console.log(`   botón ${d.w.toFixed(0)} px, letra de las luces ${(await p.js("parseFloat(getComputedStyle(document.querySelector('.led text')).fontSize)*document.querySelector('.cuerpo').getBoundingClientRect().width/378")).toFixed(1)} px`); assert.ok(d.w >= 40, `botones de ${d.w} px`);
    await p.tocar(".centro"); await p.tocar(MELODIA); await w(300); assert.deepEqual(await mirar(), [], "Melodía"); await p.tocar(TOCAR); await w(300); await p.dedos("touchStart", [N(9), 1]); await w(150); await p.foto(`mel-${n}`); assert.deepEqual(await mirar(), [], "Melodía, tocando"); await p.dedos("touchEnd"); await p.tocar(TOCAR); { const b = await p.centro(".blanca"), n = await p.centro(".negra"), r = await p.centro(".cuerpo"); console.log(`   blanca ${b.w.toFixed(0)}×${b.h.toFixed(0)}, negra ${n.w.toFixed(0)} px, rueda ${r.w.toFixed(0)} px`); } await p.tocar(ARMONIA); await w(80);
  });
  await cerrar(p, "tamaños");
}
async function sonido() {
  const p = await abrir({ ancho: 1000, alto: 720 });
  await prueba("no se descarga ningún sonido antes de empezar", async () => assert.equal(await p.js("performance.getEntriesByType('resource').filter(r=>/bancos|processor/.test(r.name)).length"), 0));
  await p.tocar(".principal"); await w(2500); await p.tocar(MELODIA);
  for (const [i, n] of ["piano", "órgano", "pad", "lead"].entries()) await prueba(`suena el ${n} con SpessaSynth y después se calla`, async () => {
    await p.tocar(".elegir-sonido"); await w(300); await p.tocar(`.instrumentos button:nth-child(${i + 1})`); await w(400);
    await p.dedos("touchStart", [N(0), 1]); await w(900); const x = await p.js("pico()"); await p.dedos("touchEnd"); assert.ok(x > 0.01 && x <= 1.2, `pico ${x}`);
    await w(4200); const y = await p.js("pico()"); assert.ok(y < x / 10, `quedó sonando: ${y} de ${x}`);
  });
  await prueba("el metrónomo suena parejo en el navegador", async () => {
    await p.js("localStorage['armonizer.preferencias']=JSON.stringify({...JSON.parse(localStorage['armonizer.preferencias']),metronomo:{bpm:200,tiempos:4,acento:true,volumen:.7}})"); await p.cmd("Page.reload"); await w(900); await p.tocar(".principal"); await w(2500); await p.tocar(BPM); await w(300); await p.tocar(".hoja[open] .par button:nth-child(1)"); await w(1500);
    const T = []; for (let i = 0; i < 5; i++) { const g = await p.js("golpes()"); for (let k = 1; k < g.length; k++) T.push(g[k] - g[k - 1]); await w(420); }
    console.log("   intervalos: " + T.map((x) => x.toFixed(1)).join(" ") + ` ms, pico ${(await p.js("pico()")).toFixed(2)}`); assert.ok(T.length >= 3 && T.every((x) => Math.abs(x - 300) < 4)); await p.tocar(".hoja[open] .par button:nth-child(1)"); await w(900); assert.ok((await p.js("pico()")) < 0.001, "parado, queda en silencio");
  });
  await prueba("abre y suena sin conexión", async () => {
    await p.js("navigator.serviceWorker.ready.then(()=>1)"); await w(800); await new Promise((r) => { servidor.close(r); servidor.closeAllConnections(); });
    await p.cmd("Page.reload"); await w(1500); await p.tocar(".principal"); await w(2500); await p.dedos("touchStart", [N(7), 1]); await w(900); assert.ok((await p.js("pico()")) > 0.01); await p.dedos("touchEnd");
  });
  await prueba("sin errores en la consola (sonido)", async () => assert.deepEqual(p.errores, []));
  await p.cerrar();
}
const corte = setTimeout(() => { console.log("✖ se agotó el tiempo"); chromes.forEach((c) => c.kill()); process.exit(1); }, 90_000);
try { const partes = { interaccion, bases, tamanos, ...(process.env.FRENO ? {} : { sonido }) }, solo = process.env.PARTES?.split(","); await Promise.all(Object.entries(partes).filter(([n]) => !solo || solo.includes(n)).map(([, f]) => f())); } catch (e) { console.log("✖", e); resultados.push([false, "corrida"]); } finally { clearTimeout(corte); chromes.forEach((c) => c.kill()); servidor.close(); }
console.log(`${resultados.filter(([b]) => b).length} bien, ${resultados.filter(([b]) => !b).length} mal`);
process.exit(resultados.every(([b]) => b) ? 0 : 1);
