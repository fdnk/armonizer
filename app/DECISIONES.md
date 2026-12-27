# Decisiones

**Transposición.** Está en el panel de tonalidad. La figura de la escala se corre sobre las notas y no cambia de forma. Elegir otra tonalidad la redibuja y pone el contador en 0. Si hay un acorde sonando, se muda con la figura.

**Registro.** La melodía sube desde la tónica en el sentido de las agujas del reloj; la tónica cae entre La3 y Sol♯4. Los acordes suenan en posición fundamental, con el bajo entre Do3 y Si3.

**Nombres.** Cada escala usa las siete letras. Entre escrituras equivalentes se elige la de menos alteraciones. Cuando suena un acorde, sus notas se escriben según el acorde.

**Acordes cromáticos.** Las cinco fundamentales ajenas a la escala ofrecen un acorde mayor, dibujado con línea punteada.

**Mantener.** El acorde queda sonando hasta tocarlo otra vez, para poder tocar la melodía con una sola mano o con el mouse. Se puede desactivar.

**Sonido.** `Motor` es una interfaz con dos versiones: Oboe con TinySoundFont dentro de la app Android y SpessaSynth en el navegador. El motivo está en `prototipo-audio/RESULTADOS.md`. El banco GeneralUser GS es provisorio.

**Base (grabación y reproducción).** Se graban acordes, no audio: distancia a la tónica, calidad, inicio, duración e intensidad. Por eso una base suena en cualquier tonalidad. La base tiene canal e instrumento propios. `Reproductor` agenda cada cambio contra el inicio de la vuelta, así una demora de la interfaz no se acumula.

**Metrónomo.** Tempo (40 a 220), tiempos por compás, acento, volumen y marcar el pulso con el dedo. La interfaz le pasa los golpes al motor con 160 ms de anticipación y el motor los ubica por muestra: el pulso no depende de lo ocupada que esté la pantalla. En Android lo hace `metronomo.h`, que se mide en cada compilación.

**Grabar como en un looper.** El largo se elige antes, en compases (4 por defecto): cuenta un compás, graba, corta solo y empieza a repetir. Acertar el corte con el dedo era lo difícil. En «Libre», Terminar cierra al final del compás en curso, o en el anterior si pasó menos de un tiempo. Se graba siempre con metrónomo; si estaba apagado, se enciende solo para grabar. Los acordes quedan donde se tocaron, sin cuantizar, salvo en los bordes: el primero se lleva al uno si entró apenas tarde, y uno tocado apenas antes del corte se descarta porque era para la vuelta siguiente. Las bases guardan su tempo y siguen al metrónomo; las viejas, grabadas sin él, no.

**Guardado.** Preferencias y bases usan `localStorage`: son pocos datos y no justifican IndexedDB. Los sonidos los guarda el Service Worker.

**Girar.** Mueve el disco entero, con sus notas, y no cambia ningún sonido: es el punto de vista. Se gira con los botones de las esquinas o arrastrando, y un tercer botón deja la tónica arriba. El movimiento lo calcula `mecanismo.ts`: acelera y frena a fondo, y calza en cada nota con un rebote de menos de un grado. Un paso tarda unos 0,3 s.

**Identidad.** Marfil para la escala, ébano para las notas de afuera y latón para la fundamental, sobre azul tinta: materiales de un instrumento. Coral para la tercera y menta para la quinta. El borde graduado y el índice fijo hacen legible el giro. Cada papel lleva además una marca (F, 3ª, 5ª), para no depender del color. Tipografía Instrument Sans, incluida en la app.
