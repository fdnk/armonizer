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
const chrome = spawn(process.env.CHROME ?? "C:/Program Files/Google/Chrome/Application/chrome.exe", ["--headless=new", "--mute-audio", "--remote-debugging-port=0", `--user-data-dir=${mkdtempSync(join(tmpdir(), "armonizer-"))}`, "--no-first-run", "about:blank"], { stdio: ["ignore", "ignore", "pipe"] });
const puerto = await new Promise((r) => { let t = ""; chrome.stderr.on("data", (d) => { t += d; const m = /127\.0\.0\.1:(\d+)/.exec(t); if (m) r(m[1]); }); });
const w = (ms) => new Promise((r) => setTimeout(r, ms));

async function abrir({ ancho = 360, alto = 700, nativo = false } = {}) {
  const t = await (await fetch(`http://127.0.0.1:${puerto}/json/new?about:blank`, { method: "PUT" })).json();
  const ws = new WebSocket(t.webSocketDebuggerUrl); await new Promise((r) => { ws.onopen = r; });
  let id = 0; const espera = new Map(), errores = [];
  ws.onmessage = (m) => { const d = JSON.parse(m.data); if (d.id) espera.get(d.id)(d.result ?? d);
    if (d.method === "Runtime.exceptionThrown") errores.push(d.params.exceptionDetails.exception?.description ?? d.params.exceptionDetails.text);
    if (d.method === "Runtime.consoleAPICalled" && d.params.type === "error") errores.push(d.params.args.map((a) => a.value ?? a.description).join(" ")); };
  const cmd = (method, params = {}) => new Promise((r) => { espera.set(++id, r); ws.send(JSON.stringify({ id, method, params })); });
  const js = async (e) => { const r = await cmd("Runtime.evaluate", { expression: e, awaitPromise: true, userGesture: true, returnByValue: true }); if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description); return r.result.value; };
  await cmd("Runtime.enable"); await cmd("Page.enable");
  const medir = (an, al) => cmd("Emulation.setDeviceMetricsOverride", { width: an, height: al, deviceScaleFactor: 2, mobile: an < 900 });
  await medir(ancho, alto); await cmd("Emulation.setTouchEmulationEnabled", { enabled: true, maxTouchPoints: 5 });
  await cmd("Page.addScriptToEvaluateOnNewDocument", { source: nativo
    ? "window.ev=[];window.MotorNativo={iniciar:()=>'',nota:(i,c,m,v)=>ev.push(['on',i,c,m]),soltar:(c,m)=>ev.push(['off',c,m]),silencio:()=>ev.push(['silencio']),volumen(){}}"
    : "{const c=AudioNode.prototype.connect;AudioNode.prototype.connect=function(d,...r){if(d instanceof AudioDestinationNode&&!window.an){window.an=new AnalyserNode(this.context,{fftSize:32768});c.call(this,window.an)}return c.call(this,d,...r)};window.pico=()=>{const x=new Float32Array(32768);an.getFloatTimeDomainData(x);return x.reduce((a,b)=>Math.max(a,Math.abs(b)),0)}}" });
  // Para imitar un teléfono lento o el servidor de compilación.
  if (process.env.FRENO) await cmd("Emulation.setCPUThrottlingRate", { rate: +process.env.FRENO });
  await cmd("Page.navigate", { url: URL_APP }); await w(700);
  const centro = (sel) => js(`(()=>{const e=document.querySelector(${JSON.stringify(sel)});const r=(e.querySelector?.('.cara')??e).getBoundingClientRect();return {x:r.x+r.width/2,y:r.y+r.height/2,w:r.width,h:r.height}})()`);
  const dedos = async (type, ...sels) => cmd("Input.dispatchTouchEvent", { type, touchPoints: await Promise.all(sels.map(async ([sel, n]) => ({ ...(({ x, y }) => ({ x, y }))(await centro(sel)), id: n }))) });
  const tocar = async (sel) => { await dedos("touchStart", [sel, 1]); await w(40); await dedos("touchEnd"); await w(80); };
  const foto = async (n) => writeFileSync(join(salida, n + ".png"), Buffer.from((await cmd("Page.captureScreenshot")).data, "base64"));
  return { cmd, js, medir, centro, dedos, tocar, foto, errores, texto: (s) => js(`document.querySelector(${JSON.stringify(s)}).textContent`), cerrar: () => { ws.close(); return fetch(`http://127.0.0.1:${puerto}/json/close/${t.id}`); } };
}
const N = (c) => `[data-nota="${c}"]`, A = (c) => `[data-acorde="${c}"]`;
const resultados = [];
const prueba = async (nombre, f) => { try { await f(); resultados.push([true, nombre]); console.log("✔", nombre); } catch (e) { resultados.push([false, nombre]); console.log("✖", nombre, "\n  ", e.message.split("\n").slice(0, 6).join("\n   ")); } };

