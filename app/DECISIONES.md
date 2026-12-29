# Decisiones

**Sin manual.** Dos pantallas: Armonía arma la base y Melodía toca encima. Lo que se usa poco (bases guardadas, nombres de las notas, licencias) está en «⋯». El volumen es el del teléfono.

**La rueda es la tonalidad.** La nota de arriba, bajo el cartel, es siempre la tónica. Girar la rueda transpone y la base se muda con ella; elegir una tonalidad de la lista la hace girar sola. Mientras gira se ven las doce notas iguales y al soltar aparecen los acordes. Queda fija mientras se graba o suena algo, y al intentar girarla se explica por qué.

**Registro.** La tónica de la melodía cae entre La3 y Sol♯4. El piano abarca dos octavas desde la tecla blanca del quinto grado grave, o la anterior si ese grado es una negra: así hay notas por debajo de la tónica en todas las tonalidades. Una sola octava desde la tónica no alcanzaba: de nueve melodías conocidas entraban dos. Los acordes suenan en posición fundamental, con el bajo entre Do3 y Si3.

**Nombres.** Cada escala usa las siete letras. Entre escrituras equivalentes se elige la de menos alteraciones. Cuando suena un acorde, sus notas se escriben según el acorde.

**Melodía se toca en un piano fijo.** Cada tecla es su nota real, para aprovechar la memoria de quien toca. Con el teléfono parado son dos filas de una octava que comparten la nota del medio; acostado, las dos octavas van de corrido. Las teclas de afuera de la escala van en un solo gris, sean blancas o negras, y también suenan. Si el dedo cae en el borde entre una de la escala y una gris, suena la de la escala (`core/teclado.ts`). Se puede deslizar el dedo entre teclas. La rueda queda de mapa y sirve para cambiar de tonalidad: no toca notas.

**Grados y acorde son dos datos.** El número romano es el grado y está siempre, en las teclas y en la rueda. Un círculo dorado detrás indica que la nota está en el acorde que suena; un aro más, que es la fundamental.

**Botones de los acordes.** En Armonía solo se dibujan los siete acordes de la escala. Adentro de la rueda cada nota tiene su grado y su nombre, en letra liviana porque es referencia. En menor, el quinto grado mayor va por fuera de la rueda, junto al menor.

**Un acorde sigue sonando** hasta tocar otro. El mismo botón o el centro lo cortan; al grabar, eso deja un silencio.

**Símbolos.** Cada función armónica es una parada de un viaje por mar: puerto (reposo), velero (se aleja), ola (tensión), pez (de paso) e isla (otro descanso). Cambian según la escala: `core/funciones.ts`. Son dibujos propios, así se ven igual en todos los teléfonos.

**Mayor y menor.** Al cambiar de modo, cada acorde propio de la escala pasa al mismo grado de la nueva; los ajenos quedan igual. Se avisa antes, con los acordes de antes y después. La adaptación se hace al reproducir: lo grabado no se modifica y volver da exactamente lo mismo.

**Sonido.** `Motor` es una interfaz con dos versiones: Oboe con TinySoundFont dentro de la app Android y SpessaSynth en el navegador. El motivo está en `prototipo-audio/RESULTADOS.md`. El banco GeneralUser GS es provisorio.

**Base (grabación y reproducción).** Se graban acordes, no audio: distancia a la tónica, calidad, inicio, duración e intensidad. Por eso una base suena en cualquier tonalidad. La base tiene canal e instrumento propios. `Reproductor` agenda cada cambio contra el inicio de la vuelta, así una demora de la interfaz no se acumula.

**Metrónomo.** Tempo (40 a 220), tiempos por compás, acento, volumen y marcar el pulso con el dedo. La interfaz le pasa los golpes al motor con 160 ms de anticipación y el motor los ubica por muestra: el pulso no depende de lo ocupada que esté la pantalla. En Android lo hace `metronomo.h`, que se mide en cada compilación.

**Grabar como en un looper.** No se elige el largo antes. Rec cuenta un compás y graba; «Terminar y repetir» completa el compás en curso, o recorta si se pasó menos de un tiempo, y la vuelta sigue sola. Se graba siempre con metrónomo; si estaba apagado, se enciende solo para grabar. Los acordes quedan donde se tocaron, sin cuantizar, salvo en los bordes: el primero se lleva al uno si entró apenas tarde, y uno tocado apenas antes del corte se descarta porque era para la vuelta siguiente. Cada grabación es una base nueva. Las bases guardan su tempo y siguen al metrónomo; las viejas, grabadas sin él, no.

**Guardado.** Preferencias y bases usan `localStorage`: son pocos datos y no justifican IndexedDB. Los sonidos los guarda el Service Worker.

**Movimiento de la rueda.** Lo calcula `mecanismo.ts`: acelera y frena a fondo, y calza en cada nota con un rebote de menos de un grado.

**Identidad.** Marfil y carbón para la escala, gris para las notas de afuera, latón para el acorde y celeste para la tecla que se toca, sobre azul tinta. El borde graduado y el índice fijo hacen legible el giro. El texto bajo la rueda nombra fundamental, tercera y quinta, para no depender del color. Tipografía Instrument Sans, incluida en la app.
