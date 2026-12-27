# Prototipo de audio: resultados y problemas

Estado al 27/12/2026: probado en Chrome de escritorio (Windows 11). La prueba en Android (moto g04) está en curso y decide si se acepta el motor. Nadie evaluó todavía de oído la calidad de los bancos.

## Biblioteca

- `spessasynth_lib` 4.4.13 y `spessasynth_core` 4.4.16, licencia Apache-2.0. Versiones fijadas sin rangos.
- Requiere contexto seguro (HTTPS o localhost) y servir `spessasynth_processor.min.js` como archivo aparte. `npm run copiar` lo toma de la versión instalada.
- El Worker necesita un archivo propio que aloje `WorkerSynthesizerCore`.

## Worklet y Worker (escritorio, 48 kHz, GeneralUser GS en SF3)

La demora interna va desde el evento de nota hasta que existe la señal digital. No incluye la pantalla ni la salida de audio.

| Motor | Demora interna (mediana) | Silencios indebidos en polifonía |
|---|---|---|
| AudioWorklet | 1,6 ms | 0 |
| Worker, cola de 20 bloques (de fábrica) | 54,9 ms | 0 |
| Worker, cola de 10 | 28,2 ms | no se probó |
| Worker, cola de 5 | 14,9 ms | 3 |

En esta PC conviene AudioWorklet: el Worker de fábrica ya gasta más que el objetivo de 30 ms. Hay que confirmarlo en el teléfono, donde el Worklet podría cortarse por falta de CPU.

## Otras pruebas en escritorio (AudioWorklet)

- Polifonía: de 1 a 32 notas más un pedal, melodía sobre acorde y 50 notas rápidas, sin silencios ni saturación. Todas las voces se liberaron.
- Estabilidad: solo 30 segundos (232 notas), sin errores. La prueba de 3 minutos queda para el teléfono.
- CPU: 32 a 33 voces cuestan entre 2 % y 4 % del tiempo real, según el banco.
- Sin conexión: con el servidor detenido, la página abrió y el audio inició desde la caché.
- El peor bloque al estrenar notas (2 a 6 ms) supera a veces la duración de un bloque (2,7 ms). Pasa con SF2 y con SF3, así que no se puede atribuir a la descompresión. Vigilarlo en el teléfono.
- La medición con micrófono se probó con una grabación simulada de 60 ms (midió 59 ms) y con señales sintéticas (`npm test`). Todavía no se usó con un micrófono real.
- La recuperación tras bloquear la pantalla, recibir una llamada o cambiar de aplicación no está probada.

## Moto g04 (Android 14, Chrome 159, AudioWorklet, 48 kHz): resultados parciales