async function interaccion() {
  const p = await abrir({ nativo: true });
  const ev = async () => { const r = await p.js("ev.splice(0)"); return r.map((e) => e.join(" ")); };
  await p.foto("1-bienvenida");
  await p.tocar(".principal"); await p.foto("2-melodia");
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
  await prueba("girar transporta el acorde, los nombres y la tonalidad", async () => {
    await p.tocar("[aria-label='Subir un semitono']"); await p.tocar("[aria-label='Subir un semitono']"); await w(450); await p.foto("6-girado");
    assert.match(await p.texto(".elegir-tono"), /Re mayor/); assert.match(await p.texto(".explica"), /Do mayor.*Re mayor/);
    assert.deepEqual((await ev()).filter((x) => x.startsWith("on")).slice(-3), ["on 0 1 50", "on 0 1 54", "on 0 1 57"]);
    await p.tocar(".cuanto"); await w(450); assert.match(await p.texto(".elegir-tono"), /Do mayor/);
    for (let i = 0; i < 12; i++) await p.tocar("[aria-label='Bajar un semitono']"); assert.match(await p.texto(".elegir-tono"), /Do mayor/); assert.match(await p.texto(".cuanto"), /0/);
    await p.tocar(A(0)); await w(200);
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
  await prueba("arrastrar el centro gira la figura y no toca notas", async () => {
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
    assert.match(antes, /Do menor/); assert.match(await p.texto(".elegir-tono"), /Re menor/, `empezó sobre ${abajo}; ahora ${await p.texto(".elegir-tono")}; ${await p.js("lg.join(' ')")}`); assert.deepEqual((await ev()).filter((x) => x.startsWith("on")), []);
    await p.tocar(".cuanto"); await w(450);
  });
  await prueba("grabar una base, repetirla, tocar encima y transponerla", async () => {
    await p.tocar(".modo button:nth-child(3)"); await p.foto("11-base"); await p.tocar(".transporte button:nth-child(1)"); await p.foto("12-grabando"); assert.match(await p.texto(".transporte"), /Cancelar/); await p.tocar(".transporte button"); assert.match(await p.texto(".transporte"), /Grabar/); await p.tocar(".transporte button:nth-child(1)"); await ev();
    await p.tocar(A(0)); await w(600); await p.tocar(A(8)); await w(600); await p.foto("13-grabando-acordes"); await p.tocar(".terminar"); await w(100);
    assert.equal((await ev()).filter((x) => x.startsWith("on 0 2")).length, 3, "la vuelta empieza al terminar");
    await w(2700); const e = (await ev()).filter((x) => x.startsWith("on 0 2")); assert.ok(e.length >= 6, "sigue en bucle: " + e.length);
    await p.tocar(".modo button:nth-child(1)"); await p.tocar(N(2)); await w(50); await p.foto("14-melodia-sobre-base"); assert.match(await p.texto(".explica"), /fundamental/);
    await p.tocar("[aria-label='Subir un semitono']"); await w(100); assert.ok((await ev()).some((x) => x === "on 0 2 49" || x === "on 0 2 57"), "la base se transporta");
    await p.tocar(".base"); await w(250); await ev(); await w(900); assert.deepEqual(await ev(), [], "parar deja silencio"); await p.tocar(".cuanto");
  });
  await prueba("bases guardadas: borrar, deshacer y elegir", async () => {
    await p.tocar(".modo button:nth-child(3)"); await p.tocar("[aria-label='Bases guardadas']"); await w(300); await p.foto("15-bases"); const n = () => p.js("document.querySelectorAll('.bases li').length");
    assert.equal(await n(), 2); await p.tocar("[aria-label='Borrar esta base']"); assert.equal(await n(), 1); await p.tocar(".borrada button"); assert.equal(await n(), 2); assert.equal(await p.js("JSON.parse(localStorage['armonizer.bases']).length"), 1);
    await p.tocar(".bases li:last-child button"); await w(200); await p.tocar(".transporte button:nth-child(2)"); await w(300); assert.ok((await ev()).includes("on 2 2 48")); await p.tocar(".transporte button:nth-child(2)"); await p.tocar(".modo button:nth-child(2)");
    await p.tocar(".elegir-tono"); await w(300); await p.tocar(".tonicas button:nth-child(10)"); await w(300);
  });
  await prueba("las preferencias siguen al volver a abrir", async () => {
    await p.tocar(".instrumentos button:nth-child(3)"); await p.cmd("Page.reload"); await w(700); await p.tocar(".principal"); await w(100);
    assert.match(await p.texto(".elegir-tono"), /La menor/); assert.equal(await p.texto(".instrumentos [aria-pressed=true]"), "Pad");
  });
  // La tonalidad y el acorde con los textos más largos.
  await p.tocar(".elegir-tono"); await w(300); await p.tocar(".tonicas button:nth-child(9)"); await w(300);
  for (const [n, an, al] of [["chico", 320, 568], ["moto", 360, 730], ["moto-chrome", 360, 660], ["tablet", 768, 1024], ["horizontal", 730, 340], ["pc", 1280, 800]]) await prueba(`entra en pantalla: ${n} ${an}×${al}`, async () => {
    await p.medir(an, al); await w(500); await p.tocar(A(3)); await p.foto(`tam-${n}`);
    const mirar = () => p.js(`(()=>{const f=[];for(const e of document.querySelectorAll('.app button,.app input,[data-nota],[data-acorde],.explica')){const b=e.getBoundingClientRect();if(b.left<-1||b.top<-1||b.right>innerWidth+1||b.bottom>innerHeight+1)f.push('afuera '+(e.getAttribute('aria-label')??e.className))}const b=[...document.querySelectorAll('.app > *')].map(e=>[e.className,e.getBoundingClientRect()]);b.forEach(([n,x],i)=>b.slice(i+1).forEach(([m,y])=>{if(Math.min(x.right,y.right)-Math.max(x.left,y.left)>20&&Math.min(x.bottom,y.bottom)-Math.max(x.top,y.top)>2)f.push(n+' pisa '+m)}));for(const e of document.querySelectorAll('.app button,.app span,.explica'))if(e.scrollWidth>e.clientWidth+1&&e.clientWidth&&!e.matches('.oculto'))f.push('texto cortado '+e.textContent);return f})()`);
    const r = await mirar(), d = await p.centro(A(0)); assert.ok(d.w >= 28, `acordes de ${d.w} px`); assert.ok(an > 700 || (await p.js("document.querySelector('.explica').offsetHeight")) <= 46, 'la explicación pasa de dos líneas'); console.log(`   acorde ${d.w.toFixed(0)} px, nota ${(await p.centro(N(0))).w.toFixed(0)} px`);
    assert.deepEqual(r, []); await p.tocar(A(3)); await p.tocar('.modo button:nth-child(3)'); await w(80); await p.foto(`base-${n}`); assert.deepEqual(await mirar(), [], 'modo Base'); await p.tocar('.modo button:nth-child(2)');
  });
  await prueba("sin errores en la consola", async () => assert.deepEqual(p.errores, []));
  await p.cerrar();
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
  await prueba("abre y suena sin conexión", async () => {
    await p.js("navigator.serviceWorker.ready.then(()=>1)"); await w(800); await new Promise((r) => { servidor.close(r); servidor.closeAllConnections(); });
    await p.cmd("Page.reload"); await w(1500); await p.tocar(".principal"); await w(2500); await p.dedos("touchStart", [N(7), 1]); await w(900); assert.ok((await p.js("pico()")) > 0.01); await p.dedos("touchEnd");
  });
  await prueba("sin errores en la consola (sonido)", async () => assert.deepEqual(p.errores, []));
  await p.cerrar();
}
const corte = setTimeout(() => { console.log("✖ se agotó el tiempo"); chrome.kill(); process.exit(1); }, 85_000);
try { await Promise.all([interaccion(), (process.env.FRENO ? null : sonido())]); } catch (e) { console.log("✖", e); resultados.push([false, "corrida"]); } finally { clearTimeout(corte); chrome.kill(); servidor.close(); }
console.log(`${resultados.filter(([b]) => b).length} bien, ${resultados.filter(([b]) => !b).length} mal`);
process.exit(resultados.every(([b]) => b) ? 0 : 1);
