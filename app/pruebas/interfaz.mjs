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
const N = (c) => `[data-nota="${c}"]`, A = (c) => `[data-acorde="${c}"]`;
const resultados = [];
const prueba = async (nombre, f) => { try { await f(); resultados.push([true, nombre]); console.log("✔", nombre); } catch (e) { resultados.push([false, nombre]); console.log("✖", nombre, "\n  ", e.message.split("\n").slice(0, 6).join("\n   ")); } };

async function entrar({ antes, guardado } = {}) {
  const p = await abrir({ nativo: true, guardado });
  const ev = async () => { const r = await p.js("ev.splice(0)"); return r.map((e) => e.join(" ")); };
  const transponer = async (que, veces = 1) => { await p.tocar(".elegir-tono"); await w(250); for (let i = 0; i < veces; i++) await p.tocar(`[aria-label='${que} un semitono']`); await p.tocar(".hoja[open] [aria-label=Cerrar]"); await w(300); };
  /** Hora del reloj en que está cada nota: 0 es arriba. */
  const hora = async (c) => { const n = await p.centro(N(c)), d = await p.centro(".cuerpo"); return Math.round((Math.atan2(n.x - d.x, d.y - n.y) * 180 / Math.PI + 360) % 360) / 30 % 12; };
  await antes?.(p); await p.tocar(".principal");
  return { p, ev, transponer, hora };
}
const cerrar = async (p, parte) => { await prueba(`sin errores en la consola (${parte})`, async () => assert.deepEqual(p.errores, [])); await p.cerrar(); };
async function interaccion() {
  const { p, ev, transponer, hora } = await entrar({ antes: (p) => p.foto("1-bienvenida") });
  await p.foto("2-melodia");
  await prueba("los doce vértices responden al tacto con su nota", async () => {
    await ev(); for (let c = 0; c < 12; c++) await p.tocar(N(c)); await w(250);
    const e = await ev(); assert.deepEqual(e.filter((x) => x.startsWith("on")), Array.from({ length: 12 }, (_, c) => `on 0 0 ${60 + c}`)); assert.equal(e.filter((x) => x.startsWith("off")).length, 12);
  });
  await prueba("tres dedos a la vez en melodía, y se sueltan por separado", async () => {
    await p.dedos("touchStart", [N(0), 1]); await p.dedos("touchStart", [N(0), 1], [N(4), 2]); await p.dedos("touchStart", [N(0), 1], [N(4), 2], [N(7), 3]); await w(200);
    await p.foto("3-tres-dedos"); assert.equal(await p.js("document.querySelectorAll('.nota.suena').length"), 3);
    await p.dedos("touchEnd", [N(0), 1]); await w(50); assert.equal(await p.js("document.querySelectorAll('.nota.suena').length"), 2);
    await p.dedos("touchEnd"); await w(250); const e = await ev(); assert.equal(e.length, 6); assert.equal(await p.js("document.querySelectorAll('.nota.suena').length"), 0);
  });
  await p.tocar(".modo button:nth-child(2)"); await p.foto("4-armonia");
  await prueba("los doce acordes están a la vista y no se pisan con las notas", async () => {
    assert.equal(await p.js("document.querySelectorAll('[data-acorde]').length"), 12);
    await w(250); const fallas = await p.js(`(()=>{const f=[];for(const e of document.querySelectorAll('[data-nota],[data-acorde]')){const r=e.querySelector('.cara').getBoundingClientRect(),q=r.width/2*.9;for(let k=0;k<8;k++){const x=r.x+r.width/2+q*Math.cos(k*Math.PI/4),y=r.y+r.height/2+q*Math.sin(k*Math.PI/4);if(document.elementFromPoint(x,y)?.closest('[role=button]')!==e)f.push(e.getAttribute('aria-label'))}}return f})()`);
    assert.deepEqual(fallas, []);
  });
  await prueba("acorde mantenido con melodía encima", async () => {
    await ev(); await p.tocar(A(0)); await p.dedos("touchStart", [N(2), 1]); await w(200); await p.foto("5-acorde-y-melodia"); await p.dedos("touchEnd"); await w(200);
    assert.deepEqual(await ev(), ["on 0 1 48", "on 0 1 52", "on 0 1 55", "on 0 0 62", "off 0 62"]);
    assert.match(await p.texto(".explica"), /Do fundamental.*Mi tercera.*Sol quinta.*Re no está en el acorde/);
  });
  await prueba("girar mueve el disco con sus notas y no transpone", async () => {
    await ev(); await p.js("window.rec=[];(function f(){rec.push([performance.now(),+document.querySelector('.poligono').dataset.giro]);if(rec.length<400)requestAnimationFrame(f)})()");
    await p.tocar("[aria-label='Girar el disco a la derecha']"); await w(600); assert.deepEqual([await hora(0), await hora(11), await hora(3)], [1, 0, 4]);
    const m = (await p.js("rec")).filter((x, i, l) => i && (x[1] !== l[i - 1][1] || (l[i + 1] && l[i + 1][1] !== x[1]))), g = m.map((x) => x[1]); console.log(`   un paso: ${Math.round(m.at(-1)[0] - m[0][0])} ms, ${m.length} cuadros, máximo ${Math.max(...g)}°`);
    assert.ok(g.some((x) => x > 2 && x < 28), "se ve el recorrido"); assert.equal(g.at(-1), 30);
    assert.match(await p.texto(".elegir-tono"), /Do mayor/); assert.deepEqual(await ev(), [], "no cambia el acorde que suena");
    await p.tocar(N(4)); await w(200); assert.ok((await ev()).includes("on 0 0 64"), "Mi sigue siendo Mi"); await p.foto("6-girado");
    for (let i = 0; i < 4; i++) await p.tocar("[aria-label='Girar el disco a la izquierda']"); await w(700); assert.equal(await hora(0), 9);
    await p.tocar(".esquina.arriba"); await w(800); assert.equal(await hora(0), 0); assert.equal(await p.js("document.querySelectorAll('.esquina.arriba').length"), 0);
  });
  await prueba("transponer cambia tonalidad, nombres y acorde", async () => {
    await ev(); await transponer("Subir", 2); await p.foto("6b-transpuesto");
    assert.match(await p.texto(".elegir-tono"), /Re mayor/); assert.match(await p.texto(".explica"), /Do mayor.*Re mayor/); assert.equal(await hora(0), 0);
    assert.deepEqual((await ev()).filter((x) => x.startsWith("on")).slice(-3), ["on 0 1 50", "on 0 1 54", "on 0 1 57"]);
    await transponer("Bajar", 2); assert.match(await p.texto(".elegir-tono"), /Do mayor/); await p.tocar(A(0)); await w(200);
  });
  await prueba("La menor: dominante menor o mayor, con la sensible a la vista", async () => {
    await p.tocar(".elegir-tono"); await w(300); await p.tocar(".hoja[open] .opciones button:nth-child(2)"); await p.foto("7-tonalidades"); await p.tocar(".tonicas button:nth-child(10)"); await w(300);
    assert.match(await p.texto(".elegir-tono"), /La menor/); await ev();
    await p.tocar(".dominante button:nth-child(2)"); await w(200); await p.foto("8-dominante");
    assert.deepEqual((await ev()).slice(-3), ["on 0 1 52", "on 0 1 56", "on 0 1 59"]); assert.match(await p.texto(".explica"), /Sol♯ tercera/);
    await p.tocar(A(4)); await w(250); assert.equal(await p.js("document.querySelectorAll('.acorde.activo').length"), 0);
  });
  await prueba("sin «Mantener», el acorde dura lo que dura el dedo", async () => {
    await p.tocar(".llave"); await ev(); await p.dedos("touchStart", [A(9), 1]); await w(300); assert.equal((await ev()).length, 3);
    await p.dedos("touchEnd"); await w(100); assert.equal((await ev()).filter((x) => x.startsWith("off")).length, 3); await p.tocar(".llave");
  });
  await prueba("teclado: Enter toca y suelta una nota; Atrás cierra el panel", async () => {
    await ev(); await p.js(`document.querySelector('${N(9)}').focus()`);
    await p.cmd("Input.dispatchKeyEvent", { type: "keyDown", key: "Enter", code: "Enter", windowsVirtualKeyCode: 13 }); await w(200); await p.cmd("Input.dispatchKeyEvent", { type: "keyUp", key: "Enter", code: "Enter", windowsVirtualKeyCode: 13 }); await w(50);
    assert.deepEqual(await ev(), ["on 0 0 57", "off 0 57"]);
    await p.tocar("[aria-label=Ajustes]"); await w(300); await p.foto("9-ajustes"); assert.equal(await p.js("armonizerAtras()"), true); await w(50); assert.equal(await p.js("armonizerAtras()"), false); assert.equal(await p.js("document.querySelectorAll('dialog[open]').length"), 0);
  });
  await prueba("arrastrar el centro gira el disco y no toca notas", async () => {
    await p.tocar(".elegir-tono"); await w(300); await p.tocar(".tonicas button:nth-child(1)"); await w(700); const antes = await p.texto(".elegir-tono"); await ev();
    const abajo = await p.js("(()=>{const r=document.querySelector('.cromatico').getBoundingClientRect(),e=document.elementFromPoint(r.x+r.width/2,r.y+r.height*.34);return (document.querySelector('dialog[open]')?'panel abierto ':'')+(e.className.baseVal??e.className)})()");
    const r = await p.js("(()=>{const r=document.querySelector('.cromatico').getBoundingClientRect();return {x:r.x+r.width/2,y:r.y+r.height/2,r:r.width/2*.32}})()");
    // Si falla en un equipo lento, el mensaje muestra qué eventos llegaron.
    await p.js("window.lg=[];for(const t of ['pointerdown','pointermove','pointerup','pointercancel'])addEventListener(t,e=>lg.push(t.slice(7)+' '+Math.round(e.clientX)+','+Math.round(e.clientY)),true)");
    const en = (g) => [{ x: r.x + r.r * Math.cos(g * Math.PI / 180), y: r.y + r.r * Math.sin(g * Math.PI / 180), id: 1 }];
    await p.cmd("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: en(-100) });
    for (let g = -95; g <= -30; g += 5) { await p.cmd("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: en(g) }); await w(12); }
    // Sin captura con el dedo apoyado: Chrome agrega un movimiento falso con las coordenadas a la mitad.
    await p.cmd("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] }); await w(450);
    assert.match(antes, /Do menor/); assert.equal(await p.texto(".elegir-tono"), antes); assert.equal(await hora(0), 2, `empezó sobre ${abajo}; ${await p.js("lg.join(' ')")}`); assert.deepEqual((await ev()).filter((x) => x.startsWith("on")), []);
    await p.tocar(".esquina.arriba"); await w(1000); assert.equal(await hora(0), 0);
  });
  await prueba("las preferencias siguen al volver a abrir", async () => {
    await p.tocar(".elegir-tono"); await w(300); await p.tocar(".tonicas button:nth-child(10)"); await w(300); await p.tocar("[aria-label='Girar el disco a la derecha']");
    await p.tocar(".instrumentos button:nth-child(3)"); await p.cmd("Page.reload"); await w(700); await p.tocar(".principal"); await w(100);
    assert.match(await p.texto(".elegir-tono"), /La menor/); assert.equal(await p.texto(".instrumentos [aria-pressed=true]"), "Pad"); assert.equal(await hora(11), 0, "el disco queda como estaba");
  });
  await cerrar(p, "tocar");
}
async function bases() {
  const { p, ev, transponer } = await entrar({ guardado: { metronomo: { bpm: 200, tiempos: 3, acento: true, volumen: 0.7 }, compases: 2 } });
  const faltan = async (t) => w(Math.max(0, t - (await p.js("performance.now()"))));
  await prueba("grabar sin tocar Terminar: corta solo a los dos compases y repite", async () => {
    await p.tocar(".modo button:nth-child(3)"); await p.foto("11-base"); await p.tocar(".transporte button:nth-child(1)"); await p.foto("12-grabando"); assert.match(await p.texto(".transporte"), /Cancelar/); await p.tocar(".transporte button"); assert.match(await p.texto(".transporte"), /Grabar/); await p.js("clics=[]"); await p.tocar(".transporte button:nth-child(1)"); await ev();
    // Entra sobre el uno, y repite el primer acorde alrededor del corte, como quien sigue tocando.
    const uno = (await p.js("clics[0].en")) + 900; await faltan(uno - 20); await p.tocar(A(0)); await faltan(uno + 850); await p.tocar(A(8)); await p.foto("13-grabando-acordes"); assert.match(await p.texto(".explica"), /Compás 2 de 2/); await ev();
    await faltan(uno + 1790); await p.tocar(A(0)); assert.match(await p.texto(".transporte"), /Parar/, "se cerró sola");
    const b = (await p.js("JSON.parse(localStorage['armonizer.bases'])"))[0]; assert.equal(Math.round(b.duracion), 1800); assert.deepEqual(b.pulso, { bpm: 200, tiempos: 3 }); assert.equal(b.eventos[0].inicio, 0); assert.equal(b.eventos.length, 2);
    assert.equal(await p.js("document.querySelectorAll('.metro.encendido').length"), 0, "el metrónomo se apaga");
    const c = await ev(); assert.equal(c.filter((x) => x.startsWith("on 0 2")).length, 3, "la vuelta empieza al cortar"); await w(200); const r = await ev(); assert.equal(await p.js("document.querySelectorAll('.acorde.activo').length"), 1, "solo el acorde de la base"); assert.ok(!r.some((x) => x.startsWith("on 0 1")), "el toque de más no queda sonando");
    await w(2700); const e = (await ev()).filter((x) => x.startsWith("on 0 2")); assert.ok(e.length >= 6, "sigue en bucle: " + e.length);
    await p.tocar(".modo button:nth-child(1)"); await p.tocar(N(2)); await w(50); await p.foto("14-melodia-sobre-base"); assert.match(await p.texto(".explica"), /fundamental/);
    await transponer("Subir"); assert.ok((await ev()).some((x) => x === "on 0 2 49" || x === "on 0 2 57"), "la base se transporta");
    await p.tocar(".base"); await w(250); await ev(); await w(900); assert.deepEqual(await ev(), [], "parar deja silencio"); await transponer("Bajar");
  });
  await prueba("metrónomo: controles, pulso parejo y marca en pantalla", async () => {
    await p.tocar(".metro-tempo"); await w(300); await p.foto("16-metronomo");
    await p.js("(()=>{const e=document.querySelector('[aria-label=Tempo]');Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(e,'199');e.dispatchEvent(new Event('input',{bubbles:true}))})()");
    await p.tocar("[aria-label='Más rápido']"); await p.tocar(".hoja[open] .opciones button:nth-child(2)"); assert.match(await p.texto(".tempo"), /200/);
    await p.js("clics=[]"); await p.tocar(".hoja[open] .par button:nth-child(1)"); await w(2000); await p.foto("16b-metronomo-suena");
    const c = await p.js("clics"), T = c.slice(1).map((x, i) => x.en - c[i].en); assert.ok(c.length >= 6 && T.every((x) => Math.abs(x - 300) < 1), T.join(" ")); assert.deepEqual(c.slice(0, 6).map((x) => x.a), [true, false, false, true, false, false]);
    assert.equal(await p.js("document.querySelectorAll('.metro .pulsos .suena').length"), 1);
    await p.tocar(".hoja[open] [aria-label=Cerrar]"); await w(250);
  });
  await prueba("grabación libre: Terminar cierra al final del compás", async () => {
    await p.tocar(".modo button:nth-child(3)"); await p.tocar(".largo"); await w(300); await p.foto("19-largo"); await p.tocar(".hoja[open] .opciones button:nth-child(5)"); await p.tocar(".hoja[open] [aria-label=Cerrar]"); await w(250); await ev(); await p.js("clics=[]"); await p.tocar(".transporte button:nth-child(1)"); await w(120); await p.foto("17-cuenta"); assert.match(await p.texto(".centro"), /[123]preparate/);
    // Compás de 900 ms: entra apenas antes del uno y pide cerrar a mitad del segundo compás.
    const uno = (await p.js("clics[0].en")) + 900;
    await faltan(uno - 60); await p.tocar(A(0)); await faltan(uno + 850); await p.tocar(A(7)); await faltan(uno + 1300); await p.tocar(".terminar"); await p.foto("18-cerrando");
    await faltan(uno + 2100); assert.match(await p.texto(".transporte"), /Parar/);
    const b = (await p.js("JSON.parse(localStorage['armonizer.bases'])"))[0]; assert.equal(Math.round(b.duracion), 1800); assert.deepEqual(b.pulso, { bpm: 200, tiempos: 3 }); assert.equal(b.eventos.length, 2); assert.ok(b.eventos[0].inicio < 200);
    await w(1500); const c = await p.js("clics.map(x=>x.en)"); c.slice(1).forEach((x, i) => assert.ok(Math.abs(x - c[i] - 300) < 1.5, `golpe a ${x - c[i]} ms`));
    // A la mitad de velocidad la misma vuelta dura el doble.
    await p.tocar(".metro-tempo"); await w(300); await p.js("(()=>{const e=document.querySelector('[aria-label=Tempo]');Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(e,'100');e.dispatchEvent(new Event('input',{bubbles:true}))})()"); await p.tocar(".hoja[open] [aria-label=Cerrar]"); await ev(); await w(3600);
    const n = (await ev()).filter((x) => x.startsWith("on 0 2")).length; assert.ok(n >= 3 && n <= 9, `${n} notas en una vuelta lenta`);
    await p.tocar(".metro-llave"); await p.tocar(".transporte button:nth-child(2)"); await w(200); await p.js("clics=[]"); await w(700); assert.equal(await p.js("clics.length"), 0, "parado, no golpea");
    await p.tocar("[aria-label='Bases guardadas']"); await w(300); await p.tocar("[aria-label='Borrar esta base']"); await p.tocar(".hoja[open] [aria-label=Cerrar]"); await w(200); await p.tocar(".modo button:nth-child(1)");
  });
  await prueba("bases guardadas: borrar, deshacer y elegir", async () => {
    await p.tocar(".modo button:nth-child(3)"); await p.tocar("[aria-label='Bases guardadas']"); await w(300); await p.foto("15-bases"); const n = () => p.js("document.querySelectorAll('.bases li').length");
    assert.equal(await n(), 2); await p.tocar("[aria-label='Borrar esta base']"); assert.equal(await n(), 1); await p.tocar(".borrada button"); assert.equal(await n(), 2); assert.equal(await p.js("JSON.parse(localStorage['armonizer.bases']).length"), 1);
    await p.tocar(".bases li:last-child button"); await w(200); await p.tocar(".transporte button:nth-child(2)"); await w(300); assert.ok((await ev()).includes("on 2 2 48")); await p.tocar(".transporte button:nth-child(2)");
  });
  await cerrar(p, "bases");
}
async function tamanos() {
  // La tonalidad y el acorde con los textos más largos.
  const { p } = await entrar({ guardado: { tonalidad: { tonica: 8, modo: "menor" }, vista: "armonia", dominanteMayor: true } });
  for (const [n, an, al] of [["chico", 320, 568], ["moto", 360, 730], ["moto-chrome", 360, 660], ["tablet", 768, 1024], ["horizontal", 730, 340], ["pc", 1280, 800]]) await prueba(`entra en pantalla: ${n} ${an}×${al}`, async () => {
    await p.medir(an, al); await w(500); await p.tocar(A(3)); await p.foto(`tam-${n}`);
    const mirar = () => p.js(`(()=>{const f=[];for(const e of document.querySelectorAll('.app button,.app input,[data-nota],[data-acorde],.explica')){const b=(e.querySelector('.cara')??e).getBoundingClientRect();if(b.left<-1||b.top<-1||b.right>innerWidth+1||b.bottom>innerHeight+1)f.push('afuera '+(e.getAttribute('aria-label')??e.className))}const b=[...document.querySelectorAll('.app > *')].map(e=>[e.className,e.getBoundingClientRect()]);b.forEach(([n,x],i)=>b.slice(i+1).forEach(([m,y])=>{if(Math.min(x.right,y.right)-Math.max(x.left,y.left)>20&&Math.min(x.bottom,y.bottom)-Math.max(x.top,y.top)>2)f.push(n+' pisa '+m)}));for(const e of document.querySelectorAll('.app button,.app span,.explica'))if(e.scrollWidth>e.clientWidth+1&&e.clientWidth&&!e.matches('.oculto'))f.push('texto cortado '+e.textContent);return f})()`);
    const r = await mirar(), d = await p.centro(A(0)); assert.ok(d.w >= 28, `acordes de ${d.w} px`); assert.ok(an > 700 || (await p.js("document.querySelector('.explica').offsetHeight")) <= 46, 'la explicación pasa de dos líneas'); console.log(`   acorde ${d.w.toFixed(0)} px, nota ${(await p.centro(N(0))).w.toFixed(0)} px`);
    assert.deepEqual(r, []);
    await p.tocar("[aria-label='Girar el disco a la derecha']"); await w(500); const tapadas = await p.js(`(()=>{const f=[];for(const e of document.querySelectorAll('[data-nota]')){const r=e.querySelector('.cara').getBoundingClientRect(),q=r.width/2*.95;for(let k=0;k<12;k++)if(document.elementFromPoint(r.x+r.width/2+q*Math.cos(k*Math.PI/6),r.y+r.height/2+q*Math.sin(k*Math.PI/6))?.closest('button'))f.push(e.dataset.nota)}return f})()`); assert.deepEqual(tapadas, [], "las esquinas no tapan notas");
    await p.foto(`giro-${n}`); await p.tocar(A(3)); await p.tocar('.modo button:nth-child(3)'); await w(80); await p.foto(`base-${n}`); assert.deepEqual(await mirar(), [], 'modo Base'); await p.tocar('.modo button:nth-child(2)');
  });
  await cerrar(p, "tamaños");
}
async function sonido() {
  const p = await abrir({ ancho: 1000, alto: 720 });
  await prueba("no se descarga ningún sonido antes de empezar", async () => assert.equal(await p.js("performance.getEntriesByType('resource').filter(r=>/bancos|processor/.test(r.name)).length"), 0));
  await p.tocar(".principal"); await w(2500);
  for (const [i, n] of ["piano", "órgano", "pad", "lead"].entries()) await prueba(`suena el ${n} con SpessaSynth y después se calla`, async () => {
    await p.tocar(`.instrumentos button:nth-child(${i + 1})`); await w(300);
    await p.dedos("touchStart", [N(0), 1]); await w(900); const x = await p.js("pico()"); await p.dedos("touchEnd"); assert.ok(x > 0.01 && x <= 1.2, `pico ${x}`);
    await w(4200); const y = await p.js("pico()"); assert.ok(y < x / 10, `quedó sonando: ${y} de ${x}`);
  });
  await prueba("el metrónomo suena parejo en el navegador", async () => {
    await p.js("localStorage['armonizer.preferencias']=JSON.stringify({...JSON.parse(localStorage['armonizer.preferencias']),metronomo:{bpm:200,tiempos:4,acento:true,volumen:.7}})"); await p.cmd("Page.reload"); await w(900); await p.tocar(".principal"); await w(2500); await p.tocar(".metro-llave"); await w(1500);
    const T = []; for (let i = 0; i < 5; i++) { const g = await p.js("golpes()"); for (let k = 1; k < g.length; k++) T.push(g[k] - g[k - 1]); await w(420); }
    console.log("   intervalos: " + T.map((x) => x.toFixed(1)).join(" ") + ` ms, pico ${(await p.js("pico()")).toFixed(2)}`); assert.ok(T.length >= 3 && T.every((x) => Math.abs(x - 300) < 4)); await p.tocar(".metro-llave"); await w(900); assert.ok((await p.js("pico()")) < 0.001, "parado, queda en silencio");
  });
  await prueba("abre y suena sin conexión", async () => {
    await p.js("navigator.serviceWorker.ready.then(()=>1)"); await w(800); await new Promise((r) => { servidor.close(r); servidor.closeAllConnections(); });
    await p.cmd("Page.reload"); await w(1500); await p.tocar(".principal"); await w(2500); await p.dedos("touchStart", [N(7), 1]); await w(900); assert.ok((await p.js("pico()")) > 0.01); await p.dedos("touchEnd");
  });
  await prueba("sin errores en la consola (sonido)", async () => assert.deepEqual(p.errores, []));
  await p.cerrar();
}
const corte = setTimeout(() => { console.log("✖ se agotó el tiempo"); chromes.forEach((c) => c.kill()); process.exit(1); }, 90_000);
try { await Promise.all([interaccion(), bases(), tamanos(), (process.env.FRENO ? null : sonido())]); } catch (e) { console.log("✖", e); resultados.push([false, "corrida"]); } finally { clearTimeout(corte); chromes.forEach((c) => c.kill()); servidor.close(); }
console.log(`${resultados.filter(([b]) => b).length} bien, ${resultados.filter(([b]) => !b).length} mal`);
process.exit(resultados.every(([b]) => b) ? 0 : 1);