- Arranque: 1,1 a 1,2 s con el banco en SF3.
- Polifonía: hasta 33 voces sin silencios ni cortes informados por el navegador. Voces liberadas en 0,6 s.
- Estimación del navegador: 80 ms de base y 160 a 167 ms de salida. En la PC son 11 y 32 ms. **Muy lejos del objetivo de 30 ms.**
- Demora interna: mediana de 1,5 ms, con un caso de 81,5 ms (un buffer entero).
- Primera medición con micrófono: mediana de 372 ms (157 a 404). **No es confiable:** el cálculo buscaba el golpe hasta 400 ms antes de la nota y podía tomar otro ruido. Se corrigió y hay que repetirla.
- Ida y vuelta (señal digital → parlante → micrófono): 534 ms, con 1 ms de variación en 8 lecturas. Incluye la entrada del micrófono, que no se puede separar. Sugiere que la salida real supera los 160 ms estimados.
- Estabilidad: 3 minutos, 1430 notas, hasta 46 voces, sin cortes ni errores. Voces liberadas en 1 s.
- Interrupciones: la página se ocultó dos veces (13,9 y 2,4 s) y el audio siguió sin recargar. No consta si se bloqueó la pantalla o se cambió de aplicación. Falta probar una llamada.
- CPU: 32 a 33 voces cuestan entre 9 % y 14 % del tiempo real. El peor bloque al estrenar notas (8 ms) supera los 2,7 ms de un bloque, pero no produjo cortes con el buffer de 80 ms. Puede importar si se achica.
- Memoria: 4 MiB informados; puede no contar el hilo de audio.
- Buffers (dos pasadas): de 3 a 40 ms el teléfono usa siempre 80 ms de base y 160 a 170 ms de salida estimada. Con 1 o 2 ms baja a 2,7 ms de base y 85 a 105 ms de salida, pero el reloj de audio corre entre 35 % y 90 % más rápido que el real, así que **no es utilizable**. A 44100 Hz no mejora. Ajustar el buffer no resuelve la demora.
- La salida por elemento de audio funciona, pero su demora no se pudo medir: el micrófono no dio lecturas en esa pasada.
- **El límite es Chrome, no el teléfono.** OboeTester (audio nativo) midió 95 ms de ida y vuelta, con confianza 0,965, frente a 534 ms en la página. Su estimación de salida sola fue de 39 a 48 ms, con ráfagas de 480 muestras y sin cortes. Los métodos de medición difieren, así que la proporción es aproximada.
- Consecuencia: cambiar de sintetizador web no ayuda, porque SpessaSynth agrega 1,5 ms. Para bajar la demora en Android hace falta una salida de audio nativa.
- **Prueba con el APK híbrido (27/12/2026):** misma interfaz web y mismos sonidos en el moto g04. Fernando informó que el motor nativo "anda perfecto" y que el web "anda igual de mal que en Chrome". Es una evaluación al tocar; la medición con micrófono no detectó el golpe del dedo, así que no hay número de contacto a sonido para ninguno de los dos.
- Conclusión: en el moto g04 la versión web no cumple el objetivo de demora y la híbrida sí, según quien la toca. Recomendación: interfaz y modelo musical web, motor nativo en Android y SpessaSynth en el navegador de PC. Falta la confirmación de Fernando.
- Pendiente: polifonía, cortes e interrupciones del motor nativo en el teléfono, una llamada y la elección del banco de sonidos.

## Bancos candidatos (sin decidir)

Cada banco se recortó a los cuatro instrumentos, un archivo por instrumento (`scripts/preparar-bancos.mjs`).

| Banco | Original | Cuatro instrumentos | Licencia |
|---|---|---|---|
| GeneralUser GS 2.0.3 | 32,3 MB | 0,9 MB SF3 · 4,7 MB SF2 | Propia: permite usarlo en software, modificarlo e incluirlo. El autor aclara que no puede garantizar el origen de todas las muestras |
| FreePats | cuatro bancos, 35,5 MB | 3,6 MB SF3 · 35,5 MB SF2 | CC0 (dominio público), la más clara |
| MuseScore General 0.2 | 39,9 MB SF3 | 15,8 MB SF3 (el piano pesa 15,1) | MIT: exige conservar los avisos |

El piano de MuseScore usa cuatro voces por nota; los demás, una. Los SF3 de GeneralUser y FreePats se comprimieron acá con Vorbis calidad 5. FreePats no ofrece un "warm pad" ni un lead de sierra: se usaron New Age y Square.

Fuentes: [GeneralUser GS](https://github.com/mrbumpy409/GeneralUser-GS) · [MuseScore General](https://ftp.osuosl.org/pub/musescore/soundfont/MuseScore_General/) · [FreePats](https://freepats.zenvoid.org/)

## Cómo correrlo

`npm install` y `npm run dev` para esta PC. `npm run build` genera `dist/`, que funciona en cualquier alojamiento estático con HTTPS.

## Qué medir en el teléfono

1. Iniciar audio, tocar con cada instrumento y cada banco.
2. Pruebas B, C1, C2 (con uña, volumen alto, sin auriculares), D y E.
3. Al terminar D: bloquear la pantalla, cambiar de aplicación y recibir una llamada, y ver si el sonido vuelve sin recargar.
4. Repetir C1 y B con el Worker.
5. Escribir comentarios y tocar «Copiar informe».
